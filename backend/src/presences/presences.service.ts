import { linkedParents, parentLinkFilter } from '../eleves/student-scope';
import { schoolUpdates } from '../common/school-updates';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Optional,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import { createHmac, timingSafeEqual } from 'crypto';
import { ConfigService } from '@nestjs/config';
import {
  Presence,
  PresenceDocument,
  SessionPresence,
  StatutPresence,
} from './presence.schema';
import {
  AbsenceJustification,
  AbsenceJustificationDocument,
  StatutAbsenceJustification,
} from './absence-justification.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { BulkPresenceDto } from './dto/bulk-presence.dto';
import { UpdatePresenceDto } from './dto/update-presence.dto';
import { CreateAbsenceJustificationDto } from './dto/create-absence-justification.dto';
import { ReviewAbsenceJustificationDto } from './dto/review-absence-justification.dto';
import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from '../notifications/notification-rules.service';
import { SectionAccessService } from '../sections/section-access.service';
import { Role } from '../common/enums/roles.enum';
import { SmsService } from '../sms/sms.service';
import { CalendrierScolaireService } from '../calendrier-scolaire/calendrier-scolaire.service';
import { UploadService } from '../upload/upload.service';

type JustificationFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

export const ABSENCE_JUSTIFICATION_MIMES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
];

export const ABSENCE_JUSTIFICATION_MAX_SIZE = 10 * 1024 * 1024;

@Injectable()
export class PresencesService {
  private readonly logger = new Logger(PresencesService.name);

  constructor(
    @InjectModel(Presence.name) private presenceModel: Model<PresenceDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private sectionAccess: SectionAccessService,
    private notificationRules: NotificationRulesService,
    private smsService: SmsService,
    private config?: ConfigService,
    // Optionnel : évite de casser les tests unitaires qui instancient le
    // service directement sans DI. En production, toujours fourni par
    // CalendrierScolaireModule.
    @Optional()
    private calendrierScolaire?: CalendrierScolaireService,
    @Optional()
    @InjectModel(AbsenceJustification.name)
    private absenceJustificationModel?: Model<AbsenceJustificationDocument>,
    @Optional()
    private uploadService?: UploadService,
  ) {}

  /**
   * Renvoie les `_id` des élèves rattachés à l'une des sections données.
   * Le document Presence ne porte pas de `sectionId` : le cloisonnement par
   * section passe donc toujours par les élèves de la section.
   */
  private async eleveIdsInSections(
    ecoleId: string,
    sectionIds: string[],
  ): Promise<Types.ObjectId[]> {
    if (sectionIds.length === 0) return [];
    const eleves = await this.eleveModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        sectionId: { $in: sectionIds.map((id) => new Types.ObjectId(id)) },
      })
      .select('_id')
      .lean()
      .exec();
    return eleves.map((e) => e._id);
  }

  async findByClasseAndDate(
    ecoleId: string,
    date: string,
    userId: string,
    roles: string[],
    sectionId?: string,
    session?: string,
  ) {
    const allowedSectionIds = await this.sectionAccess.resolveAllowedSections(
      userId,
      roles,
      ecoleId,
      sectionId,
    );

    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      date: new Date(date),
    };
    if (allowedSectionIds !== null) {
      const eleveIds = await this.eleveIdsInSections(
        ecoleId,
        allowedSectionIds,
      );
      if (eleveIds.length === 0) return [];
      filter.eleveId = { $in: eleveIds };
    }
    if (session) {
      filter.session = session;
    }
    const presences = await this.presenceModel.find(filter).lean().exec();

    // Résoudre les emails des saisisseurs
    const userIds = [...new Set(presences.map((p) => p.saisiPar))];
    const users = await this.userModel
      .find({ _id: { $in: userIds.map((id) => new Types.ObjectId(id)) } })
      .select('email')
      .lean()
      .exec();
    const emailMap = new Map(users.map((u) => [u._id.toString(), u.email]));

    return presences.map((p) => ({
      ...p,
      saisiPar: emailMap.get(p.saisiPar) ?? p.saisiPar,
    }));
  }

  async bulkUpsert(
    dto: BulkPresenceDto,
    saisiPar: string,
    roles: string[] = [],
  ) {
    if (dto.presences.length === 0) {
      return { upserted: 0, modified: 0, total: 0 };
    }

    // Charger tous les élèves visés (dédupliqués) pour valider leur périmètre.
    const eleveIds = [...new Set(dto.presences.map((p) => p.eleveId))];
    const eleves = await this.eleveModel
      .find({ _id: { $in: eleveIds.map((id) => new Types.ObjectId(id)) } })
      .select('_id ecoleId sectionId prenom nom parentIds parentIdsRevoques')
      .lean()
      .exec();
    const eleveMap = new Map(eleves.map((e) => [
      e._id.toString(), { ...e, parentIds: linkedParents(e) },
    ] as const));

    // Chaque élève doit exister et appartenir à l'école du token (anti cross-tenant).
    for (const id of eleveIds) {
      const e = eleveMap.get(id);
      if (!e) throw new NotFoundException(`Élève introuvable : ${id}`);
      if (e.ecoleId.toString() !== dto.ecoleId) {
        throw new ForbiddenException(
          'Un élève visé ne fait pas partie de votre école.',
        );
      }
    }

    // ENSEIGNANT/ATSEM : chaque élève doit relever de l'une de leurs sections.
    const allowedSectionIds = await this.sectionAccess.getSectionIdsForUser(
      saisiPar,
      roles,
      dto.ecoleId,
    );
    if (allowedSectionIds !== null) {
      const allowed = new Set(allowedSectionIds);
      for (const e of eleves) {
        const sid = e.sectionId?.toString();
        if (!sid || !allowed.has(sid)) {
          throw new ForbiddenException(
            'Vous ne pouvez saisir les présences que pour les élèves de vos sections.',
          );
        }
      }
    }

    const date = new Date(dto.date);
    const ecoleId = new Types.ObjectId(dto.ecoleId);

    const session = dto.session ?? SessionPresence.MATIN;
    const ops = dto.presences.map((p) => ({
      updateOne: {
        filter: {
          ecoleId,
          eleveId: new Types.ObjectId(p.eleveId),
          date,
          session: p.session ?? session,
        },
        update: {
          $set: {
            ecoleId,
            eleveId: new Types.ObjectId(p.eleveId),
            date,
            session: p.session ?? session,
            statut: p.statut,
            enRetard:
              p.statut === StatutPresence.PRESENT && p.enRetard === true,
            note: p.note ?? null,
            saisiPar,
          },
        },
        upsert: true,
      },
    }));

    const result = await this.presenceModel.bulkWrite(ops);
    schoolUpdates.next({ ecoleId: dto.ecoleId, eleves: eleveIds });

    const presents = dto.presences.filter(
      (p) => p.statut === StatutPresence.PRESENT,
    );
    for (const p of presents) {
      const eleve = eleveMap.get(p.eleveId);
      if (!eleve?.parentIds?.length) continue;
      this.notificationRules
        .dispatch({
          ecoleId: dto.ecoleId,
          eventId: `${p.enRetard ? 'retard' : 'presence'}:${p.eleveId}:${date.toISOString().slice(0, 10)}:${p.session ?? session}`,
          type: p.enRetard
            ? NotificationBusinessEventType.RETARD_ENREGISTRE
            : NotificationBusinessEventType.PRESENCE_ENREGISTREE,
          recipients: {
            parents: eleve.parentIds.map((parentId) => parentId.toString()),
          },
          subject: {
            eleveId: p.eleveId,
            elevePrenom: eleve.prenom,
            eleveNom: eleve.nom,
          },
          ressourceId: p.eleveId,
          occurredAt: dto.date,
          message: p.enRetard
            ? undefined
            : `${eleve.prenom} ${eleve.nom} est bien présent à l'école.`,
        })
        .catch(() => {});
    }

    // Notifier les parents pour chaque absence enregistrée
    const absents = dto.presences.filter(
      (p) =>
        p.statut === StatutPresence.ABSENT ||
        p.statut === StatutPresence.JUSTIFIE,
    );
    if (absents.length > 0) {
      const dateStr = new Date(dto.date).toLocaleDateString('fr-FR');
      for (const p of absents) {
        const eleve = eleveMap.get(p.eleveId);
        if (!eleve?.parentIds?.length) continue;
        this.notificationRules
          .dispatch({
            ecoleId: dto.ecoleId,
            eventId: `absence:${p.eleveId}:${dto.date}:${p.session ?? session}`,
            type: NotificationBusinessEventType.ABSENCE_ENREGISTREE,
            recipients: {
              parents: eleve.parentIds.map((parentId) => parentId.toString()),
            },
            subject: {
              eleveId: p.eleveId,
              elevePrenom: eleve.prenom,
              eleveNom: eleve.nom,
            },
            ressourceId: p.eleveId,
            occurredAt: dto.date,
          })
          .catch(() => {});
        for (const parentId of eleve.parentIds) {
          this.smsService
            .triggerAbsence(
              dto.ecoleId,
              parentId.toString(),
              eleve.prenom,
              eleve.nom,
              dateStr,
            )
            .catch(() => {});
        }
      }
    }

    return {
      upserted: result.upsertedCount,
      modified: result.modifiedCount,
      total: dto.presences.length,
    };
  }

  async declarerAbsenceJustifieeParent(
    ecoleId: string,
    parentId: string,
    dto: CreateAbsenceJustificationDto,
    file?: JustificationFile,
  ) {
    const justificationModel = this.getAbsenceJustificationModel();
    const note = this.normalizeText(dto.note);
    if (!note && !file) {
      throw new BadRequestException(
        'Ajoutez une note ou une pièce justificative.',
      );
    }
    const date = this.parseAbsenceJustificationDate(dto.date);
    const dateKey = this.dateKey(date);
    const ecoleObjectId = this.toObjectId(ecoleId, 'École');
    const eleveObjectId = this.toObjectId(dto.eleveId, 'Élève');
    const parentObjectId = this.toObjectId(parentId, 'Parent');

    const eleve = await this.eleveModel
      .findOne({
        _id: eleveObjectId,
        ecoleId: ecoleObjectId,
        ...parentLinkFilter(parentObjectId),
        actif: true,
      })
      .select('_id prenom nom parentIds parentIdsRevoques')
      .lean()
      .exec();
    if (!eleve) {
      throw new ForbiddenException(
        'Accès refusé : élève hors périmètre parent',
      );
    }

    const session = dto.session ?? SessionPresence.MATIN;
    const query = {
      ecoleId: ecoleObjectId,
      eleveId: eleveObjectId,
      date,
      session,
    };
    const existing = await justificationModel.findOne(query).lean().exec();
    if (existing?.statut === StatutAbsenceJustification.ACCEPTEE) {
      throw new BadRequestException('Cette absence a déjà été validée.');
    }

    const piece = file
      ? await this.storeAbsenceJustificationFile(
          ecoleId,
          dto.eleveId,
          dateKey,
          session,
          file,
        )
      : null;

    const demande = await justificationModel
      .findOneAndUpdate(
        query,
        {
          $set: {
            ...query,
            parentId: parentObjectId,
            statut: StatutAbsenceJustification.EN_ATTENTE,
            note,
            piece,
            decisionNote: null,
            decidedBy: null,
            decidedAt: null,
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();

    await this.notifyDirectionAbsenceJustification(
      ecoleId,
      demande._id.toString(),
      this.submissionVersion(demande),
      eleve.prenom,
      eleve.nom,
      dateKey,
    );

    return this.toAbsenceJustificationDto(demande as unknown, {
      eleves: new Map([[dto.eleveId, eleve]]),
      users: new Map(),
    });
  }

  async listerDemandesAbsenceJustifiee(
    ecoleId: string,
    statut: string | undefined = StatutAbsenceJustification.EN_ATTENTE,
  ) {
    const justificationModel = this.getAbsenceJustificationModel();
    const requestedStatut =
      this.normalizeText(statut) ?? StatutAbsenceJustification.EN_ATTENTE;
    const filter: Record<string, unknown> = {
      ecoleId: this.toObjectId(ecoleId, 'École'),
    };
    if (requestedStatut !== 'toutes') {
      if (
        !Object.values(StatutAbsenceJustification).includes(
          requestedStatut as StatutAbsenceJustification,
        )
      ) {
        throw new BadRequestException('Statut de justification invalide');
      }
      filter.statut = requestedStatut;
    }

    const demandes = await justificationModel
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean()
      .exec();

    return this.enrichAbsenceJustifications(demandes, true);
  }

  async listerDemandesAbsenceJustifieeParent(
    ecoleId: string,
    parentId: string,
    eleveId?: string,
  ) {
    const justificationModel = this.getAbsenceJustificationModel();
    const filter: Record<string, unknown> = {
      ecoleId: this.toObjectId(ecoleId, 'École'),
      parentId: this.toObjectId(parentId, 'Parent'),
    };
    const requestedEleveId = this.normalizeText(eleveId);
    if (requestedEleveId) {
      await this.assertParentOwnsActiveEleve(
        ecoleId,
        parentId,
        requestedEleveId,
      );
      filter.eleveId = this.toObjectId(requestedEleveId, 'Élève');
    }

    const demandes = await justificationModel
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(20)
      .lean()
      .exec();

    return this.enrichAbsenceJustifications(demandes, false);
  }

  async accepterDemandeAbsenceJustifiee(
    id: string,
    ecoleId: string,
    user: { userId: string; roles: string[] },
    dto: ReviewAbsenceJustificationDto = {},
  ) {
    const justificationModel = this.getAbsenceJustificationModel();
    const demandeObjectId = this.toObjectId(id, 'Demande');
    const ecoleObjectId = this.toObjectId(ecoleId, 'École');
    const userObjectId = this.toObjectId(user.userId, 'Utilisateur');
    const demande = await justificationModel
      .findOne({
        _id: demandeObjectId,
        ecoleId: ecoleObjectId,
      })
      .lean()
      .exec();
    if (!demande) throw new NotFoundException('Demande introuvable');
    if (demande.statut !== StatutAbsenceJustification.EN_ATTENTE) {
      throw new BadRequestException('Cette demande a déjà été traitée.');
    }

    const eleve = await this.eleveModel
      .findOne({
        _id: demande.eleveId,
        ecoleId: ecoleObjectId,
      })
      .select('_id prenom nom parentIds parentIdsRevoques')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const updated = await justificationModel
      .findOneAndUpdate(
        {
          _id: demandeObjectId,
          ecoleId: ecoleObjectId,
          statut: StatutAbsenceJustification.EN_ATTENTE,
        },
        {
          $set: {
            statut: StatutAbsenceJustification.ACCEPTEE,
            decisionNote: this.normalizeText(dto.decisionNote),
            decidedBy: userObjectId,
            decidedAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!updated) {
      throw new BadRequestException('Cette demande a déjà été traitée.');
    }

    await this.presenceModel
      .findOneAndUpdate(
        {
          ecoleId: ecoleObjectId,
          eleveId: demande.eleveId,
          date: demande.date,
          session: demande.session,
        },
        {
          $set: {
            ecoleId: ecoleObjectId,
            eleveId: demande.eleveId,
            date: demande.date,
            session: demande.session,
            statut: StatutPresence.JUSTIFIE,
            enRetard: false,
            note: this.buildJustifiedAbsenceNote(
              demande.note,
              dto.decisionNote,
            ),
            saisiPar: user.userId,
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();

    await this.notifyParentsJustificationDecision(
      ecoleId,
      updated._id?.toString() ?? id,
      eleve,
      demande.date,
      true,
    );

    return (await this.enrichAbsenceJustifications([updated], true))[0];
  }

  async rejeterDemandeAbsenceJustifiee(
    id: string,
    ecoleId: string,
    user: { userId: string; roles: string[] },
    dto: ReviewAbsenceJustificationDto = {},
  ) {
    const justificationModel = this.getAbsenceJustificationModel();
    const demandeObjectId = this.toObjectId(id, 'Demande');
    const ecoleObjectId = this.toObjectId(ecoleId, 'École');
    const userObjectId = this.toObjectId(user.userId, 'Utilisateur');
    const demande = await justificationModel
      .findOne({
        _id: demandeObjectId,
        ecoleId: ecoleObjectId,
      })
      .lean()
      .exec();
    if (!demande) throw new NotFoundException('Demande introuvable');
    if (demande.statut !== StatutAbsenceJustification.EN_ATTENTE) {
      throw new BadRequestException('Cette demande a déjà été traitée.');
    }

    const eleve = await this.eleveModel
      .findOne({
        _id: demande.eleveId,
        ecoleId: ecoleObjectId,
      })
      .select('_id prenom nom parentIds parentIdsRevoques')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const updated = await justificationModel
      .findOneAndUpdate(
        {
          _id: demandeObjectId,
          ecoleId: ecoleObjectId,
          statut: StatutAbsenceJustification.EN_ATTENTE,
        },
        {
          $set: {
            statut: StatutAbsenceJustification.REJETEE,
            decisionNote: this.normalizeText(dto.decisionNote),
            decidedBy: userObjectId,
            decidedAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!updated) {
      throw new BadRequestException('Cette demande a déjà été traitée.');
    }

    await this.notifyParentsJustificationDecision(
      ecoleId,
      updated._id?.toString() ?? id,
      eleve,
      demande.date,
      false,
    );

    return (await this.enrichAbsenceJustifications([updated], true))[0];
  }

  async update(
    id: string,
    dto: UpdatePresenceDto,
    ecoleId: string,
    user: { userId: string; roles: string[] },
  ) {
    const existing = await this.presenceModel
      .findById(id)
      .select('ecoleId eleveId')
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Présence introuvable');
    if (existing.ecoleId.toString() !== ecoleId)
      throw new ForbiddenException('Accès refusé');

    // ENSEIGNANT/ATSEM : la présence doit concerner un élève de leurs sections.
    const allowedSectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (allowedSectionIds !== null) {
      const eleve = await this.eleveModel
        .findById(existing.eleveId)
        .select('sectionId')
        .lean()
        .exec();
      const sid = eleve?.sectionId?.toString();
      if (!sid || !allowedSectionIds.includes(sid)) {
        throw new ForbiddenException(
          'Accès refusé : élève hors de votre périmètre de section',
        );
      }
    }

    const presence = await this.presenceModel
      .findByIdAndUpdate(
        id,
        dto.statut && dto.statut !== StatutPresence.PRESENT
          ? { ...dto, enRetard: false }
          : dto,
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (presence)
      schoolUpdates.next({ ecoleId, eleves: [String(existing.eleveId)] });
    return presence;
  }

  async generateQrToken(
    ecoleId: string,
    eleveId: string,
    user: { userId: string; roles: string[] },
  ) {
    const eleve = await this.assertEleveAccessible(ecoleId, eleveId, user);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const payload = {
      typ: 'doniso-presence-qr',
      v: 1,
      ecoleId,
      eleveId,
      exp: expiresAt.getTime(),
    };
    const body = this.base64url(JSON.stringify(payload));
    const signature = this.signQrBody(body);
    return {
      token: `${body}.${signature}`,
      expiresAt: expiresAt.toISOString(),
      eleve: {
        _id: eleve._id.toString(),
        prenom: eleve.prenom,
        nom: eleve.nom,
      },
    };
  }

  async scanQr(
    ecoleId: string,
    token: string,
    user: { userId: string; roles: string[] },
    opts: {
      date?: string;
      session?: SessionPresence;
      statut?: StatutPresence;
    } = {},
  ) {
    const payload = this.verifyQrToken(token);
    if (payload.ecoleId !== ecoleId) {
      throw new ForbiddenException('QR non valide pour cette école');
    }
    const eleve = await this.assertEleveAccessible(
      ecoleId,
      payload.eleveId,
      user,
    );
    const date = new Date(opts.date ?? new Date().toISOString().slice(0, 10));
    const session = opts.session ?? SessionPresence.MATIN;
    const statut = opts.statut ?? StatutPresence.PRESENT;

    const presence = await this.presenceModel
      .findOneAndUpdate(
        { eleveId: new Types.ObjectId(payload.eleveId), date, session },
        {
          $set: {
            ecoleId: new Types.ObjectId(ecoleId),
            eleveId: new Types.ObjectId(payload.eleveId),
            date,
            session,
            statut,
            ...(statut !== StatutPresence.PRESENT ? { enRetard: false } : {}),
            note: 'Saisie par QR code',
            saisiPar: user.userId,
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();

    return {
      presence,
      eleve: {
        _id: eleve._id.toString(),
        prenom: eleve.prenom,
        nom: eleve.nom,
      },
      mode: 'qr',
    };
  }

  async getStats(
    ecoleId: string,
    dateDebut: string,
    dateFin: string,
    eleveIds: string[] | undefined,
    user: { userId: string; roles: string[] },
  ) {
    const vide = {
      present: 0,
      absent: 0,
      justifie: 0,
      cantine: 0,
      total: 0,
      dateDebut,
      dateFin,
    };

    // Périmètre d'élèves visible par l'appelant (null = aucune restriction).
    //  - PARENT : ses propres enfants.
    //  - ENSEIGNANT/ATSEM : les élèves de ses sections.
    //  - DIRECTEUR/ADMIN : toute l'école.
    let scopedIds: string[] | null = null;
    if (user.roles.includes(Role.PARENT)) {
      const enfants = await this.eleveModel
        .find({
          ecoleId: new Types.ObjectId(ecoleId),
          ...parentLinkFilter(new Types.ObjectId(user.userId)),
        })
        .select('_id')
        .lean()
        .exec();
      scopedIds = enfants.map((e) => e._id.toString());
    } else {
      const allowedSectionIds = await this.sectionAccess.getSectionIdsForUser(
        user.userId,
        user.roles,
        ecoleId,
      );
      if (allowedSectionIds !== null) {
        const ids = await this.eleveIdsInSections(ecoleId, allowedSectionIds);
        scopedIds = ids.map((id) => id.toString());
      }
    }

    // Intersection entre la demande et le périmètre autorisé.
    let effectiveIds: string[] | undefined;
    if (scopedIds !== null) {
      const scopedSet = new Set(scopedIds);
      effectiveIds = eleveIds
        ? eleveIds.filter((id) => scopedSet.has(id))
        : scopedIds;
      if (effectiveIds.length === 0) return vide;
    } else {
      if (eleveIds !== undefined && eleveIds.length === 0) return vide;
      effectiveIds = eleveIds;
    }

    const match: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      date: { $gte: new Date(dateDebut), $lte: new Date(dateFin) },
    };
    if (effectiveIds && effectiveIds.length > 0) {
      match.eleveId = { $in: effectiveIds.map((id) => new Types.ObjectId(id)) };
    }
    const stats = await this.presenceModel.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$statut',
          count: { $sum: 1 },
        },
      },
    ]);

    const result: Record<string, number> = {
      [StatutPresence.PRESENT]: 0,
      [StatutPresence.ABSENT]: 0,
      [StatutPresence.JUSTIFIE]: 0,
      [StatutPresence.CANTINE]: 0,
    };
    for (const s of stats) {
      result[s._id as string] = s.count as number;
    }
    const total = Object.values(result).reduce((a, b) => a + b, 0);
    return { ...result, total, dateDebut, dateFin };
  }

  async getStatsEleves(
    ecoleId: string,
    dateDebut: string,
    dateFin: string,
    userId: string,
    roles: string[],
    session?: string,
  ) {
    const allowedSectionIds = await this.sectionAccess.resolveAllowedSections(
      userId,
      roles,
      ecoleId,
    );

    const match: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      date: { $gte: new Date(dateDebut), $lte: new Date(dateFin) },
    };
    if (allowedSectionIds !== null) {
      const eleveIds = await this.eleveIdsInSections(
        ecoleId,
        allowedSectionIds,
      );
      if (eleveIds.length === 0) return [];
      match.eleveId = { $in: eleveIds };
    }
    if (session) match.session = session;

    const agg = await this.presenceModel.aggregate([
      { $match: match },
      {
        $group: {
          _id: { eleveId: '$eleveId', statut: '$statut' },
          count: { $sum: 1 },
        },
      },
    ]);

    const elevesMap = new Map<string, Record<string, number>>();
    for (const item of agg) {
      const key = (item._id.eleveId as Types.ObjectId).toString();
      if (!elevesMap.has(key)) {
        elevesMap.set(key, {
          present: 0,
          absent: 0,
          justifie: 0,
          cantine: 0,
          total: 0,
        });
      }
      const stats = elevesMap.get(key)!;
      stats[item._id.statut as string] = item.count as number;
      stats.total += item.count as number;
    }

    return Array.from(elevesMap.entries()).map(([eleveId, s]) => ({
      eleveId,
      present: s.present,
      absent: s.absent,
      justifie: s.justifie,
      cantine: s.cantine,
      total: s.total,
      pctPresent:
        s.total > 0
          ? Math.round(((s.present + s.justifie) / s.total) * 100)
          : 0,
      pctAbsent: s.total > 0 ? Math.round((s.absent / s.total) * 100) : 0,
    }));
  }

  /** GET présences d'un enfant sur un mois donné — accès PARENT uniquement pour ses enfants */
  async findByEleveMonth(
    eleveId: string,
    annee: number,
    mois: number,
    parentId?: string,
    ecoleId?: string,
  ) {
    const debut = new Date(annee, mois - 1, 1);
    const fin = new Date(annee, mois, 0, 23, 59, 59);
    return this.findByEleveRange(eleveId, debut, fin, parentId, ecoleId);
  }

  /** GET présences d'un enfant sur une période exacte — accès PARENT uniquement pour ses enfants */
  async findByEleveRange(
    eleveId: string,
    dateDebut: Date,
    dateFin: Date,
    parentId?: string,
    ecoleId?: string,
  ) {
    if (!parentId || !ecoleId) throw new ForbiddenException('Contexte familial incomplet');
    const school = this.toObjectId(ecoleId, 'École');
    const child = this.toObjectId(eleveId, 'Élève');
    const eleve = await this.eleveModel.findOne({
      _id: child,
      ecoleId: school,
      ...parentLinkFilter(this.toObjectId(parentId, 'Parent')),
    }).select('_id').lean().exec();
    if (!eleve) throw new ForbiddenException('Accès refusé à cet élève');
    const filter = {
      ecoleId: school,
      eleveId: child,
      date: { $gte: dateDebut, $lte: dateFin },
    };
    return this.presenceModel
      .find(filter)
      .select('date session statut enRetard note')
      .sort({ date: 1, session: 1 })
      .lean()
      .exec();
  }

  async findHistorique(
    ecoleId: string,
    dateDebut: string,
    dateFin: string,
    userId: string,
    roles: string[],
    session?: string,
  ) {
    const sectionIds = await this.sectionAccess.getSectionIdsForUser(
      userId,
      roles,
      ecoleId,
    );

    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      date: { $gte: new Date(dateDebut), $lte: new Date(dateFin) },
    };
    if (session) filter.session = session;

    if (sectionIds !== null) {
      if (sectionIds.length === 0) return [];
      const sectionEleves = await this.eleveModel
        .find({
          sectionId: { $in: sectionIds.map((id) => new Types.ObjectId(id)) },
        })
        .select('_id')
        .lean()
        .exec();
      if (sectionEleves.length === 0) return [];
      filter.eleveId = {
        $in: sectionEleves.map((e) => e._id),
      };
    }

    const presences = await this.presenceModel
      .find(filter)
      .sort({ date: -1, session: 1 })
      .lean()
      .exec();

    const eleveIdSet = [...new Set(presences.map((p) => p.eleveId.toString()))];
    const eleves = await this.eleveModel
      .find({ _id: { $in: eleveIdSet.map((id) => new Types.ObjectId(id)) } })
      .select('prenom nom')
      .lean()
      .exec();
    const eleveMap = new Map(eleves.map((e) => [e._id.toString(), e]));

    const userIdSet = [...new Set(presences.map((p) => p.saisiPar))];
    const users = await this.userModel
      .find({ _id: { $in: userIdSet.map((id) => new Types.ObjectId(id)) } })
      .select('email')
      .lean()
      .exec();
    const emailMap = new Map(users.map((u) => [u._id.toString(), u.email]));

    return presences.map((p) => ({
      ...p,
      prenom: eleveMap.get(p.eleveId.toString())?.prenom ?? '—',
      nom: eleveMap.get(p.eleveId.toString())?.nom ?? '—',
      saisiPar: emailMap.get(p.saisiPar) ?? p.saisiPar,
    }));
  }

  async getAlertes(
    ecoleId: string,
    seuil: number,
    jours: number,
    user: { userId: string; roles: string[] },
  ) {
    const depuis = new Date();
    depuis.setDate(depuis.getDate() - jours);
    const dateDebut = new Date(depuis.toISOString().slice(0, 10));
    const dateFin = new Date(new Date().toISOString().slice(0, 10));
    dateFin.setDate(dateFin.getDate() + 1);

    const match: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      date: { $gte: dateDebut, $lte: dateFin },
      statut: 'absent',
    };

    // Rien n'empêche aujourd'hui la saisie d'une présence sur un jour de
    // fermeture (congé/vacances/jour férié, ADR-013) — un « absent » qui s'y
    // glisserait (import legacy, correction a posteriori) ne doit pas compter
    // dans une alerte d'absences répétées.
    if (this.calendrierScolaire) {
      const periodesFermees =
        await this.calendrierScolaire.getPeriodesFermeesDansPlage(
          ecoleId,
          dateDebut,
          dateFin,
        );
      if (periodesFermees.length > 0) {
        match.$nor = periodesFermees.map((p) => ({
          date: { $gte: p.dateDebut, $lte: p.dateFin },
        }));
      }
    }

    // ENSEIGNANT/ATSEM : alertes limitées aux élèves de leurs sections.
    const allowedSectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (allowedSectionIds !== null) {
      const eleveIds = await this.eleveIdsInSections(
        ecoleId,
        allowedSectionIds,
      );
      if (eleveIds.length === 0) return [];
      match.eleveId = { $in: eleveIds };
    }

    const results = await this.presenceModel.aggregate([
      { $match: match },
      { $group: { _id: '$eleveId', absences: { $sum: 1 } } },
      { $match: { absences: { $gte: seuil } } },
      { $sort: { absences: -1 } },
    ]);

    return results.map((r) => ({
      eleveId: (r._id as Types.ObjectId).toString(),
      absences: r.absences as number,
    }));
  }

  private getAbsenceJustificationModel(): Model<AbsenceJustificationDocument> {
    if (!this.absenceJustificationModel) {
      throw new InternalServerErrorException(
        'Module des justificatifs d’absence indisponible',
      );
    }
    return this.absenceJustificationModel;
  }

  private getUploadService(): UploadService {
    if (!this.uploadService) {
      throw new InternalServerErrorException('Service upload indisponible');
    }
    return this.uploadService;
  }

  private async assertParentOwnsActiveEleve(
    ecoleId: string,
    parentId: string,
    eleveId: string,
  ) {
    const eleve = await this.eleveModel
      .findOne({
        _id: this.toObjectId(eleveId, 'Élève'),
        ecoleId: this.toObjectId(ecoleId, 'École'),
        ...parentLinkFilter(this.toObjectId(parentId, 'Parent')),
        actif: true,
      })
      .select('_id')
      .lean()
      .exec();
    if (!eleve) {
      throw new ForbiddenException(
        'Accès refusé : élève hors périmètre parent',
      );
    }
    return eleve;
  }

  private async storeAbsenceJustificationFile(
    ecoleId: string,
    eleveId: string,
    date: string,
    session: SessionPresence,
    file: JustificationFile,
  ) {
    if (!ABSENCE_JUSTIFICATION_MIMES.includes(file.mimetype)) {
      throw new BadRequestException(
        'Format accepté : photo (JPEG, PNG, WebP, HEIC) ou PDF.',
      );
    }
    if (file.size > ABSENCE_JUSTIFICATION_MAX_SIZE) {
      throw new BadRequestException('Pièce justificative trop volumineuse.');
    }

    const filename = this.safeFileName(file.originalname);
    const objectPath = `${ecoleId}/${eleveId}/absence-justifications/${date}-${session}-${Date.now()}-${filename}`;
    const storedPath = await this.getUploadService().uploadFile(
      objectPath,
      file.buffer,
      file.mimetype,
    );

    return {
      objectPath: storedPath,
      originalName: file.originalname,
      mimeType: file.mimetype,
      size: file.size,
    };
  }

  private async enrichAbsenceJustifications(
    demandes: unknown[],
    includePieceUrl: boolean,
  ) {
    const docs = demandes as Array<Record<string, unknown>>;
    const eleveIds = [
      ...new Set(docs.map((d) => d.eleveId?.toString()).filter(Boolean)),
    ];
    const userIds = [
      ...new Set(
        docs
          .flatMap((d) => [d.parentId?.toString(), d.decidedBy?.toString()])
          .filter(Boolean),
      ),
    ];

    const [eleves, users] = await Promise.all([
      eleveIds.length
        ? this.eleveModel
            .find({
              _id: { $in: eleveIds.map((id) => new Types.ObjectId(id)) },
            })
            .select('prenom nom sectionId')
            .lean()
            .exec()
        : Promise.resolve([]),
      userIds.length
        ? this.userModel
            .find({ _id: { $in: userIds.map((id) => new Types.ObjectId(id)) } })
            .select('email prenom nom')
            .lean()
            .exec()
        : Promise.resolve([]),
    ]);

    const context: {
      eleves: Map<string, unknown>;
      users: Map<string, unknown>;
    } = {
      eleves: new Map(eleves.map((e) => [e._id.toString(), e])),
      users: new Map(users.map((u) => [u._id.toString(), u])),
    };

    return Promise.all(
      docs.map(async (demande) => {
        let pieceUrl: string | null = null;
        const piece = demande.piece as
          { objectPath?: string } | null | undefined;
        if (includePieceUrl && piece?.objectPath) {
          try {
            pieceUrl = await this.getUploadService().getSignedUrl(
              piece.objectPath,
              15 * 60,
            );
          } catch (error) {
            const message =
              error instanceof Error ? error.message : String(error);
            this.logger.warn(
              `URL justificatif absence non générée (${demande._id?.toString()}): ${message}`,
            );
          }
        }
        return this.toAbsenceJustificationDto(demande, context, pieceUrl);
      }),
    );
  }

  private toAbsenceJustificationDto(
    rawDemande: unknown,
    context: {
      eleves: Map<string, unknown>;
      users: Map<string, unknown>;
    },
    pieceUrl: string | null = null,
  ) {
    const demande = rawDemande as Record<string, unknown>;
    const eleveId = demande.eleveId?.toString() ?? '';
    const parentId = demande.parentId?.toString() ?? '';
    const decidedBy = demande.decidedBy?.toString() ?? null;
    const eleve = context.eleves.get(eleveId) as
      Record<string, unknown> | undefined;
    const parent = context.users.get(parentId) as
      Record<string, unknown> | undefined;
    const decideur = decidedBy
      ? (context.users.get(decidedBy) as Record<string, unknown> | undefined)
      : undefined;
    const piece = demande.piece as
      | {
          objectPath?: string;
          originalName?: string;
          mimeType?: string;
          size?: number;
        }
      | null
      | undefined;

    return {
      _id: demande._id?.toString(),
      ecoleId: demande.ecoleId?.toString(),
      eleveId,
      parentId,
      date:
        demande.date instanceof Date
          ? demande.date.toISOString()
          : demande.date?.toString(),
      session: demande.session,
      statut: demande.statut,
      note: demande.note ?? null,
      decisionNote: demande.decisionNote ?? null,
      decidedAt:
        demande.decidedAt instanceof Date
          ? demande.decidedAt.toISOString()
          : (demande.decidedAt?.toString() ?? null),
      decidedBy,
      piece: piece
        ? {
            originalName: piece.originalName ?? 'justificatif',
            mimeType: piece.mimeType ?? '',
            size: piece.size ?? 0,
            url: pieceUrl,
          }
        : null,
      elevePrenom: eleve?.prenom ?? null,
      eleveNom: eleve?.nom ?? null,
      parentEmail: parent?.email ?? null,
      parentPrenom: parent?.prenom ?? null,
      parentNom: parent?.nom ?? null,
      decideurEmail: decideur?.email ?? null,
      createdAt:
        demande.createdAt instanceof Date
          ? demande.createdAt.toISOString()
          : (demande.createdAt?.toString() ?? null),
    };
  }

  private normalizeText(value?: string | null): string | null {
    const normalized = value?.trim();
    return normalized ? normalized : null;
  }

  private toObjectId(value: string, label = 'Identifiant'): Types.ObjectId {
    if (!isValidObjectId(value)) {
      throw new BadRequestException(`${label} invalide`);
    }
    return new Types.ObjectId(value);
  }

  private parseAbsenceJustificationDate(value: string): Date {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException(
        'La date d’absence doit être au format YYYY-MM-DD.',
      );
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime()) || this.dateKey(date) !== value) {
      throw new BadRequestException('Date d’absence invalide.');
    }
    return date;
  }

  private dateKey(date: Date): string {
    return date.toISOString().slice(0, 10);
  }

  private submissionVersion(rawDemande: unknown): string {
    const updatedAt = (rawDemande as { updatedAt?: Date | string | null })
      .updatedAt;
    const updatedAtMs = updatedAt ? new Date(updatedAt).getTime() : Number.NaN;
    return Number.isFinite(updatedAtMs)
      ? updatedAtMs.toString()
      : Date.now().toString();
  }

  private buildJustifiedAbsenceNote(
    parentNote?: string | null,
    decisionNote?: string | null,
  ): string {
    const parts = [
      'Justification parent validée par la direction.',
      this.normalizeText(parentNote)
        ? `Motif parent : ${this.normalizeText(parentNote)}`
        : null,
      this.normalizeText(decisionNote)
        ? `Note direction : ${this.normalizeText(decisionNote)}`
        : null,
    ].filter(Boolean);
    return parts.join(' ');
  }

  private safeFileName(originalName: string): string {
    const sanitized = originalName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100);
    return sanitized || 'justificatif';
  }

  private async notifyDirectionAbsenceJustification(
    ecoleId: string,
    demandeId: string,
    submissionVersion: string,
    elevePrenom: string,
    eleveNom: string,
    date: string,
  ): Promise<void> {
    try {
      const directionAdmins = await this.userModel
        .find({
          ecoleId,
          roles: { $in: [Role.DIRECTEUR, Role.ADMIN] },
        })
        .select('_id')
        .lean()
        .exec();
      const destinataireIds = directionAdmins.map((u) => u._id.toString());
      if (destinataireIds.length === 0) return;

      await this.notificationRules.dispatch({
        ecoleId,
        eventId: `absence-justification:${demandeId}:soumise:${submissionVersion}`,
        type: NotificationBusinessEventType.VALIDATION_REQUISE,
        recipients: { directionAdmins: destinataireIds },
        subject: {
          elevePrenom,
          eleveNom,
        },
        ressourceId: demandeId,
        occurredAt: date,
        message: `${elevePrenom} ${eleveNom} — justificatif d'absence à valider.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Notification justificatif absence non envoyée (${demandeId}): ${message}`,
      );
    }
  }

  private async notifyParentsJustificationDecision(
    ecoleId: string,
    demandeId: string,
    eleve: { parentIdsRevoques?: unknown[]; parentIds?: unknown[]; prenom?: string; nom?: string },
    date: Date,
    accepted: boolean,
  ): Promise<void> {
    const parentIds = linkedParents(eleve)
      .map((id) => id?.toString())
      .filter((id): id is string => Boolean(id));
    if (parentIds.length === 0) return;
    const child = `${eleve.prenom ?? ''} ${eleve.nom ?? ''}`.trim();
    const dateLabel = date.toLocaleDateString('fr-FR');
    await this.notificationRules
      .dispatch({
        ecoleId,
        eventId: `absence-justification:${demandeId}:${accepted ? 'acceptee' : 'rejetee'}`,
        type: accepted
          ? NotificationBusinessEventType.ABSENCE_ENREGISTREE
          : NotificationBusinessEventType.JUSTIFICATION_DEMANDEE,
        recipients: { parents: parentIds },
        subject: {
          elevePrenom: eleve.prenom,
          eleveNom: eleve.nom,
        },
        ressourceId: demandeId,
        occurredAt: date,
        message: accepted
          ? `La justification d'absence de ${child} du ${dateLabel} a été validée.`
          : `La justification d'absence de ${child} du ${dateLabel} a été rejetée par la direction.`,
      })
      .catch(() => {});
  }

  private async assertEleveAccessible(
    ecoleId: string,
    eleveId: string,
    user: { userId: string; roles: string[] },
  ) {
    const eleve = await this.eleveModel
      .findOne({
        _id: new Types.ObjectId(eleveId),
        ecoleId: new Types.ObjectId(ecoleId),
        actif: true,
      })
      .select('_id prenom nom sectionId ecoleId')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const allowedSectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (allowedSectionIds !== null) {
      const sid = eleve.sectionId?.toString();
      if (!sid || !allowedSectionIds.includes(sid)) {
        throw new ForbiddenException(
          'Accès refusé : élève hors de votre périmètre de section',
        );
      }
    }
    return eleve;
  }

  private verifyQrToken(token: string): {
    ecoleId: string;
    eleveId: string;
    exp: number;
  } {
    const [body, signature] = token.split('.');
    if (!body || !signature) throw new BadRequestException('QR invalide');
    const expected = this.signQrBody(body);
    const given = Buffer.from(signature);
    const ref = Buffer.from(expected);
    if (given.length !== ref.length || !timingSafeEqual(given, ref)) {
      throw new BadRequestException('QR invalide');
    }
    let payload: {
      typ?: string;
      ecoleId?: string;
      eleveId?: string;
      exp?: number;
    };
    try {
      payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    } catch {
      throw new BadRequestException('QR invalide');
    }
    if (
      payload.typ !== 'doniso-presence-qr' ||
      !payload.ecoleId ||
      !payload.eleveId ||
      !payload.exp
    ) {
      throw new BadRequestException('QR invalide');
    }
    if (payload.exp < Date.now()) {
      throw new BadRequestException('QR expiré');
    }
    return {
      ecoleId: payload.ecoleId,
      eleveId: payload.eleveId,
      exp: payload.exp,
    };
  }

  private signQrBody(body: string): string {
    const secret =
      this.config?.get<string>('JWT_SECRET') ??
      process.env.JWT_SECRET ??
      'doniso-dev-secret';
    return createHmac('sha256', secret).update(body).digest('base64url');
  }

  private base64url(input: string): string {
    return Buffer.from(input, 'utf8').toString('base64url');
  }
}
