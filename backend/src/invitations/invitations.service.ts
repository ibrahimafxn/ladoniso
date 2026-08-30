import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { randomBytes } from 'crypto';
import { hash } from 'bcryptjs';
import {
  ParentInvitation,
  ParentInvitationDocument,
} from './parent-invitation.schema';
import { User, UserDocument } from '../auth/user.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import {
  CampagneInscription,
  CampagneInscriptionDocument,
} from '../inscriptions/campagne-inscription.schema';
import { genererSlugUniqueUtil } from '../schools/slug.util';
import { AuthService } from '../auth/auth.service';
import { Role } from '../common/enums/roles.enum';
import { MailService } from '../mail/mail.service';
import { CryptoService } from '../crypto/crypto.service';
import { ParentProfileDto } from '../famille/dto/parent-profile.dto';
import {
  estTelephoneAfriqueOuest,
  normaliserTelephone,
} from '../common/validators/telephone-afrique-ouest.validator';
import { indicatifPourPays } from '../common/utils/indicatifs-pays';

const SALT_ROUNDS = 10;

@Injectable()
export class InvitationsService {
  constructor(
    @InjectModel(ParentInvitation.name)
    private readonly invitationModel: Model<ParentInvitationDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(School.name)
    private readonly schoolModel: Model<SchoolDocument>,
    @InjectModel(CampagneInscription.name)
    private readonly campagneModel: Model<CampagneInscriptionDocument>,
    private readonly authService: AuthService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
    private readonly crypto: CryptoService,
  ) {}

  /**
   * Base publique des liens transmis aux familles.
   *
   * On réutilise `APP_URL` — la variable historique du dépôt, déjà lue par
   * les e-mails, le manifeste PWA et les retours de paiement — plutôt que
   * d'en introduire une seconde : une variable inédite n'est renseignée sur
   * aucun environnement déployé et se replierait silencieusement sur
   * `localhost`.
   *
   * Hors développement, on refuse d'émettre un lien qui pointe sur la
   * machine du serveur : le message part vers un groupe WhatsApp de parents
   * et n'est plus rattrapable une fois envoyé. Mieux vaut une erreur visible
   * par la direction qu'un lien mort diffusé à toutes les familles.
   */
  private urlPublique(): string {
    const base = (this.config.get<string>('APP_URL') ?? '')
      .trim()
      .replace(/\/+$/, '');
    const hoteLocal =
      /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i;
    const pointeEnLocal = !base || hoteLocal.test(base);

    if (pointeEnLocal && process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException(
        "Lien d'invitation indisponible : la variable APP_URL n'est pas " +
          'configurée sur le serveur. Sans elle, le lien transmis aux ' +
          'parents pointerait sur « localhost ».',
      );
    }

    return base || 'http://localhost:4200';
  }

  /**
   * Année de la campagne ouverte, pour le message et le code d'accès.
   *
   * Elle était écrite en dur (« Inscriptions 2026-2027 », suffixe « -2026 ») :
   * exact le jour où ce code a été écrit, faux dès la campagne suivante — et
   * faux SANS erreur, dans un message envoyé à toutes les familles.
   */
  private async anneeCampagne(ecoleId: string): Promise<string> {
    const campagne = await this.campagneModel
      .findOne({ ecoleId: new Types.ObjectId(ecoleId), ouverte: true })
      .sort({ anneeScol: -1 })
      .lean()
      .exec();
    if (campagne?.anneeScol) return campagne.anneeScol;

    /*
     * Aucune campagne ouverte : on retombe sur l'année de la RENTRÉE À VENIR
     * — celle qu'une campagne vise toujours. Avant septembre, c'est la
     * rentrée de l'année civile en cours ; après, celle de l'année suivante.
     */
    const maintenant = new Date();
    const premiere =
      maintenant.getMonth() >= 8
        ? maintenant.getFullYear() + 1
        : maintenant.getFullYear();
    return `${premiere}-${premiere + 1}`;
  }

  /**
   * Slug public de l'établissement, créé et enregistré à la volée s'il
   * manque. Les écoles antérieures au champ `slug` le portent à `null` : sans
   * ce rattrapage, le lien retombait sur l'ObjectId, que `/login/:slug` ne
   * sait pas résoudre après l'acceptation. Même rattrapage paresseux que
   * `AuthService.resolveEcoleSlug`.
   */
  private async assurerSlug(school: SchoolDocument): Promise<string> {
    if (school.slug) return school.slug;
    const slug = await genererSlugUniqueUtil(this.schoolModel, school.nom);
    school.slug = slug;
    await school.save();
    return slug;
  }

  /** Crée une invitation pour un parent. */
  async createInvitation(
    schoolId: string,
    email: string,
    firstName?: string,
    lastName?: string,
    createdBy?: string,
  ): Promise<{
    invitation: ParentInvitationDocument;
    token: string;
    invitationUrl: string;
    emailSent: boolean;
  }> {
    const baseUrl = this.urlPublique();
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await this.invitationModel.findOne({
      schoolId: new Types.ObjectId(schoolId),
      email: normalizedEmail,
      status: 'PENDING',
    });

    if (existing) {
      if (existing.expiresAt > new Date()) {
        const school = await this.getSchool(schoolId);
        const schoolSlug = await this.assurerSlug(school);
        const invitationUrl = `${baseUrl}/invitation/${schoolSlug}?token=${existing.token}`;
        const emailSent = await this.sendInvitationEmail(
          school,
          normalizedEmail,
          invitationUrl,
          existing.firstName,
          existing.lastName,
        );
        return {
          invitation: existing,
          token: existing.token,
          invitationUrl,
          emailSent,
        };
      }
      existing.status = 'EXPIRED';
      await existing.save();
    }

    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const invitation = await this.invitationModel.create({
      token,
      schoolId: new Types.ObjectId(schoolId),
      email: normalizedEmail,
      firstName: firstName?.trim() || undefined,
      lastName: lastName?.trim() || undefined,
      status: 'PENDING',
      expiresAt,
      createdBy,
    });

    const school = await this.getSchool(schoolId);
    const schoolSlug = await this.assurerSlug(school);
    const invitationUrl = `${baseUrl}/invitation/${schoolSlug}?token=${token}`;
    const emailSent = await this.sendInvitationEmail(
      school,
      normalizedEmail,
      invitationUrl,
      firstName,
      lastName,
    );

    return { invitation, token, invitationUrl, emailSent };
  }

  /** Récupère ou crée le code d'invitation partagé (groupe WhatsApp) de l'école. */
  async getOrCreateGroupCode(
    schoolId: string,
    customCode?: string,
    createdBy?: string,
  ): Promise<{
    code: string;
    token: string;
    invitationUrl: string;
    whatsappMessage: string;
    schoolName: string;
    schoolSlug: string;
  }> {
    const school = await this.schoolModel.findById(schoolId).exec();
    if (!school) throw new NotFoundException('Établissement introuvable');
    const schoolSlug = await this.assurerSlug(school);
    const schoolName = school.nom || 'Établissement';
    let groupInv = await this.invitationModel.findOne({
      schoolId: new Types.ObjectId(schoolId),
      isGroupCode: true,
      status: 'PENDING',
      expiresAt: { $gt: new Date() },
    });

    const anneeScol = await this.anneeCampagne(schoolId);
    const premiereAnnee = anneeScol.split('-')[0];
    const code =
      customCode?.trim().toUpperCase() ||
      groupInv?.code ||
      `${schoolSlug.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}-${premiereAnnee}`;
    const frontendUrl = this.urlPublique();

    if (!groupInv) {
      const token = randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000);
      groupInv = await this.invitationModel.create({
        token,
        schoolId: new Types.ObjectId(schoolId),
        isGroupCode: true,
        code,
        status: 'PENDING',
        expiresAt,
        createdBy,
      });
    }

    const invitationUrl = `${frontendUrl}/invitation/${schoolSlug}?code=${groupInv.code || code}`;
    const whatsappMessage = `📢 *Inscriptions ${anneeScol} — ${schoolName}*\n\nChers parents,\nLes inscriptions et réinscriptions sont ouvertes !\n\nPour inscrire votre enfant en ligne :\n1️⃣ Cliquez sur le lien : ${invitationUrl}\n2️⃣ Créez votre mot de passe parent\n3️⃣ Remplissez le formulaire d'inscription\n\n🔑 *Code d'accès école* : ${groupInv.code || code}`;

    return {
      code: groupInv.code || code,
      token: groupInv.token,
      invitationUrl,
      whatsappMessage,
      schoolName,
      schoolSlug,
    };
  }

  /** Valide un token ou un code d'invitation (individuel ou groupe WhatsApp). */
  async validateToken(
    tokenOrCode: string,
    schoolSlug?: string,
  ): Promise<{
    invitation: ParentInvitationDocument;
    schoolSlug: string;
    schoolName: string;
    schoolCountry: string | null;
    isGroupCode: boolean;
  }> {
    if (!tokenOrCode) {
      throw new BadRequestException('Code ou token d’invitation manquant');
    }
    const cleanInput = tokenOrCode.trim();
    const requestedSlug = schoolSlug?.trim().toLowerCase();
    const school = requestedSlug
      ? await this.schoolModel.findOne({ slug: requestedSlug }).exec()
      : null;
    if (requestedSlug && !school) {
      throw new NotFoundException('Établissement introuvable');
    }

    const query: Record<string, unknown> = {
      $or: [{ token: cleanInput }, { code: cleanInput.toUpperCase() }],
    };
    if (school) query.schoolId = school._id;
    const invitation = await this.invitationModel.findOne(query);
    if (!invitation) {
      throw new NotFoundException('Code ou lien d’invitation introuvable');
    }
    if (invitation.status !== 'PENDING') {
      throw new BadRequestException(
        `Cette invitation a déjà été ${invitation.status === 'ACCEPTED' ? 'utilisée' : 'révoquée'}`,
      );
    }
    if (invitation.expiresAt < new Date()) {
      invitation.status = 'EXPIRED';
      await invitation.save();
      throw new BadRequestException('Cette invitation a expiré');
    }

    const invitationSchool =
      school ?? (await this.schoolModel.findById(invitation.schoolId).exec());
    if (!invitationSchool) {
      throw new NotFoundException('Établissement introuvable');
    }
    const resolvedSchoolSlug = await this.assurerSlug(invitationSchool);
    const schoolName = invitationSchool.nom || 'Établissement';
    const schoolCountry = invitationSchool.pays ?? null;

    return {
      invitation,
      schoolSlug: resolvedSchoolSlug,
      schoolName,
      schoolCountry,
      isGroupCode: !!invitation.isGroupCode,
    };
  }

  /** Accepte une invitation, crée le compte et son profil famille, puis ouvre la session. */
  async acceptInvitation(
    tokenOrCode: string,
    requestedSchoolSlug: string | undefined,
    firstName: string,
    lastName: string,
    email: string,
    telephone: string,
    password: string,
    parentProfile: ParentProfileDto,
  ) {
    const { invitation, schoolSlug, schoolName, schoolCountry, isGroupCode } =
      await this.validateToken(tokenOrCode, requestedSchoolSlug);

    if (!password || password.length < 8) {
      throw new BadRequestException(
        'Le mot de passe doit contenir au moins 8 caractères',
      );
    }

    const normalizedEmail = email.trim().toLowerCase();
    const telephoneNormalise = this.normaliserTelephoneAvecIndicatif(
      telephone,
      schoolCountry,
    );
    const passwordHash = await hash(password, SALT_ROUNDS);
    const existant = await this.userModel.findOne({ email: normalizedEmail });
    if (existant) {
      throw new ConflictException(
        'Un compte existe déjà avec cette adresse e-mail. Connectez-vous ' +
          'avec votre mot de passe habituel, ou utilisez « Mot de passe ' +
          'oublié » depuis la page de connexion.',
      );
    }

    await this.userModel.create({
      email: normalizedEmail,
      passwordHash,
      roles: [Role.PARENT],
      ecoleId: invitation.schoolId.toString(),
      nom: lastName?.trim() || null,
      prenom: firstName?.trim() || null,
      telephone: telephoneNormalise,
      profilParent: {
        schemaVersion: 1,
        qualite: parentProfile.qualite,
        adresseChiffree: this.crypto.encryptIfPresent(parentProfile.adresse?.trim()),
        situationFamilialeChiffree: this.crypto.encryptIfPresent(
          parentProfile.situationFamiliale?.trim(),
        ),
        autoriteParentale: parentProfile.autoriteParentale,
      },
      mfaSecret: null,
      mustChangePassword: false,
    });

    if (!isGroupCode) {
      invitation.status = 'ACCEPTED';
      invitation.acceptedAt = new Date();
      invitation.acceptedBy = normalizedEmail;
      invitation.firstName = firstName?.trim() || invitation.firstName;
      invitation.lastName = lastName?.trim() || invitation.lastName;
      await invitation.save();
    }

    const tokens = await this.authService.login({
      email: normalizedEmail,
      password,
    });

    return {
      success: true,
      message: 'Compte parent créé avec succès',
      schoolId: invitation.schoolId.toString(),
      schoolSlug,
      schoolName,
      ...tokens,
    };
  }

  private normaliserTelephoneAvecIndicatif(
    telephone: string,
    paysEcole?: string | null,
  ): string {
    const brut = telephone?.trim();
    if (!brut || !brut.startsWith('+') || !estTelephoneAfriqueOuest(brut)) {
      throw new BadRequestException(
        'Le numéro WhatsApp est obligatoire et doit contenir un indicatif, par exemple +223 76 00 00 00.',
      );
    }
    const normalise = `+${normaliserTelephone(brut).replace(/^\+/, '')}`;
    const indicatifAttendu = indicatifPourPays(paysEcole);
    if (indicatifAttendu && !normalise.startsWith(indicatifAttendu)) {
      throw new BadRequestException(
        `Le numéro WhatsApp doit utiliser l'indicatif ${indicatifAttendu} du pays de l'école.`,
      );
    }
    return normalise;
  }

  /** Révoque une invitation. */
  async revokeInvitation(
    invitationId: string,
    callerEcoleId?: string,
    isSuperAdmin = false,
  ): Promise<void> {
    const query: Record<string, unknown> = {
      _id: new Types.ObjectId(invitationId),
    };
    if (!isSuperAdmin) {
      if (!callerEcoleId) {
        throw new ForbiddenException('Aucune école associée à ce compte');
      }
      query.schoolId = new Types.ObjectId(callerEcoleId);
    }
    const result = await this.invitationModel.updateOne(query, {
      status: 'REVOKED',
    });
    if (result.matchedCount === 0) {
      throw new NotFoundException('Invitation non trouvée');
    }
  }

  /** Liste les invitations d'une école. */
  async listInvitations(
    schoolId: string,
    status?: string,
  ): Promise<ParentInvitationDocument[]> {
    const query: Record<string, unknown> = {
      schoolId: new Types.ObjectId(schoolId),
    };
    if (status) query.status = status;
    return this.invitationModel.find(query).sort({ createdAt: -1 });
  }

  private async getSchool(schoolId: string): Promise<SchoolDocument> {
    const school = await this.schoolModel.findById(schoolId).exec();
    if (!school) throw new NotFoundException('Établissement introuvable');
    return school;
  }

  private async sendInvitationEmail(
    school: SchoolDocument,
    to: string,
    invitationUrl: string,
    firstName?: string,
    lastName?: string,
  ): Promise<boolean> {
    try {
      await this.mail.sendParentInvitation({
        to,
        nomEcole: school.nom || 'Établissement',
        invitationUrl,
        firstName,
        lastName,
      });
      return true;
    } catch {
      return false;
    }
  }
}
