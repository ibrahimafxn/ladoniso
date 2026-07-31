import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { randomBytes } from 'crypto';
import {
  PaiementCinetpay,
  PaiementCinetpayDocument,
  StatutCinetpay,
} from './paiement-cinetpay.schema';
import { Frais, FraisDocument, StatutFrais } from '../frais/frais.schema';
import { Paiement, PaiementDocument } from '../frais/paiement.schema';
import { Counter, CounterDocument } from '../frais/counter.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { User, UserDocument } from '../auth/user.schema';
import { CinetpayService } from './cinetpay.service';
import { PaystackService } from './paystack.service';
import { PaiementMobileSettingsService } from './paiement-mobile-settings.service';
import { InitierPaiementMobileDto } from './dto/initier-paiement-mobile.dto';
import { calculerTotalCinetPay, CinetpayFeeBreakdown } from './cinetpay-fees';

@Injectable()
export class PaiementsMobileService {
  private readonly logger = new Logger(PaiementsMobileService.name);

  constructor(
    @InjectModel(PaiementCinetpay.name)
    private cpModel: Model<PaiementCinetpayDocument>,
    @InjectModel(Frais.name) private fraisModel: Model<FraisDocument>,
    @InjectModel(Paiement.name) private paiementModel: Model<PaiementDocument>,
    @InjectModel(Counter.name) private counterModel: Model<CounterDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private readonly cinetpay: CinetpayService,
    private readonly paystack: PaystackService,
    private readonly settings: PaiementMobileSettingsService,
    private readonly config: ConfigService,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  /**
   * Initie un paiement Mobile Money pour une liste de frais.
   * Vérifie : autorisation parent, frais non soldés, montants cohérents.
   */
  async initier(
    parentId: string,
    ecoleId: string,
    dto: InitierPaiementMobileDto,
    ecoleSlug?: string | null,
  ): Promise<{ paymentUrl: string; transactionId: string } & CinetpayFeeBreakdown> {
    const ecoleObjectId = this.toObjectId(ecoleId, 'École invalide.');
    const parentObjectId = this.toObjectId(parentId, 'Parent invalide.');
    const eleveObjectId = this.toObjectId(dto.eleveId, 'Élève invalide.');
    const fraisObjectIds = dto.fraisIds.map((id) =>
      this.toObjectId(id, 'Frais invalide.'),
    );

    const credentials = await this.settings.getCredentialsForEcole(ecoleId);
    if (!credentials) {
      throw new BadRequestException(
        "Le paiement en ligne n'est pas encore activé pour cet établissement. La direction doit configurer Paystack ou CinetPay dans les réglages.",
      );
    }

    // 1. Vérifier l'autorisation parent → élève
    const eleve = await this.eleveModel
      .findOne({
        _id: eleveObjectId,
        ecoleId: ecoleObjectId,
        parentIds: parentObjectId,
      })
      .select('prenom nom')
      .lean()
      .exec();
    if (!eleve) throw new ForbiddenException('Accès refusé à cet élève.');

    // 2. Charger les frais ciblés et vérifier qu'ils sont bien dus
    const school = await this.eleveModel.db
      .model('School')
      .findById(ecoleObjectId)
      .select('pays')
      .lean()
      .exec();

    const fraisList = await this.fraisModel
      .find({
        _id: { $in: fraisObjectIds },
        ecoleId: ecoleObjectId,
        eleveId: eleveObjectId,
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

    // 2bis. Empêcher deux transactions concurrentes sur les mêmes frais : sans
    // ce garde-fou, un double-clic (ou deux onglets) crée deux transactions
    // `pending` distinctes ; si les deux sont payées, la seconde confirmation
    // ne peut plus rien créditer (frais déjà soldés par la première) et se
    // retrouvait marquée `success` sans aucun `Paiement` associé — un
    // paiement réellement encaissé mais invisible côté comptabilité.
    const dejaEnCours = await this.cpModel.countDocuments({
      ecoleId: ecoleObjectId,
      statut: 'pending',
      fraisIds: { $in: fraisList.map((f) => f._id) },
    });
    if (dejaEnCours > 0) {
      throw new BadRequestException(
        'Un paiement est déjà en cours pour ces frais. Vérifiez son statut avant d’en lancer un nouveau.',
      );
    }

    // 3. Calcul du montant total restant dû
    const montant = fraisList.reduce(
      (s, f) => s + (f.montantDu - f.montantPaye),
      0,
    );
    if (montant <= 0) throw new BadRequestException('Montant total nul.');

    const frais = calculerTotalCinetPay(
      montant,
      credentials.tauxCommission,
      credentials.fraisSupportesParParents,
    );

    // 4. Récupérer le parent pour info contact
    const parent = await this.userModel
      .findById(parentId)
      .select('nom prenom email')
      .lean()
      .exec();

    // 5. Créer la trace pending
    const transactionId = `DON-${Date.now()}-${randomBytes(4).toString('hex').toUpperCase()}`;

    // 6. Configurer les URLs
    const base = this.config.get<string>(
      'APP_URL',
      'https://ladoniso.vercel.app',
    );
    const apiBase = this.config.get<string>(
      'APP_API_URL',
      'https://ladoniso-1.onrender.com',
    );
    const returnUrl = this.buildReturnUrl(base, transactionId, ecoleSlug);

    const cpTx = await this.cpModel.create({
      ecoleId: ecoleObjectId,
      eleveId: eleveObjectId,
      parentId: parentObjectId,
      fraisIds: fraisList.map((f) => f._id),
      montant,
      totalParent: frais.totalParent,
      fraisPaiement: frais.fraisPaiement,
      tauxCommission: frais.tauxCommission,
      fraisSupportesParParents: frais.fraisSupportesParParents,
      transactionId,
      provider: credentials.provider,
      providerToken: null,
      providerCheckoutUrl: null,
      statut: 'pending' as StatutCinetpay,
      mode: credentials.mode,
    });

    let paymentUrl: string;
    let providerToken: string;

    try {
      if (credentials.provider === 'paystack') {
        const init = await this.paystack.initierTransaction(
          {
            email: parent?.email ?? dto.emailContact ?? 'parent@doniso.ci',
            amount: frais.totalParent * 100, // Paystack utilise la plus petite unité
            currency: 'XOF',
            reference: transactionId,
            callback_url: returnUrl,
            metadata: {
              eleveId: dto.eleveId,
              parentId,
              ecoleId,
            },
          },
          credentials.paystack!,
        );
        paymentUrl = init.authorization_url;
        providerToken = init.access_code;
      } else {
        const notifyUrl = this.config.get<string>(
          'CINETPAY_NOTIFY_URL',
          `${apiBase}/api/v1/paiements-mobile/notify`,
        );
        const description = `Frais scolaires — ${eleve.prenom} ${eleve.nom}`.slice(
          0,
          130,
        );
        const init = await this.cinetpay.initierTransaction(
          {
            transactionId,
            amount: frais.totalParent,
            currency: 'XOF',
            description,
            customer: {
              name: parent?.nom ?? 'Parent',
              surname: parent?.prenom ?? '',
              email: dto.emailContact ?? parent?.email,
              phone: dto.telephone,
              country: (school as any)?.pays ?? 'CI',
            },
            returnUrl,
            notifyUrl,
          },
          credentials.cinetpay!,
        );
        paymentUrl = init.paymentUrl;
        providerToken = init.paymentToken;
      }
    } catch (err) {
      cpTx.statut = 'failed';
      cpTx.providerMessage = err instanceof Error ? err.message : String(err);
      await cpTx.save();
      throw err;
    }

    cpTx.providerToken = providerToken;
    cpTx.providerCheckoutUrl = paymentUrl;
    await cpTx.save();

    return { paymentUrl, transactionId, ...frais };
  }

  async getTarification(ecoleId: string) {
    const settings = await this.settings.getSettings(ecoleId);
    return {
      fraisSupportesParParents: settings.fraisSupportesParParents,
      tauxCommission:
        settings.provider === 'paystack'
          ? settings.tauxCommissionPaystack
          : settings.tauxCommissionCinetpay,
      arrondiMultiple: 5,
    };
  }

  private toObjectId(value: string, message: string): Types.ObjectId {
    if (!Types.ObjectId.isValid(value)) {
      throw new BadRequestException(message);
    }
    return new Types.ObjectId(value);
  }

  private buildReturnUrl(
    base: string,
    transactionId: string,
    ecoleSlug?: string | null,
  ): string {
    const cleanBase = base.replace(/\/+$/, '');
    const retourPath = ecoleSlug
      ? `/${encodeURIComponent(ecoleSlug)}/logiciel/paiements/retour`
      : '/paiements/retour';
    return `${cleanBase}${retourPath}?transaction_id=${encodeURIComponent(transactionId)}`;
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

    if (
      check.status === 'ACCEPTED' &&
      this.montantConfirmeCorrespond(tx, check)
    ) {
      await this.accepterTransaction(tx);
    } else if (check.status === 'ACCEPTED') {
      await this.rejeterPourMontantIncoherent(tx, check);
    } else {
      if (check.status === 'REFUSED') tx.statut = 'failed';
      else if (check.status === 'CANCELLED') tx.statut = 'cancelled';
      await tx.save();
    }
    return { accepted: true };
  }

  /**
   * Vérification "pull" au retour navigateur — pratique quand l'IPN n'est
   * pas encore arrivée. N'est pas autoritaire en soi : la source de vérité
   * reste le check CinetPay/Paystack.
   */
  async verifierAuRetour(
    transactionId: string,
    parentId: string,
  ): Promise<{ statut: StatutCinetpay }> {
    const parentObjectId = this.toObjectId(parentId, 'Parent invalide.');

    const tx = await this.cpModel
      .findOne({ transactionId, parentId: parentObjectId })
      .exec();
    if (!tx) throw new NotFoundException('Transaction introuvable');
    if (tx.statut !== 'pending') return { statut: tx.statut };

    const credentials = await this.settings.getCredentialsForVerification(
      tx.ecoleId.toString(),
    );
    if (!credentials) return { statut: tx.statut };

    let check: { status: string; amount: number; currency: string; code?: string; message?: string };

    if (tx.provider === 'paystack') {
      const psCheck = await this.paystack.verifierTransaction(
        transactionId,
        credentials.paystack!,
      );
      check = {
        status: psCheck.status === 'success' ? 'ACCEPTED' : psCheck.status.toUpperCase(),
        amount: psCheck.amount / 100, // Centimes -> Unité
        currency: psCheck.currency,
        message: psCheck.gateway_response,
      };
    } else {
      const cpCheck = await this.cinetpay.verifierTransaction(
        transactionId,
        credentials.cinetpay!,
      );
      check = {
        status: cpCheck.status,
        amount: cpCheck.amount,
        currency: cpCheck.currency,
        code: cpCheck.code,
        message: cpCheck.message,
      };
    }

    tx.providerCode = check.code ?? null;
    tx.providerMessage = check.message ?? null;

    if (
      check.status === 'ACCEPTED' &&
      this.montantConfirmeCorrespond(tx, check)
    ) {
      await this.accepterTransaction(tx);
    } else if (check.status === 'ACCEPTED') {
      await this.rejeterPourMontantIncoherent(tx, check);
    } else {
      if (['REFUSED', 'FAILED'].includes(check.status)) tx.statut = 'failed';
      else if (check.status === 'CANCELLED') tx.statut = 'cancelled';
      await tx.save();
    }
    return { statut: tx.statut };
  }

  async handlePaystackWebhook(
    payload: any,
    signature: string,
  ): Promise<{ accepted: boolean }> {
    const reference = payload.data?.reference;
    if (!reference) return { accepted: false };

    const tx = await this.cpModel.findOne({ transactionId: reference }).exec();
    if (!tx) return { accepted: false };

    const credentials = await this.settings.getCredentialsForVerification(
      tx.ecoleId.toString(),
    );
    if (!credentials || !credentials.paystack) return { accepted: false };

    // Vérification signature
    const secret = credentials.paystack.secretKey;
    if (
      !this.paystack.verifierSignature(JSON.stringify(payload), signature, secret)
    ) {
      this.logger.warn(`Paystack signature invalide pour ${reference}`);
      return { accepted: false };
    }

    if (tx.statut !== 'pending') return { accepted: true };

    if (payload.event === 'charge.success') {
      const check = {
        status: 'ACCEPTED',
        amount: payload.data.amount / 100,
        currency: payload.data.currency,
      };
      if (this.montantConfirmeCorrespond(tx, check)) {
        await this.accepterTransaction(tx);
      } else {
        await this.rejeterPourMontantIncoherent(tx, check);
      }
    } else if (['charge.failed'].includes(payload.event)) {
      tx.statut = 'failed';
      tx.providerMessage = payload.data?.gateway_response;
      await tx.save();
    }

    return { accepted: true };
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
    const parentObjectId = this.toObjectId(parentId, 'Parent invalide.');
    const ecoleObjectId = this.toObjectId(ecoleId, 'École invalide.');

    return this.cpModel
      .find({
        parentId: parentObjectId,
        ecoleId: ecoleObjectId,
      })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  /**
   * Marque la transaction CinetPay comme acceptée ET répartit son montant
   * sur les frais ciblés, dans une seule transaction Mongo.
   *
   * Avant cette version, `appliquerPaiementsAuxFrais` lisait `montantPaye`
   * puis écrivait le total recalculé dans une requête séparée, sans
   * transaction — exactement le défaut déjà identifié et corrigé côté
   * paiement manuel (`FraisService.enregistrerPaiement`) : un paiement
   * concurrent sur le même frais pouvait être silencieusement écrasé. Pire,
   * `tx.save()` (qui marque la transaction CinetPay `success`) intervenait
   * APRÈS coup, hors transaction : un échec en cours de boucle laissait des
   * frais déjà crédités alors que la transaction restait `pending` — un
   * retry IPN (CinetPay en émet) rejouait alors la boucle et doublait les
   * paiements déjà appliqués. Tout se fait maintenant dans une unique
   * transaction Mongo : soit tout est appliqué et sauvegardé, soit rien.
   */
  private async accepterTransaction(tx: PaiementCinetpayDocument): Promise<void> {
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        let premierPaiementId: Types.ObjectId | null = null;
        let restantTransaction = tx.montant;

        for (const fraisId of tx.fraisIds) {
          const frais = await this.fraisModel.findById(fraisId).session(session);
          if (!frais) continue;
          const restant = frais.montantDu - frais.montantPaye;
          if (restant <= 0) continue;
          const aPayer = Math.min(restant, restantTransaction);
          if (aPayer <= 0) break;

          const nouveauPaye = frais.montantPaye + aPayer;
          const statut: StatutFrais =
            nouveauPaye >= frais.montantDu
              ? 'SOLDE'
              : nouveauPaye > 0
                ? 'PARTIEL'
                : 'IMPAYE';
          // Écriture conditionnée à `montantPaye` inchangé depuis la lecture :
          // sous transaction Mongo, un concurrent ayant modifié le document
          // entre-temps fait échouer ce match (write conflict), et
          // `withTransaction` réessaie automatiquement plutôt que d'écraser
          // silencieusement le paiement concurrent.
          const updated = await this.fraisModel
            .findOneAndUpdate(
              { _id: frais._id, montantPaye: frais.montantPaye },
              { $set: { montantPaye: nouveauPaye, statut } },
              { session },
            )
            .exec();
          if (!updated) {
            throw new Error(
              `Conflit de concurrence sur le frais ${fraisId.toString()}`,
            );
          }

          const numero = await this.generateNumeroRecu(tx.ecoleId, session);
          const [paiement] = await this.paiementModel.create(
            [
              {
                ecoleId: tx.ecoleId,
                fraisId: frais._id,
                eleveId: tx.eleveId,
                montant: aPayer,
                modePaiement: 'MOBILE_MONEY',
                reference: tx.transactionId,
                saisiPar: tx.parentId.toString(),
                numeroRecu: numero,
              },
            ],
            { session },
          );
          if (!premierPaiementId) premierPaiementId = paiement._id;

          restantTransaction -= aPayer;
        }

        if (!premierPaiementId) {
          // Rien à créditer (tous les frais ciblés sont déjà soldés, cf. le
          // garde-fou anti-doublon dans `initier`) : ne pas fabriquer de
          // `paiementId` fantôme — un ObjectId ne pointant vers aucun
          // `Paiement` casserait toute résolution ultérieure du reçu. On
          // marque tout de même `success` (l'argent a bien été débité côté
          // CinetPay) mais avec `paiementId: null`, pour signaler un
          // paiement à réconcilier manuellement plutôt que de le faire
          // disparaître silencieusement.
          this.logger.warn(
            `Transaction CinetPay ${tx.transactionId} confirmée mais aucun frais crédité (déjà soldés) — à réconcilier manuellement.`,
          );
        }

        tx.statut = 'success';
        tx.paidAt = new Date();
        tx.paiementId = premierPaiementId;
        await tx.save({ session });
      });
    } finally {
      await session.endSession();
    }
  }

  /**
   * Vérifie que le montant/devise confirmés par CinetPay (`payment/check`,
   * source de vérité) correspondent bien à ce qui était attendu à
   * l'initiation. Sans ce contrôle, un statut `ACCEPTED` créditerait
   * aveuglément `tx.montant`, même si le montant réellement confirmé par
   * CinetPay diverge (bug côté provider, arrondi d'un opérateur, etc.).
   */
  private montantConfirmeCorrespond(
    tx: PaiementCinetpayDocument,
    check: { amount: number; currency: string },
  ): boolean {
    const montantAttendu = tx.totalParent ?? tx.montant;
    return check.currency === 'XOF' && check.amount === montantAttendu;
  }

  /** Journalise et rejette une confirmation CinetPay dont le montant ne correspond pas. */
  private async rejeterPourMontantIncoherent(
    tx: PaiementCinetpayDocument,
    check: { amount: number; currency: string },
  ): Promise<void> {
    const montantAttendu = tx.totalParent ?? tx.montant;
    this.logger.error(
      `Transaction CinetPay ${tx.transactionId} : montant confirmé (${check.amount} ${check.currency}) différent du montant attendu (${montantAttendu} XOF) — NON créditée, à vérifier manuellement.`,
    );
    tx.statut = 'failed';
    tx.providerMessage = `Montant confirmé (${check.amount} ${check.currency}) différent du montant attendu (${montantAttendu} XOF)`;
    await tx.save();
  }

  /**
   * Numéro de reçu séquentiel via un compteur atomique partagé avec les
   * paiements saisis manuellement (`FraisService`) — même compteur, même
   * espace de numérotation `numeroRecu:<ecoleId>:<année>`, pour qu'un
   * paiement Mobile Money et un paiement en espèces ne puissent jamais
   * produire le même numéro. Un `countDocuments()` post-hoc (ancienne
   * version) pouvait à la fois entrer en collision sous concurrence et
   * réémettre un numéro déjà archivé après une suppression de frais.
   */
  private async generateNumeroRecu(
    ecoleId: Types.ObjectId,
    session: ClientSession,
  ): Promise<string> {
    const year = new Date().getFullYear();
    const counter = await this.counterModel
      .findOneAndUpdate(
        { _id: `numeroRecu:${ecoleId.toString()}:${year}` },
        { $inc: { seq: 1 } },
        { returnDocument: 'after', upsert: true, session },
      )
      .exec();
    const seq = String(counter.seq).padStart(5, '0');
    return `REC-${year}-${seq}`;
  }
}
