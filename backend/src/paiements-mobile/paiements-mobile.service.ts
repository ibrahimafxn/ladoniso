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
import {
  PaydunyaService,
  PaydunyaStatut,
  PaydunyaStoreBranding,
} from './paydunya.service';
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
    private readonly paydunya: PaydunyaService,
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
  ): Promise<
    { paymentUrl: string; transactionId: string } & CinetpayFeeBreakdown
  > {
    const ecoleObjectId = this.toObjectId(ecoleId, 'École invalide.');
    const parentObjectId = this.toObjectId(parentId, 'Parent invalide.');
    const eleveObjectId = this.toObjectId(dto.eleveId, 'Élève invalide.');
    const fraisObjectIds = dto.fraisIds.map((id) =>
      this.toObjectId(id, 'Frais invalide.'),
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

    // 2bis. Empêcher deux transactions concurrentes sur les mêmes frais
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
        const notifyUrl = this.config.get<string>(
          'PAYDUNYA_NOTIFY_URL',
          `${apiBase}/api/v1/paiements-mobile/paydunya-webhook`,
        );
        const description =
          `Frais scolaires — ${eleve.prenom} ${eleve.nom}`.slice(0, 255);
        const init = await this.paydunya.initierTransaction(
          {
            transactionId,
            amount: frais.totalParent,
            description,
            storeName: (school as any)?.nom ?? 'Doniso',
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
        const notifyUrl = this.config.get<string>(
          'CINETPAY_NOTIFY_URL',
          `${apiBase}/api/v1/paiements-mobile/notify`,
        );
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
      ? `${base.replace(/\/+$/, '')}/assets/icons/ladoniso-logo.jpg`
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
    try {
      await session.withTransaction(async () => {
        let premierPaiementId: Types.ObjectId | null = null;
        let restantTransaction = tx.montant;

        for (const fraisId of tx.fraisIds) {
          const frais = await this.fraisModel
            .findById(fraisId)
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

        tx.statut = 'success';
        tx.paidAt = new Date();
        tx.paiementId = premierPaiementId;
        await tx.save({ session });
      });
    } finally {
      await session.endSession();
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
