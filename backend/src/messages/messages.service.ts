import { parentLinkFilter } from '../eleves/student-scope';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Message, MessageDocument, TypeMessage } from './message.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { Section, SectionDocument } from '../sections/section.schema';
import { SendMessageDto } from './dto/send-message.dto';
import { CryptoService } from '../crypto/crypto.service';
import { MessagesGateway } from './messages.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import {
  PrioriteNotification,
  TypeNotification,
} from '../notifications/notification.schema';
import { Role } from '../common/enums/roles.enum';
import type { RequestUser } from '../auth/interfaces/auth-request.interface';
import { UploadService } from '../upload/upload.service';

const TTL_AN = 365 * 24 * 3600 * 1000; // 1 an en ms

@Injectable()
export class MessagesService {
  constructor(
    @InjectModel(Message.name) private messageModel: Model<MessageDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    private crypto: CryptoService,
    @Inject(forwardRef(() => MessagesGateway)) private gateway: MessagesGateway,
    private notifService: NotificationsService,
    private uploadService: UploadService,
  ) {}

  async findInbox(ecoleId: string, userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const filter = {
      ecoleId: new Types.ObjectId(ecoleId),
      destinataireId: new Types.ObjectId(userId),
    };
    const [items, total] = await Promise.all([
      this.messageModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.messageModel.countDocuments(filter),
    ]);
    const decrypted = await Promise.all(items.map((m) => this.decrypt(m)));
    const userMap = await this.resolveUsers([
      ...new Set(decrypted.map((m) => m.expediteurId?.toString())),
    ]);
    return {
      items: decrypted.map((m) => ({
        ...m,
        expediteurEmail: userMap.get(m.expediteurId?.toString())?.email,
        expediteurRole: userMap.get(m.expediteurId?.toString())?.role,
      })),
      total,
      page,
      limit,
    };
  }

  async findSent(ecoleId: string, userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const filter = {
      ecoleId: new Types.ObjectId(ecoleId),
      expediteurId: new Types.ObjectId(userId),
    };
    const [items, total] = await Promise.all([
      this.messageModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.messageModel.countDocuments(filter),
    ]);
    const decrypted = await Promise.all(items.map((m) => this.decrypt(m)));
    const userMap = await this.resolveUsers([
      ...new Set(decrypted.map((m) => m.destinataireId?.toString())),
    ]);
    return {
      items: decrypted.map((m) => ({
        ...m,
        destinataireEmail: userMap.get(m.destinataireId?.toString())?.email,
        destinataireRole: userMap.get(m.destinataireId?.toString())?.role,
      })),
      total,
      page,
      limit,
    };
  }

  async findById(id: string, userId: string, ecoleId: string) {
    const msg = await this.messageModel.findById(id).lean().exec();
    if (!msg) throw new NotFoundException('Message introuvable');
    const uid = new Types.ObjectId(userId);
    if (
      !msg.ecoleId.equals(new Types.ObjectId(ecoleId)) ||
      (!msg.destinataireId.equals(uid) && !msg.expediteurId.equals(uid))
    ) {
      throw new ForbiddenException('Accès refusé');
    }
    return this.decrypt(msg);
  }

  async findAllowedRecipients(ecoleId: string, requester: RequestUser) {
    if (this.isParentOnly(requester.roles)) {
      return this.findParentAllowedRecipients(ecoleId, requester.userId);
    }

    const users = await this.userModel
      .find({
        ecoleId,
        _id: { $ne: new Types.ObjectId(requester.userId) },
        roles: {
          $in: [
            Role.PARENT,
            Role.ENSEIGNANT,
            Role.ATSEM,
            Role.DIRECTEUR,
            Role.ADMIN,
          ],
        },
      })
      .select('email nom prenom roles')
      .sort({ nom: 1, prenom: 1, email: 1 })
      .lean()
      .exec();

    return users.map((u) =>
      this.toRecipient(u, 'Utilisateur de l’école', 'general'),
    );
  }

  async send(dto: SendMessageDto, expediteur: string | RequestUser) {
    const requester =
      typeof expediteur === 'string'
        ? {
            userId: expediteur,
            roles: [],
            email: '',
            prenom: null,
            nom: null,
            ecoleId: dto.ecoleId,
            mfaVerified: false,
          }
        : expediteur;
    const destinataireIds = this.resolveDestinataireIds(dto);
    if (this.isParentOnly(requester.roles)) {
      await this.assertParentCanSendTo(
        dto.ecoleId,
        requester.userId,
        destinataireIds,
      );
    } else {
      await this.assertDestinatairesInEcole(dto.ecoleId, destinataireIds);
    }

    const corpsChiffre = this.crypto.encrypt(dto.corps);
    const created = await Promise.all(
      destinataireIds.map(async (destinataireId) => {
        const msg = await this.messageModel.create({
          ecoleId: new Types.ObjectId(dto.ecoleId),
          expediteurId: new Types.ObjectId(requester.userId),
          destinataireId: new Types.ObjectId(destinataireId),
          sujet: dto.sujet,
          corps: corpsChiffre,
          type: TypeMessage.TEXTE,
          audioMinioPath: null,
          audioMimeType: null,
          audioDurationSeconds: null,
          audioSizeBytes: null,
          lu: false,
          expireAt: new Date(Date.now() + TTL_AN),
        });
        const decrypted = await this.decrypt(msg.toObject());
        this.gateway.notifyNewMessage(destinataireId, decrypted);
        this.notifService
          .create({
            ecoleId: dto.ecoleId,
            destinataireId,
            type: TypeNotification.NOUVEAU_MESSAGE,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Nouveau message',
            corps: dto.sujet ?? 'Vous avez reçu un nouveau message.',
            ressourceId: msg._id.toString(),
            dedupeKey: `message:${msg._id.toString()}`,
          })
          .catch(() => {});
        return decrypted;
      }),
    );
    return created.length === 1
      ? created[0]
      : { sent: created.length, items: created };
  }

  async sendVoice(
    dto: SendMessageDto & { audioDurationSeconds?: number | string },
    expediteur: RequestUser,
    file: Express.Multer.File,
  ) {
    const destinataireIds = this.resolveDestinataireIds(dto);
    if (destinataireIds.length === 0) {
      throw new ForbiddenException('Destinataire requis');
    }
    if (this.isParentOnly(expediteur.roles)) {
      await this.assertParentCanSendTo(
        dto.ecoleId,
        expediteur.userId,
        destinataireIds,
      );
    } else {
      await this.assertDestinatairesInEcole(dto.ecoleId, destinataireIds);
    }

    const audioPath = await this.uploadVoiceFile(
      dto.ecoleId,
      expediteur.userId,
      file,
    );
    const fallback = dto.corps?.trim() || 'Message vocal DONISO';
    const corpsChiffre = this.crypto.encrypt(fallback);
    const duration =
      dto.audioDurationSeconds === undefined
        ? null
        : Math.max(1, Math.round(Number(dto.audioDurationSeconds) || 0));

    const created = await Promise.all(
      destinataireIds.map(async (destinataireId) => {
        const msg = await this.messageModel.create({
          ecoleId: new Types.ObjectId(dto.ecoleId),
          expediteurId: new Types.ObjectId(expediteur.userId),
          destinataireId: new Types.ObjectId(destinataireId),
          sujet: dto.sujet || 'Message vocal',
          corps: corpsChiffre,
          type: TypeMessage.VOCAL,
          audioMinioPath: audioPath,
          audioMimeType: file.mimetype,
          audioDurationSeconds: duration,
          audioSizeBytes: file.size,
          lu: false,
          expireAt: new Date(Date.now() + TTL_AN),
        });
        const decrypted = await this.decrypt(msg.toObject());
        this.gateway.notifyNewMessage(destinataireId, decrypted);
        this.notifService
          .create({
            ecoleId: dto.ecoleId,
            destinataireId,
            type: TypeNotification.NOUVEAU_MESSAGE,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Nouveau message vocal',
            corps: dto.sujet || 'Vous avez reçu un message vocal.',
            ressourceId: msg._id.toString(),
            dedupeKey: `message:${msg._id.toString()}`,
          })
          .catch(() => {});
        return decrypted;
      }),
    );

    return created.length === 1
      ? created[0]
      : { sent: created.length, items: created };
  }

  async markAsRead(id: string, userId: string) {
    const msg = await this.messageModel.findById(id).exec();
    if (!msg) throw new NotFoundException('Message introuvable');
    if (!msg.destinataireId.equals(new Types.ObjectId(userId))) {
      throw new ForbiddenException('Accès refusé');
    }
    msg.lu = true;
    await msg.save();
    // Notification temps réel à l'expéditeur
    this.gateway.notifyMessageRead(msg.expediteurId.toString(), id);
    return { message: 'Message marqué comme lu' };
  }

  async delete(id: string, userId: string) {
    const msg = await this.messageModel.findById(id).lean().exec();
    if (!msg) throw new NotFoundException('Message introuvable');
    const uid = new Types.ObjectId(userId);
    if (!msg.destinataireId.equals(uid) && !msg.expediteurId.equals(uid)) {
      throw new ForbiddenException('Accès refusé');
    }
    await this.messageModel.findByIdAndDelete(id).exec();
    return { message: 'Message supprimé' };
  }

  async countUnread(ecoleId: string, userId: string) {
    const baseFilter = {
      ecoleId: new Types.ObjectId(ecoleId),
      destinataireId: new Types.ObjectId(userId),
      lu: false,
    };
    const [count, countVocaux] = await Promise.all([
      this.messageModel.countDocuments(baseFilter).exec(),
      this.messageModel
        .countDocuments({ ...baseFilter, type: TypeMessage.VOCAL })
        .exec(),
    ]);
    return { nonLus: count, nonLusVocaux: countVocaux };
  }

  private async resolveUsers(ids: (string | undefined)[]) {
    const validIds = ids.filter(Boolean) as string[];
    if (!validIds.length)
      return new Map<string, { email: string; role: string }>();
    const users = await this.userModel
      .find({ _id: { $in: validIds.map((id) => new Types.ObjectId(id)) } })
      .select('email roles')
      .lean()
      .exec();
    const roleLabels: Record<string, string> = {
      ADMIN: 'Administrateur',
      DIRECTEUR: 'Directeur',
      ENSEIGNANT: 'Enseignant',
      PARENT: 'Parent',
      ATSEM: 'ATSEM',
    };
    const map = new Map<string, { email: string; role: string }>();
    for (const u of users) {
      const roles = (u.roles ?? []) as string[];
      const primaryRole =
        ['ADMIN', 'DIRECTEUR', 'ENSEIGNANT', 'ATSEM', 'PARENT'].find((r) =>
          roles.includes(r),
        ) ??
        roles[0] ??
        '';
      map.set(u._id.toString(), {
        email: u.email,
        role: roleLabels[primaryRole] ?? primaryRole,
      });
    }
    return map;
  }

  private isParentOnly(roles: string[] = []): boolean {
    return (
      roles.includes(Role.PARENT) &&
      !roles.some((r) =>
        [Role.ADMIN, Role.DIRECTEUR, Role.ENSEIGNANT, Role.ATSEM].includes(
          r as Role,
        ),
      )
    );
  }

  private resolveDestinataireIds(dto: SendMessageDto): string[] {
    const ids = this.normalizeIds(dto.destinataireIds).length
      ? this.normalizeIds(dto.destinataireIds)
      : dto.destinataireId
        ? [dto.destinataireId]
        : [];
    return [...new Set(ids)];
  }

  private normalizeIds(value: string[] | string | undefined): string[] {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
      return value
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean);
    }
    return [];
  }

  private async uploadVoiceFile(
    ecoleId: string,
    expediteurId: string,
    file: Express.Multer.File,
  ) {
    const ext = this.audioExtension(file.mimetype);
    const objectPath = `messages-vocaux/${ecoleId}/${expediteurId}/${Date.now()}-${new Types.ObjectId().toString()}.${ext}`;
    return this.uploadService.uploadFile(
      objectPath,
      file.buffer,
      file.mimetype,
    );
  }

  private audioExtension(mimeType: string): string {
    const normalized = mimeType.toLowerCase();
    if (normalized.includes('mpeg')) return 'mp3';
    if (normalized.includes('mp4')) return 'm4a';
    if (normalized.includes('ogg')) return 'ogg';
    if (normalized.includes('wav')) return 'wav';
    if (normalized.includes('webm')) return 'webm';
    return 'audio';
  }

  /**
   * Vérifie que TOUS les destinataires appartiennent bien à l'école de
   * l'expéditeur. Sans ce contrôle, `destinataireId`/`destinataireIds`
   * (fournis par le client) n'étaient jamais confrontés à `dto.ecoleId` pour
   * un expéditeur non-parent (ENSEIGNANT/ATSEM/DIRECTEUR/ADMIN) : un compte
   * de n'importe quelle école pouvait créer un message — et déclencher la
   * notification + le push temps réel associés — vers un utilisateur d'une
   * AUTRE école, en dehors de toute liste de contacts affichée côté client.
   */
  private async assertDestinatairesInEcole(
    ecoleId: string,
    destinataireIds: string[],
  ): Promise<void> {
    if (destinataireIds.length === 0) return;
    const targetIds = destinataireIds.map((id) => new Types.ObjectId(id));
    const inTenantUsers = await this.userModel
      .find({
        _id: { $in: targetIds },
        ecoleId,
      })
      .select('_id')
      .lean()
      .exec();
    const accepted = new Set(inTenantUsers.map((user) => user._id.toString()));
    const remainingIds = destinataireIds.filter((id) => !accepted.has(id));

    if (remainingIds.length > 0) {
      await this.acceptParentsLinkedByStudent(ecoleId, remainingIds, accepted);
    }

    if (accepted.size !== destinataireIds.length) {
      throw new ForbiddenException(
        'Destinataire(s) hors du périmètre de cette école',
      );
    }
  }

  /**
   * Certains comptes parent existent sur plusieurs écoles ou ont été créés
   * avant la généralisation de `User.ecoleId`. Pour un directeur/admin, ils
   * restent contactables uniquement si un élève actif de l'école courante les
   * référence dans `parentIds`; cela garde le cloisonnement par année/école.
   */
  private async acceptParentsLinkedByStudent(
    ecoleId: string,
    candidateIds: string[],
    accepted: Set<string>,
  ): Promise<void> {
    const users = await this.userModel
      .find({
        _id: { $in: candidateIds.map((id) => new Types.ObjectId(id)) },
        roles: Role.PARENT,
      })
      .select('_id roles')
      .lean()
      .exec();

    for (const user of users) {
      const parentId = user._id.toString();
      const linkedStudents = await this.eleveModel.countDocuments({
        ecoleId: new Types.ObjectId(ecoleId),
        ...parentLinkFilter(new Types.ObjectId(parentId)),
        actif: true,
      });
      if (linkedStudents > 0) accepted.add(parentId);
    }
  }

  private async assertParentCanSendTo(
    ecoleId: string,
    parentId: string,
    destinataireIds: string[],
  ): Promise<void> {
    const recipients = await this.findParentAllowedRecipients(
      ecoleId,
      parentId,
    );
    if (
      destinataireIds.length === 0 ||
      destinataireIds.some((id) => !recipients.some((r) => r._id === id))
    ) {
      throw new ForbiddenException(
        'Destinataire non autorisé pour ce compte parent',
      );
    }
  }

  private async findParentAllowedRecipients(ecoleId: string, parentId: string) {
    const parentObjectId = new Types.ObjectId(parentId);
    const ecoleObjectId = new Types.ObjectId(ecoleId);
    const enfants = await this.eleveModel
      .find({ ecoleId: ecoleObjectId, ...parentLinkFilter(parentObjectId), actif: true })
      .select('prenom nom sectionId')
      .lean()
      .exec();

    const sectionIds = [
      ...new Set(
        enfants.map((e) => e.sectionId?.toString()).filter(Boolean) as string[],
      ),
    ].map((id) => new Types.ObjectId(id));

    const sections =
      sectionIds.length > 0
        ? await this.sectionModel
            .find({ ecoleId: ecoleObjectId, _id: { $in: sectionIds } })
            .select('nom niveau enseignantId')
            .lean()
            .exec()
        : [];

    const teacherSectionById = new Map<string, string[]>();
    for (const section of sections) {
      const teacherId = section.enseignantId?.toString();
      if (!teacherId) continue;
      teacherSectionById.set(teacherId, [
        ...(teacherSectionById.get(teacherId) ?? []),
        section.nom,
      ]);
    }

    const teacherIds = [...teacherSectionById.keys()].map(
      (id) => new Types.ObjectId(id),
    );
    const staff = await this.userModel
      .find({
        ecoleId,
        _id: { $ne: parentObjectId },
        $or: [
          { roles: Role.DIRECTEUR },
          { roles: Role.ATSEM },
          ...(teacherIds.length > 0
            ? [{ _id: { $in: teacherIds }, roles: Role.ENSEIGNANT }]
            : []),
        ],
      })
      .select('email nom prenom roles')
      .sort({ nom: 1, prenom: 1, email: 1 })
      .lean()
      .exec();

    return staff.map((u) => {
      const roles = (u.roles ?? []) as string[];
      const id = u._id.toString();
      if (roles.includes(Role.ENSEIGNANT) && teacherSectionById.has(id)) {
        return this.toRecipient(
          u,
          `Enseignant de ${teacherSectionById.get(id)!.join(', ')}`,
          'enseignant',
        );
      }
      if (roles.includes(Role.ATSEM)) {
        return this.toRecipient(
          u,
          'Vie scolaire / suivi quotidien',
          'vie_scolaire',
        );
      }
      return this.toRecipient(u, 'Direction / administration', 'direction');
    });
  }

  private toRecipient(
    user: {
      _id: Types.ObjectId | string;
      email: string;
      nom?: string | null;
      prenom?: string | null;
      roles?: string[];
    },
    reason: string,
    channel: string,
  ) {
    return {
      _id: user._id?.toString(),
      email: user.email,
      nom: user.nom ?? null,
      prenom: user.prenom ?? null,
      roles: user.roles ?? [],
      reason,
      channel,
    };
  }

  private async decrypt(msg: unknown) {
    const m = msg as Record<string, unknown> & {
      expediteurId: Types.ObjectId;
      destinataireId: Types.ObjectId;
      audioMinioPath?: string | null;
    };
    const audioUrl = m.audioMinioPath
      ? await this.uploadService.getSignedUrl(m.audioMinioPath, 24 * 3600)
      : null;
    return {
      ...m,
      corps: this.crypto.decryptIfPresent(m.corps as string) ?? '',
      audioUrl,
    };
  }
}
