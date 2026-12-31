import { linkedParents, parentLinkFilter } from '../eleves/student-scope';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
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
import {
  PaydunyaService,
  PaydunyaStatut,
  PaydunyaStoreBranding,
} from './paydunya.service';
import { PaiementMobileSettingsService } from './paiement-mobile-settings.service';
import { InitierPaiementMobileDto } from './dto/initier-paiement-mobile.dto';
import { calculerTotalCinetPay, CinetpayFeeBreakdown } from './cinetpay-fees';
import { NotificationsService } from '../notifications/notifications.service';
import {
  PrioriteNotification,
  TypeNotification,
} from '../notifications/notification.schema';
import { SmsService } from '../sms/sms.service';
import { PlanPaiementLifecycleService } from '../frais/plan-paiement-lifecycle.service';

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
    private readonly paydunya: PaydunyaService,
    private readonly settings: PaiementMobileSettingsService,
    private readonly planPaiementLifecycle: PlanPaiementLifecycleService,
    private readonly config: ConfigService,
    @InjectConnection() private readonly connection: Connection,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly sms?: SmsService,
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
  ): Promise<
    { paymentUrl: string; transactionId: string } & CinetpayFeeBreakdown
  > {
    const ecoleObjectId = this.toObjectId(ecoleId, 'École invalide.');
    const parentObjectId = this.toObjectId(parentId, 'Parent invalide.');
    const eleveObjectId = this.toObjectId(dto.eleveId, 'Élève invalide.');
    const fraisObjectIds = dto.fraisIds.map((id) =>
      this.toObjectId(id, 'Frais invalide.'),
    );

    await this.planPaiementLifecycle.verifierAvantPaiement(
      ecoleId,
      dto.fraisIds,
    );

    const credentials = await this.settings.getCredentialsForEcole(ecoleId);
    if (!credentials) {
      throw new BadRequestException(
        "Le paiement en ligne n'est pas encore activé pour cet établissement. La direction doit configurer Paystack, CinetPay ou PayDunya dans les réglages.",
      );
    }

    // 1. Vérifier l'autorisation parent → élève
    const eleve = await this.eleveModel
      .findOne({
        _id: eleveObjectId,
        ecoleId: ecoleObjectId,
        ...parentLinkFilter(parentObjectId),
      })
      .select('prenom nom')
      .lean()
      .exec();
    if (!eleve) throw new ForbiddenException('Accès refusé à cet élève.');

    // 2. Charger les frais ciblés et vérifier qu'ils sont bien dus
    const school = await this.eleveModel.db
      .model('School')
      .findById(ecoleObjectId)
      .select('pays nom telephone adresse siteWeb logoMinioPath')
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
      'https://ladoniso-zbjw.onrender.com',
    );
    const returnUrl = this.buildReturnUrl(base, transactionId, ecoleSlug);
    // Paystack n'utilise pas de notifyUrl séparée (son callback_url = returnUrl) ;
    // on calcule quand même une valeur pour ce cas afin de garder un type
    // `string` unique en aval — elle reste simplement inutilisée.
    const notifyUrl =
      credentials.provider === 'paydunya'
        ? this.config.get<string>(
            'PAYDUNYA_NOTIFY_URL',
            `${apiBase}/api/v1/paiements-mobile/paydunya-webhook`,
          )
        : this.config.get<string>(
            'CINETPAY_NOTIFY_URL',
            `${apiBase}/api/v1/paiements-mobile/notify`,
          );

    // En production, un webhook non joignable publiquement (localhost, http,
    // config oubliée...) ne fait JAMAIS échouer visiblement — PayDunya/CinetPay
    // accepteraient quand même l'appel de création, le parent paierait, et la
    // confirmation ne reviendrait jamais : seule une visite manuelle sur
    // /retour rattraperait le paiement. On refuse d'initier plutôt que de
    // laisser courir ce risque avec de l'argent réel. Permissif en
    // sandbox : tester en local avec APP_API_URL=localhost est légitime.
    if (
      credentials.mode === 'production' &&
      credentials.provider !== 'paystack' &&
      !this.publicRemoteUrlOrNull(notifyUrl)
    ) {
      this.logger.error(
        `URL de notification ${credentials.provider} invalide en production : ${notifyUrl}`,
      );
      throw new BadRequestException(
        "Configuration de paiement invalide : l'URL de notification n'est pas joignable publiquement. Contactez l'administrateur.",
      );
    }

    // 2bis. Réserver atomiquement les frais ciblés puis créer la trace
    // pending, dans UNE MÊME transaction Mongo.
    //
    // L'ancien contrôle (countDocuments PUIS create, deux opérations
    // séparées) laissait une fenêtre de course : deux requêtes simultanées
    // pouvaient toutes deux lire "aucun paiement en cours" avant qu'aucune
    // n'ait encore posé la sienne, et créer chacune une transaction pending
    // sur les mêmes frais.
    //
    // Ici, le verrou est posé document par document (`findOneAndUpdate`
    // conditionné sur `verrouPaiementId: null`) DANS une transaction Mongo :
    // si deux requêtes ciblent le même frais en même temps, MongoDB détecte
    // le conflit d'écriture sur CE document et sérialise les deux
    // tentatives — celle qui rejoue en second retrouve alors le verrou déjà
    // posé et échoue proprement, avant même de créer sa propre transaction.
    const cpTxId = new Types.ObjectId();
    let cpTx!: PaiementCinetpayDocument;
    const lockSession = await this.connection.startSession();
    try {
      await lockSession.withTransaction(async () => {
        for (const f of fraisList) {
          const verrouille = await this.fraisModel
            .findOneAndUpdate(
              {
                _id: f._id,
                ecoleId: ecoleObjectId,
                eleveId: eleveObjectId,
                statut: { $in: ['IMPAYE', 'PARTIEL'] },
                verrouPaiementId: null,
              },
              { $set: { verrouPaiementId: cpTxId } },
              { session: lockSession },
            )
            .exec();
          if (!verrouille) {
            throw new BadRequestException(
              'Un paiement est déjà en cours pour ces frais. Vérifiez son statut avant d’en lancer un nouveau.',
            );
          }
        }

        const [created] = await this.cpModel.create(
          [
            {
              _id: cpTxId,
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
            },
          ],
          { session: lockSession },
        );
        cpTx = created;
      });
    } finally {
      await lockSession.endSession();
    }

    let paymentUrl: string;
    let providerToken: string;

    try {
      if (credentials.provider === 'paystack') {
        const init = await this.paystack.initierTransaction(
          {
            email: parent?.email ?? dto.emailContact ?? 'parent@doniso.ci',
            amount: Math.round(frais.totalParent * 100),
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
      } else if (credentials.provider === 'paydunya') {
        const description =
          `Frais scolaires — ${eleve.prenom} ${eleve.nom}`.slice(0, 255);
        const init = await this.paydunya.initierTransaction(
          {
            transactionId,
            amount: frais.totalParent,
            description,
            storeName: (school as any)?.nom ?? 'DONISO',
            store: this.buildPaydunyaStoreBranding(school, base),
            customer: {
              name: `${parent?.prenom ?? 'Parent'} ${parent?.nom ?? ''}`.trim(),
              email: dto.emailContact ?? parent?.email,
              phone: dto.telephone,
            },
            returnUrl,
            cancelUrl: returnUrl,
            notifyUrl,
          },
          credentials.paydunya!,
          credentials.mode,
        );
        paymentUrl = init.paymentUrl;
        providerToken = init.token;
      } else {
        const description =
          `Frais scolaires — ${eleve.prenom} ${eleve.nom}`.slice(0, 130);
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
      await this.libererVerrouFrais(cpTx);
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
          : settings.provider === 'paydunya'
            ? settings.tauxCommissionPaydunya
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

  /**
   * Relâche le verrou anti-double-paiement posé sur les frais d'une
   * transaction ayant atteint un état terminal (succès, échec, annulation).
   * À appeler UNIQUEMENT quand `tx.statut !== 'pending'` : le relâcher trop
   * tôt rouvrirait la fenêtre de course qu'il sert justement à fermer.
   */
  private async libererVerrouFrais(
    tx: PaiementCinetpayDocument,
    session?: ClientSession,
  ): Promise<void> {
    await this.fraisModel.updateMany(
      { _id: { $in: tx.fraisIds }, verrouPaiementId: tx._id },
      { $set: { verrouPaiementId: null } },
      session ? { session } : undefined,
    );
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

  private buildPaydunyaStoreBranding(
    school: unknown,
    appBaseUrl: string,
  ): PaydunyaStoreBranding {
    const schoolData = school as
      | {
          telephone?: string | null;
          adresse?: string | null;
          siteWeb?: string | null;
          logoMinioPath?: string | null;
        }
      | null
      | undefined;

    return {
      tagline:
        this.getOptionalConfig('PAYDUNYA_STORE_TAGLINE') ??
        'Paiement sécurisé des frais scolaires DONISO',
      phone:
        this.getOptionalConfig('PAYDUNYA_STORE_PHONE') ??
        schoolData?.telephone ??
        null,
      postalAddress:
        this.getOptionalConfig('PAYDUNYA_STORE_ADDRESS') ??
        schoolData?.adresse ??
        null,
      websiteUrl:
        this.publicRemoteUrlOrNull(
          this.getOptionalConfig('PAYDUNYA_STORE_WEBSITE_URL'),
        ) ??
        this.publicRemoteUrlOrNull(schoolData?.siteWeb) ??
        this.publicRemoteUrlOrNull(appBaseUrl),
      logoUrl:
        this.publicRemoteUrlOrNull(
          this.getOptionalConfig('PAYDUNYA_STORE_LOGO_URL'),
        ) ??
        this.buildPublicSchoolLogoUrl(schoolData?.logoMinioPath) ??
        this.publicRemoteUrlOrNull(
          this.getOptionalConfig('PAYDUNYA_STORE_FALLBACK_LOGO_URL'),
        ) ??
        this.buildDefaultPaydunyaLogoUrl(appBaseUrl),
    };
  }

  private buildPublicSchoolLogoUrl(objectPath: unknown): string | null {
    const publicBase = this.publicRemoteUrlOrNull(
      this.getOptionalConfig('MINIO_PUBLIC_URL'),
    );
    if (!publicBase || typeof objectPath !== 'string') return null;

    const cleanPath = objectPath.trim().replace(/^\/+/, '');
    if (!cleanPath || cleanPath.includes('..') || cleanPath.includes('\\')) {
      return null;
    }

    const encodedPath = cleanPath
      .split('/')
      .filter(Boolean)
      .map((part) => encodeURIComponent(part))
      .join('/');
    return this.publicRemoteUrlOrNull(
      `${publicBase.replace(/\/+$/, '')}/${encodedPath}`,
    );
  }

  private buildDefaultPaydunyaLogoUrl(appBaseUrl: string): string | null {
    const base = this.publicRemoteUrlOrNull(appBaseUrl);
    return base
      ? `${base.replace(/\/+$/, '')}/assets/icons/doniso-logo.jpg`
      : null;
  }

  private getOptionalConfig(key: string): string | null {
    const value = this.config.get<string>(key);
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  private publicRemoteUrlOrNull(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;

    try {
      const url = new URL(trimmed);
      if (url.protocol !== 'https:') return null;
      if (['localhost', '127.0.0.1', '0.0.0.0'].includes(url.hostname)) {
        return null;
      }
      return url.toString();
    } catch {
      return null;
    }
  }

  /**
   * Traite une notification IPN CinetPay.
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
      { provider: 'cinetpay', mode: tx.mode },
    );
    if (!credentials || !credentials.cinetpay) {
      this.logger.warn(
        `IPN reçue mais identifiants CinetPay introuvables : ${transactionId}`,
      );
      return { accepted: false };
    }

    // Signature optionnelle si secret défini
    if (credentials.cinetpay.secretKey) {
      const ok = this.cinetpay.verifierSignatureIpn(
        payload,
        signature,
        credentials.cinetpay.secretKey,
      );
      if (!ok) {
        this.logger.warn(`IPN signature invalide pour ${transactionId}`);
        tx.statut = 'failed';
        tx.providerMessage = 'invalid_signature';
        await tx.save();
        await this.libererVerrouFrais(tx);
        return { accepted: false };
      }
    }

    // Idempotence : si déjà traité, ne rien faire
    if (tx.statut !== 'pending') return { accepted: true };

    // Re-vérifier auprès de CinetPay (source de vérité)
    const check = await this.cinetpay.verifierTransaction(
      transactionId,
      credentials.cinetpay,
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
      if (tx.statut !== 'pending') await this.libererVerrouFrais(tx);
    }
    return { accepted: true };
  }

  /**
   * Vérification "pull" au retour navigateur.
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
      { provider: tx.provider, mode: tx.mode },
    );
    if (!credentials) return { statut: tx.statut };

    let check: {
      status: string;
      amount: number;
      currency: string;
      code?: string;
      message?: string;
    };

    if (tx.provider === 'paystack') {
      if (!credentials.paystack) return { statut: tx.statut };
      const psCheck = await this.paystack.verifierTransaction(
        transactionId,
        credentials.paystack,
      );
      check = {
        status:
          psCheck.status === 'success'
            ? 'ACCEPTED'
            : psCheck.status.toUpperCase(),
        amount: psCheck.amount / 100,
        currency: psCheck.currency,
        message: psCheck.gateway_response,
      };
    } else if (tx.provider === 'paydunya') {
      if (!credentials.paydunya || !tx.providerToken)
        return { statut: tx.statut };
      const pdCheck = await this.paydunya.verifierTransaction(
        tx.providerToken,
        credentials.paydunya,
        tx.mode,
      );
      check = {
        status: this.mapPaydunyaStatus(pdCheck.status),
        amount: pdCheck.amount,
        currency: 'XOF',
        message: pdCheck.message,
      };
    } else {
      if (!credentials.cinetpay) return { statut: tx.statut };
      const cpCheck = await this.cinetpay.verifierTransaction(
        transactionId,
        credentials.cinetpay,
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
      if (tx.statut !== 'pending') await this.libererVerrouFrais(tx);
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
      { provider: 'paystack', mode: tx.mode },
    );
    if (!credentials || !credentials.paystack) return { accepted: false };

    const secret = credentials.paystack.secretKey;
    if (
      !this.paystack.verifierSignature(
        JSON.stringify(payload),
        signature,
        secret,
      )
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
      await this.libererVerrouFrais(tx);
    }

    return { accepted: true };
  }

  /**
   * Traite le callback PayDunya (`actions.callback_url`). Le payload sert à
   * retrouver la transaction et à vérifier le hash IPN ; le statut/montant
   * sont toujours revérifiés auprès de PayDunya avant validation locale.
   */
  async handlePaydunyaWebhook(
    payload: Record<string, unknown>,
  ): Promise<{ accepted: boolean }> {
    const body = this.extrairePaydunyaData(payload);
    const transactionId = String(
      body?.custom_data?.transactionId ?? body?.transactionId ?? '',
    ).trim();
    const token = String(
      body?.invoice?.token ?? body?.token ?? body?.invoice_token ?? '',
    ).trim();

    if (!transactionId && !token) {
      throw new BadRequestException('transaction PayDunya manquante');
    }

    const tx = await this.cpModel
      .findOne(
        transactionId
          ? { transactionId, provider: 'paydunya' }
          : { providerToken: token, provider: 'paydunya' },
      )
      .exec();
    const reference = transactionId || token;
    if (!tx || !tx.providerToken) {
      this.logger.warn(
        `Webhook PayDunya reçu pour transaction inconnue : ${reference}`,
      );
      return { accepted: false };
    }

    const credentials = await this.settings.getCredentialsForVerification(
      tx.ecoleId.toString(),
      { provider: 'paydunya', mode: tx.mode },
    );
    if (!credentials || !credentials.paydunya) {
      this.logger.warn(
        `Webhook PayDunya reçu mais identifiants introuvables : ${reference}`,
      );
      return { accepted: false };
    }

    if (!this.paydunya.verifierSignatureIpn(body?.hash, credentials.paydunya)) {
      this.logger.warn(`Webhook PayDunya hash invalide pour ${reference}`);
      return { accepted: false };
    }

    // Idempotence : si déjà traité, ne rien faire
    if (tx.statut !== 'pending') return { accepted: true };

    // Re-vérifier auprès de PayDunya (source de vérité)
    const check = await this.paydunya.verifierTransaction(
      tx.providerToken,
      credentials.paydunya,
      tx.mode,
    );
    tx.providerMessage = check.message;
    tx.notifyPayload = body;

    const mapped = {
      status: this.mapPaydunyaStatus(check.status),
      amount: check.amount,
      currency: 'XOF',
    };

    if (
      mapped.status === 'ACCEPTED' &&
      this.montantConfirmeCorrespond(tx, mapped)
    ) {
      await this.accepterTransaction(tx);
    } else if (mapped.status === 'ACCEPTED') {
      await this.rejeterPourMontantIncoherent(tx, mapped);
    } else {
      if (mapped.status === 'REFUSED') tx.statut = 'failed';
      else if (mapped.status === 'CANCELLED') tx.statut = 'cancelled';
      await tx.save();
      if (tx.statut !== 'pending') await this.libererVerrouFrais(tx);
    }
    return { accepted: true };
  }

  private extrairePaydunyaData(payload: Record<string, unknown>): any {
    const rawData = payload?.['data'];
    if (rawData && typeof rawData === 'object') return rawData;
    if (typeof rawData === 'string') {
      try {
        return JSON.parse(rawData);
      } catch {
        return payload;
      }
    }

    // Fallback si body-parser reçoit un formulaire avec notation data[x][y].
    const bracketPayload = this.extrairePaydunyaBracketPayload(payload);
    return bracketPayload ?? payload;
  }

  private extrairePaydunyaBracketPayload(
    payload: Record<string, unknown>,
  ): Record<string, unknown> | null {
    const hash = payload['data[hash]'];
    const status = payload['data[status]'];
    const token =
      payload['data[invoice][token]'] ?? payload['data[token]'] ?? undefined;
    const totalAmount = payload['data[invoice][total_amount]'];
    const transactionId = payload['data[custom_data][transactionId]'];

    if (!hash && !status && !token && !transactionId) return null;

    return {
      hash,
      status,
      invoice: {
        token,
        total_amount: totalAmount,
      },
      custom_data: {
        transactionId,
      },
    };
  }

  private mapPaydunyaStatus(
    status: PaydunyaStatut,
  ): 'ACCEPTED' | 'PENDING' | 'REFUSED' | 'CANCELLED' {
    switch (status) {
      case 'completed':
        return 'ACCEPTED';
      case 'cancelled':
        return 'CANCELLED';
      case 'pending':
        return 'PENDING';
      default:
        return 'REFUSED';
    }
  }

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

  private async accepterTransaction(
    tx: PaiementCinetpayDocument,
  ): Promise<void> {
    const session = await this.connection.startSession();
    let paiementsConfirmes: PaiementDocument[] = [];
    try {
      await session.withTransaction(async () => {
        const paiementsDansTransaction: PaiementDocument[] = [];
        let premierPaiementId: Types.ObjectId | null = null;
        let restantTransaction = tx.montant;

        for (const fraisId of tx.fraisIds) {
          const frais = await this.fraisModel
            .findOne({
              _id: fraisId,
              ecoleId: tx.ecoleId,
              eleveId: tx.eleveId,
              verrouPaiementId: tx._id,
            })
            .session(session);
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
          const updated = await this.fraisModel
            .findOneAndUpdate(
              {
                _id: frais._id,
                ecoleId: tx.ecoleId,
                eleveId: tx.eleveId,
                verrouPaiementId: tx._id,
                montantPaye: frais.montantPaye,
              },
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
                reference: this.buildReferencePaiementMobile(tx),
                foyerId: frais.foyerId ?? null,
                engagementId: frais.engagementId ?? null,
                canal: 'PORTAIL_PARENT',
                provider: tx.provider ?? 'cinetpay',
                providerTransactionId: tx.transactionId,
                statut: 'CONFIRME',
                saisiPar: tx.parentId.toString(),
                numeroRecu: numero,
              },
            ],
            { session },
          );
          if (!premierPaiementId) premierPaiementId = paiement._id;
          paiementsDansTransaction.push(paiement);

          restantTransaction -= aPayer;
        }

        if (!premierPaiementId || restantTransaction > 0) {
          throw new ConflictException(
            `Transaction ${tx.transactionId}: montant confirmé impossible à allouer entièrement`,
          );
        }

        // Relâche le verrou pour TOUS les frais visés, y compris ceux
        // sautés par la boucle (introuvable, déjà soldé, `break` anticipé) —
        // sinon ils resteraient verrouillés indéfiniment malgré une
        // transaction terminée avec succès.
        await this.libererVerrouFrais(tx, session);

        tx.statut = 'success';
        tx.paidAt = new Date();
        tx.paiementId = premierPaiementId;
        await tx.save({ session });
        paiementsConfirmes = paiementsDansTransaction;
      });
    } finally {
      await session.endSession();
    }

    if (paiementsConfirmes.length && (this.notifications || this.sms)) {
      await this.notifierPaiementMobileConfirme(tx, paiementsConfirmes).catch(
        (error: unknown) => {
          const message =
            error instanceof Error ? error.message : String(error);
          this.logger.warn(
            `Paiement mobile ${tx.transactionId} confirmé mais notification parent échouée: ${message}`,
          );
        },
      );
    }
  }

  private async notifierPaiementMobileConfirme(
    tx: PaiementCinetpayDocument,
    paiements: PaiementDocument[],
  ): Promise<void> {
    const [eleve, fraisReferences] = await Promise.all([
      this.eleveModel
        .findOne({ _id: tx.eleveId, ecoleId: tx.ecoleId })
        .select('prenom nom parentIds parentIdsRevoques')
        .lean()
        .exec(),
      tx.fraisIds.length
        ? this.fraisModel
            .find({
              _id: { $in: tx.fraisIds },
              ecoleId: tx.ecoleId,
              eleveId: tx.eleveId,
            })
            .select('engagementId anneeScol')
            .lean()
            .exec()
        : Promise.resolve([]),
    ]);

    const parentIds = new Set(eleve ? linkedParents(eleve).map(String) : []);
    if (!parentIds.size) return;

    const eleveNom = eleve ? `${eleve.prenom} ${eleve.nom}` : 'votre enfant';
    const montant = paiements.reduce(
      (sum, paiement) => sum + paiement.montant,
      0,
    );
    const resteDu = await this.calculerResteApresPaiementMobile(
      tx,
      this.determinerPorteePaiementMobile(fraisReferences),
    );
    const premierRecu = paiements[0].numeroRecu;
    const corps =
      `Paiement en ligne reçu pour ${eleveNom}: ${montant.toLocaleString('fr-FR')} FCFA. ` +
      `Reçu ${premierRecu}. Reste à payer: ${resteDu.toLocaleString('fr-FR')} FCFA.`;

    await Promise.all(
      [...parentIds].map(async (destinataireId) => {
        await this.notifications
          ?.create({
            ecoleId: tx.ecoleId.toString(),
            destinataireId,
            type: TypeNotification.PAIEMENT_CONFIRME,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Paiement confirmé',
            corps,
            ressourceId: paiements[0]._id.toString(),
            dedupeKey: `paiement-mobile:${tx.transactionId}:${destinataireId}`,
          })
          .catch((error: unknown) => {
            const message =
              error instanceof Error ? error.message : String(error);
            this.logger.warn(
              `Notification paiement mobile ${tx.transactionId} non créée pour ${destinataireId}: ${message}`,
            );
          });

        await this.sms
          ?.triggerPaiementConfirme(
            tx.ecoleId.toString(),
            destinataireId,
            eleveNom,
            montant,
            premierRecu,
            resteDu,
          )
          .catch((error: unknown) => {
            const message =
              error instanceof Error ? error.message : String(error);
            this.logger.warn(
              `SMS paiement mobile ${tx.transactionId} non mis en file pour ${destinataireId}: ${message}`,
            );
          });
      }),
    );
  }

  private async calculerResteApresPaiementMobile(
    tx: PaiementCinetpayDocument,
    portee: { engagementId?: Types.ObjectId; anneeScol?: string },
  ): Promise<number> {
    const match: Record<string, unknown> = {
      ecoleId: tx.ecoleId,
      eleveId: tx.eleveId,
      statut: { $in: ['IMPAYE', 'PARTIEL'] },
    };
    if (portee.engagementId) {
      match.engagementId = portee.engagementId;
    } else if (portee.anneeScol) {
      match.anneeScol = portee.anneeScol;
    }

    const rows = await this.fraisModel.aggregate<{ reste: number }>([
      { $match: match },
      {
        $group: {
          _id: null,
          reste: { $sum: { $subtract: ['$montantDu', '$montantPaye'] } },
        },
      },
    ]);
    return Math.max(0, rows[0]?.reste ?? 0);
  }

  private determinerPorteePaiementMobile(
    fraisReferences: Pick<FraisDocument, 'engagementId' | 'anneeScol'>[],
  ): { engagementId?: Types.ObjectId; anneeScol?: string } {
    if (!fraisReferences.length) return {};

    const engagementIds = new Set(
      fraisReferences
        .map((frais) => frais.engagementId?.toString())
        .filter((id): id is string => !!id),
    );
    if (
      engagementIds.size === 1 &&
      fraisReferences.every((frais) => !!frais.engagementId)
    ) {
      return {
        engagementId: new Types.ObjectId([...engagementIds][0]),
      };
    }

    const annees = new Set(
      fraisReferences
        .map((frais) => frais.anneeScol)
        .filter((annee): annee is string => !!annee),
    );
    if (
      annees.size === 1 &&
      fraisReferences.every((frais) => !!frais.anneeScol)
    ) {
      return { anneeScol: [...annees][0] };
    }

    return {};
  }

  private buildReferencePaiementMobile(tx: PaiementCinetpayDocument): string {
    const providerLabel = this.labelProviderPaiementMobile(tx.provider);
    const transactionId = tx.transactionId.trim();
    const providerToken =
      typeof tx.providerToken === 'string' ? tx.providerToken.trim() : '';

    if (providerToken && providerToken !== transactionId) {
      return `${providerLabel} ${transactionId} / token ${providerToken}`;
    }

    return `${providerLabel} ${transactionId}`;
  }

  private labelProviderPaiementMobile(
    provider: PaiementCinetpay['provider'],
  ): string {
    switch (provider) {
      case 'paydunya':
        return 'PayDunya';
      case 'paystack':
        return 'Paystack';
      default:
        return 'CinetPay';
    }
  }

  private montantConfirmeCorrespond(
    tx: PaiementCinetpayDocument,
    check: { amount: number; currency: string },
  ): boolean {
    const montantAttendu = tx.totalParent ?? tx.montant;
    return check.currency === 'XOF' && check.amount === montantAttendu;
  }

  private async rejeterPourMontantIncoherent(
    tx: PaiementCinetpayDocument,
    check: { amount: number; currency: string },
  ): Promise<void> {
    const montantAttendu = tx.totalParent ?? tx.montant;
    this.logger.error(
      `Transaction ${tx.transactionId} : montant confirmé (${check.amount} ${check.currency}) différent du montant attendu (${montantAttendu} XOF)`,
    );
    tx.statut = 'failed';
    tx.providerMessage = `Montant confirmé (${check.amount} ${check.currency}) différent du montant attendu (${montantAttendu} XOF)`;
    await tx.save();
    await this.libererVerrouFrais(tx);
  }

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
