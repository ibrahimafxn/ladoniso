import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Model, Types } from 'mongoose';
import { randomBytes } from 'crypto';
import {
  PaiementCinetpay,
  PaiementCinetpayDocument,
  StatutCinetpay,
} from './paiement-cinetpay.schema';
import { Frais, FraisDocument, StatutFrais } from '../frais/frais.schema';
import { Paiement, PaiementDocument } from '../frais/paiement.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { User, UserDocument } from '../auth/user.schema';
import { CinetpayService } from './cinetpay.service';
import { PaiementMobileSettingsService } from './paiement-mobile-settings.service';
import { InitierPaiementMobileDto } from './dto/initier-paiement-mobile.dto';

@Injectable()
export class PaiementsMobileService {
  private readonly logger = new Logger(PaiementsMobileService.name);

  constructor(
    @InjectModel(PaiementCinetpay.name)
    private cpModel: Model<PaiementCinetpayDocument>,
    @InjectModel(Frais.name) private fraisModel: Model<FraisDocument>,
    @InjectModel(Paiement.name) private paiementModel: Model<PaiementDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private readonly cinetpay: CinetpayService,
    private readonly settings: PaiementMobileSettingsService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Initie un paiement Mobile Money pour une liste de frais.
   * Vérifie : autorisation parent, frais non soldés, montants cohérents.
   */
  async initier(
    parentId: string,
    ecoleId: string,
    dto: InitierPaiementMobileDto,
  ): Promise<{ paymentUrl: string; transactionId: string }> {
    const credentials = await this.settings.getCredentialsForEcole(ecoleId);
    if (!credentials) {
      throw new BadRequestException(
        "Orange Money / Mobile Money n'est pas configuré pour cet établissement.",
      );
    }

    // 1. Vérifier l'autorisation parent → élève
    const eleve = await this.eleveModel
      .findOne({
        _id: new Types.ObjectId(dto.eleveId),
        ecoleId: new Types.ObjectId(ecoleId),
        parentIds: new Types.ObjectId(parentId),
      })
      .select('prenom nom')
      .lean()
      .exec();
    if (!eleve) throw new ForbiddenException('Accès refusé à cet élève.');

    // 2. Charger les frais ciblés et vérifier qu'ils sont bien dus
    const fraisList = await this.fraisModel
      .find({
        _id: { $in: dto.fraisIds.map((id) => new Types.ObjectId(id)) },
        ecoleId: new Types.ObjectId(ecoleId),
        eleveId: new Types.ObjectId(dto.eleveId),
        statut: { $in: ['IMPAYE', 'PARTIEL'] },
      })
      .lean()
      .exec();
    if (fraisList.length === 0)
      throw new BadRequestException('Aucun frais valide à payer.');
    if (fraisList.length !== dto.fraisIds.length) {
      throw new BadRequestException(
        'Certains frais sont déjà soldés ou hors périmètre.',
      );
    }

    // 3. Calcul du montant total restant dû
    const montant = fraisList.reduce(
      (s, f) => s + (f.montantDu - f.montantPaye),
      0,
    );
    if (montant <= 0) throw new BadRequestException('Montant total nul.');

    // 4. Récupérer le parent pour info contact CinetPay
    const parent = await this.userModel
      .findById(parentId)
      .select('nom prenom email')
      .lean()
      .exec();

    // 5. Créer la trace pending
    const transactionId = `DON-${Date.now()}-${randomBytes(4).toString('hex').toUpperCase()}`;

    // 6. Appeler CinetPay pour obtenir l'URL de redirection
    const base = this.config.getOrThrow<string>('CINETPAY_RETURN_BASE_URL');
    const notifyUrl = this.config.getOrThrow<string>('CINETPAY_NOTIFY_URL');
    const description = `Frais scolaires — ${eleve.prenom} ${eleve.nom}`.slice(
      0,
      130,
    );

    const init = await this.cinetpay.initierTransaction(
      {
        transactionId,
        amount: montant,
        currency: 'XOF',
        description,
        customer: {
          name: parent?.nom ?? 'Parent',
          surname: parent?.prenom ?? '',
          email: parent?.email,
          phone: dto.telephone,
        },
        returnUrl: `${base}/paiements/retour?transaction_id=${encodeURIComponent(transactionId)}`,
        notifyUrl,
      },
      credentials,
    );

    await this.cpModel.create({
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(dto.eleveId),
      parentId: new Types.ObjectId(parentId),
      fraisIds: fraisList.map((f) => f._id),
      montant,
      transactionId,
      providerToken: init.paymentToken,
      providerCheckoutUrl: init.paymentUrl,
      statut: 'pending' as StatutCinetpay,
      mode: credentials.mode,
    });

    return { paymentUrl: init.paymentUrl, transactionId };
  }

  /**
   * Traite une notification IPN CinetPay.
   * Source de vérité = re-call /payment/check, pas le payload IPN.
   */
  async handleNotify(
    payload: Record<string, string | number>,
    signature?: string,
  ): Promise<{ accepted: boolean }> {
    const transactionId = String(
      payload['cpm_trans_id'] ?? payload['transaction_id'] ?? '',
    );
    if (!transactionId) throw new BadRequestException('cpm_trans_id manquant');

    const tx = await this.cpModel.findOne({ transactionId }).exec();
    if (!tx) {
      this.logger.warn(
        `IPN reçue pour transaction inconnue : ${transactionId}`,
      );
      return { accepted: false };
    }

    const credentials = await this.settings.getCredentialsForVerification(
      tx.ecoleId.toString(),
    );
    if (!credentials) {
      // Les identifiants ont été entièrement supprimés/remplacés depuis
      // l'initiation (rotation de compte marchand) : impossible de
      // ré-interroger CinetPay pour cette transaction. Cas rare — la
      // désactivation simple (`actif: false`) n'entre pas dans ce cas, cf.
      // `getCredentialsForVerification`.
      this.logger.warn(
        `IPN reçue mais identifiants CinetPay introuvables pour cette école : ${transactionId}`,
      );
      return { accepted: false };
    }

    // Signature optionnelle si secret défini
    if (credentials.secretKey) {
      const ok = this.cinetpay.verifierSignatureIpn(
        payload,
        signature,
        credentials.secretKey,
      );
      if (!ok) {
        this.logger.warn(`IPN signature invalide pour ${transactionId}`);
        tx.statut = 'failed';
        tx.providerMessage = 'invalid_signature';
        await tx.save();
        return { accepted: false };
      }
    }

    // Idempotence : si déjà traité, ne rien faire
    if (tx.statut !== 'pending') return { accepted: true };

    // Re-vérifier auprès de CinetPay (source de vérité)
    const check = await this.cinetpay.verifierTransaction(
      transactionId,
      credentials,
    );
    tx.providerCode = check.code;
    tx.providerMessage = check.message;
    tx.notifyPayload = payload;

    if (check.status === 'ACCEPTED') {
      tx.statut = 'success';
      tx.paidAt = new Date();
      const paiementId = await this.appliquerPaiementsAuxFrais(tx);
      tx.paiementId = paiementId;
    } else if (check.status === 'REFUSED') {
      tx.statut = 'failed';
    } else if (check.status === 'CANCELLED') {
      tx.statut = 'cancelled';
    }
    await tx.save();
    return { accepted: true };
  }

  /**
   * Vérification "pull" au retour navigateur — pratique quand l'IPN n'est
   * pas encore arrivée. N'est pas autoritaire en soi : la source de vérité
   * reste le check CinetPay.
   */
  async verifierAuRetour(
    transactionId: string,
    parentId: string,
  ): Promise<{ statut: StatutCinetpay }> {
    // Borné au parent qui a initié la transaction : sans ce filtre, tout
    // utilisateur authentifié énumérait le statut des transactions d'autrui en
    // devinant un `transactionId`.
    const tx = await this.cpModel
      .findOne({ transactionId, parentId: new Types.ObjectId(parentId) })
      .exec();
    if (!tx) throw new NotFoundException('Transaction introuvable');
    if (tx.statut !== 'pending') return { statut: tx.statut };

    const credentials = await this.settings.getCredentialsForVerification(
      tx.ecoleId.toString(),
    );
    if (!credentials) {
      // Identifiants CinetPay introuvables (rotation de compte marchand
      // depuis l'initiation) : on ne peut pas interroger CinetPay, mais la
      // transaction existe bel et bien — renvoyer son statut réel plutôt
      // qu'un 404 trompeur. L'IPN reste la source de vérité autoritaire.
      return { statut: tx.statut };
    }

    const check = await this.cinetpay.verifierTransaction(
      transactionId,
      credentials,
    );
    tx.providerCode = check.code;
    tx.providerMessage = check.message;

    if (check.status === 'ACCEPTED') {
      tx.statut = 'success';
      tx.paidAt = new Date();
      tx.paiementId = await this.appliquerPaiementsAuxFrais(tx);
    } else if (check.status === 'REFUSED') {
      tx.statut = 'failed';
    } else if (check.status === 'CANCELLED') {
      tx.statut = 'cancelled';
    }
    await tx.save();
    return { statut: tx.statut };
  }

  /** Historique des paiements Mobile Money initiés par un parent. */
  /**
   * Historique des paiements d'un parent, TOUJOURS borné à une école.
   *
   * La route est clé par `:parentId` (aucun `ecoleId` : le TenantGuard n'y voit
   * rien). Un DIRECTEUR, considéré « privilégié » par le contrôleur, pouvait
   * donc passer le `parentId` d'une famille d'un AUTRE établissement et lire
   * son historique financier.
   */
  async listForParent(parentId: string, ecoleId: string) {
    if (!ecoleId) {
      throw new ForbiddenException('Aucune école associée à ce compte');
    }
    return this.cpModel
      .find({
        parentId: new Types.ObjectId(parentId),
        ecoleId: new Types.ObjectId(ecoleId),
      })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  /**
   * Crée un Paiement (classique) par frais ciblé et met à jour
   * montantPaye + statut de chaque Frais. Renvoie l'_id du premier
   * Paiement créé (référence rapide pour le reçu).
   */
  private async appliquerPaiementsAuxFrais(
    tx: PaiementCinetpayDocument,
  ): Promise<Types.ObjectId> {
    let premierPaiementId: Types.ObjectId | null = null;
    let restantTransaction = tx.montant;

    for (const fraisId of tx.fraisIds) {
      const frais = await this.fraisModel.findById(fraisId);
      if (!frais) continue;
      const restant = frais.montantDu - frais.montantPaye;
      if (restant <= 0) continue;
      const aPayer = Math.min(restant, restantTransaction);
      if (aPayer <= 0) break;

      const numero = await this.generateNumeroRecu(tx.ecoleId);
      const paiement = await this.paiementModel.create({
        ecoleId: tx.ecoleId,
        fraisId: frais._id,
        eleveId: tx.eleveId,
        montant: aPayer,
        modePaiement: 'MOBILE_MONEY',
        reference: tx.transactionId,
        saisiPar: tx.parentId.toString(),
        numeroRecu: numero,
      });
      if (!premierPaiementId) premierPaiementId = paiement._id;

      const nouveauPaye = frais.montantPaye + aPayer;
      const statut: StatutFrais =
        nouveauPaye >= frais.montantDu
          ? 'SOLDE'
          : nouveauPaye > 0
            ? 'PARTIEL'
            : 'IMPAYE';
      await this.fraisModel.findByIdAndUpdate(frais._id, {
        $set: { montantPaye: nouveauPaye, statut },
      });

      restantTransaction -= aPayer;
    }

    return premierPaiementId ?? new Types.ObjectId();
  }

  private async generateNumeroRecu(ecoleId: Types.ObjectId): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.paiementModel.countDocuments({ ecoleId });
    return `REC-${year}-${String(count + 1).padStart(5, '0')}`;
  }
}
