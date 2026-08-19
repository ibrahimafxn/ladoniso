import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { randomBytes } from 'crypto';
import { hash } from 'bcryptjs';
import { ParentInvitation, ParentInvitationDocument } from './parent-invitation.schema';
import { User, UserDocument } from '../auth/user.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import { AuthService } from '../auth/auth.service';
import { Role } from '../common/enums/roles.enum';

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
    private readonly authService: AuthService,
  ) {}

  /**
   * Crée une invitation pour un parent
   */
  async createInvitation(
    schoolId: string,
    email: string,
    firstName?: string,
    lastName?: string,
    createdBy?: string,
  ): Promise<{ invitation: ParentInvitationDocument; token: string; invitationUrl: string }> {
    const normalizedEmail = email.trim().toLowerCase();

    // Vérifie si une invitation active existe déjà
    const existing = await this.invitationModel.findOne({
      schoolId: new Types.ObjectId(schoolId),
      email: normalizedEmail,
      status: 'PENDING',
    });

    if (existing) {
      if (existing.expiresAt > new Date()) {
        const schoolSlug = await this.getSchoolSlug(schoolId);
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:4200';
        const invitationUrl = `${frontendUrl}/invitation/${schoolSlug}?token=${existing.token}`;
        return { invitation: existing, token: existing.token, invitationUrl };
      }
      existing.status = 'EXPIRED';
      await existing.save();
    }

    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 jours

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

    const schoolSlug = await this.getSchoolSlug(schoolId);
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:4200';
    const invitationUrl = `${frontendUrl}/invitation/${schoolSlug}?token=${token}`;

    return { invitation, token, invitationUrl };
  }

  /**
   * Récupère ou crée le code d'invitation partagé (groupe WhatsApp) de l'école
   */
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
    const schoolSlug = school?.slug || schoolId;
    const schoolName = school?.nom || 'Établissement';

    // Recherche d'un code de groupe actif existant
    let groupInv = await this.invitationModel.findOne({
      schoolId: new Types.ObjectId(schoolId),
      isGroupCode: true,
      status: 'PENDING',
      expiresAt: { $gt: new Date() },
    });

    const code =
      customCode?.trim().toUpperCase() ||
      groupInv?.code ||
      `${schoolSlug.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}-2026`;

    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:4200';

    if (!groupInv) {
      const token = randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000); // 6 mois (campagne complète)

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

    const whatsappMessage = `📢 *Inscriptions 2026-2027 — ${schoolName}*\n\nChers parents,\nLes inscriptions et réinscriptions sont ouvertes !\n\nPour inscrire votre enfant en ligne :\n1️⃣ Cliquez sur le lien : ${invitationUrl}\n2️⃣ Créez votre mot de passe parent\n3️⃣ Remplissez le formulaire d'inscription\n\n🔑 *Code d'accès école* : ${groupInv.code || code}`;

    return {
      code: groupInv.code || code,
      token: groupInv.token,
      invitationUrl,
      whatsappMessage,
      schoolName,
      schoolSlug,
    };
  }

  /**
   * Valide un token ou un code d'invitation (individuel ou groupe WhatsApp)
   */
  async validateToken(tokenOrCode: string): Promise<{
    invitation: ParentInvitationDocument;
    schoolSlug: string;
    schoolName: string;
    isGroupCode: boolean;
  }> {
    if (!tokenOrCode) {
      throw new BadRequestException('Code ou token d’invitation manquant');
    }

    const cleanInput = tokenOrCode.trim();
    const invitation = await this.invitationModel.findOne({
      $or: [
        { token: cleanInput },
        { code: cleanInput.toUpperCase() },
      ],
    });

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

    const school = await this.schoolModel.findById(invitation.schoolId).exec();
    const schoolSlug = school?.slug || invitation.schoolId.toString();
    const schoolName = school?.nom || 'Établissement';

    return {
      invitation,
      schoolSlug,
      schoolName,
      isGroupCode: !!invitation.isGroupCode,
    };
  }

  /**
   * Accepte une invitation et crée le compte parent + génère la session
   */
  async acceptInvitation(
    tokenOrCode: string,
    firstName: string,
    lastName: string,
    email: string,
    password: string,
  ) {
    const { invitation, schoolSlug, schoolName, isGroupCode } = await this.validateToken(tokenOrCode);

    if (!password || password.length < 8) {
      throw new BadRequestException('Le mot de passe doit contenir au moins 8 caractères');
    }

    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = await hash(password, SALT_ROUNDS);

    let user = await this.userModel.findOne({ email: normalizedEmail });
    if (!user) {
      user = await this.userModel.create({
        email: normalizedEmail,
        passwordHash,
        roles: [Role.PARENT],
        ecoleId: invitation.schoolId.toString(),
        nom: lastName?.trim() || null,
        prenom: firstName?.trim() || null,
        mfaSecret: null,
        mustChangePassword: false,
      });
    } else {
      if (!user.roles.includes(Role.PARENT)) {
        user.roles.push(Role.PARENT);
      }
      user.ecoleId = invitation.schoolId.toString();
      user.passwordHash = passwordHash;
      user.nom = lastName?.trim() || user.nom;
      user.prenom = firstName?.trim() || user.prenom;
      user.mustChangePassword = false;
      await user.save();
    }

    // Si invitation individuelle, on la marque comme ACCEPTED.
    // Si c'est un code de groupe WhatsApp, il reste PENDING pour que les autres parents puissent l'utiliser.
    if (!isGroupCode) {
      invitation.status = 'ACCEPTED';
      invitation.acceptedAt = new Date();
      invitation.acceptedBy = normalizedEmail;
      invitation.firstName = firstName?.trim() || invitation.firstName;
      invitation.lastName = lastName?.trim() || invitation.lastName;
      await invitation.save();
    }

    // Authentifie immédiatement le nouvel utilisateur
    const tokens = await this.authService.login({ email: normalizedEmail, password });

    return {
      success: true,
      message: 'Compte parent créé avec succès',
      schoolId: invitation.schoolId.toString(),
      schoolSlug,
      schoolName,
      ...tokens,
    };
  }

  /**
   * Révoque une invitation
   */
  async revokeInvitation(
    invitationId: string,
    callerEcoleId?: string,
    isSuperAdmin = false,
  ): Promise<void> {
    const query: any = { _id: new Types.ObjectId(invitationId) };
    if (!isSuperAdmin && callerEcoleId) {
      query.schoolId = new Types.ObjectId(callerEcoleId);
    }
    const result = await this.invitationModel.updateOne(
      query,
      { status: 'REVOKED' },
    );

    if (result.matchedCount === 0) {
      throw new NotFoundException('Invitation non trouvée');
    }
  }

  /**
   * Liste les invitations d'une école
   */
  async listInvitations(
    schoolId: string,
    status?: string,
  ): Promise<ParentInvitationDocument[]> {
    const query: any = { schoolId: new Types.ObjectId(schoolId) };
    if (status) {
      query.status = status;
    }

    return this.invitationModel.find(query).sort({ createdAt: -1 });
  }

  /**
   * Récupère le slug de l'école
   */
  private async getSchoolSlug(schoolId: string): Promise<string> {
    const school = await this.schoolModel.findById(schoolId).exec();
    return school?.slug || schoolId;
  }
}

