import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createHmac, timingSafeEqual } from 'crypto';
import { ConfigService } from '@nestjs/config';
import {
  Presence,
  PresenceDocument,
  SessionPresence,
  StatutPresence,
} from './presence.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { BulkPresenceDto } from './dto/bulk-presence.dto';
import { UpdatePresenceDto } from './dto/update-presence.dto';
import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from '../notifications/notification-rules.service';
import { SectionAccessService } from '../sections/section-access.service';
import { Role } from '../common/enums/roles.enum';
import { SmsService } from '../sms/sms.service';
import { CalendrierScolaireService } from '../calendrier-scolaire/calendrier-scolaire.service';

@Injectable()
export class PresencesService {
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
      .select('_id ecoleId sectionId prenom nom parentIds')
      .lean()
      .exec();
    const eleveMap = new Map(eleves.map((e) => [e._id.toString(), e]));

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
            note: p.note ?? null,
            saisiPar,
          },
        },
        upsert: true,
      },
    }));

    const result = await this.presenceModel.bulkWrite(ops);

    const presents = dto.presences.filter(
      (p) => p.statut === StatutPresence.PRESENT,
    );
    for (const p of presents) {
      const eleve = eleveMap.get(p.eleveId);
      if (!eleve?.parentIds?.length) continue;
      this.notificationRules
        .dispatch({
          ecoleId: dto.ecoleId,
          eventId: `presence:${p.eleveId}:${dto.date}:${p.session ?? session}`,
          type: NotificationBusinessEventType.PRESENCE_ENREGISTREE,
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
          message: `${eleve.prenom} ${eleve.nom} est bien présent à l'école.`,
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
      .findByIdAndUpdate(id, dto, { returnDocument: 'after' })
      .lean()
      .exec();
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
          parentIds: new Types.ObjectId(user.userId),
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
    const scopedEcoleId = ecoleId ? new Types.ObjectId(ecoleId) : undefined;
    if (parentId) {
      const eleveFilter: Record<string, unknown> = {
        _id: new Types.ObjectId(eleveId),
        parentIds: new Types.ObjectId(parentId),
      };
      if (scopedEcoleId) eleveFilter.ecoleId = scopedEcoleId;
      const eleve = await this.eleveModel
        .findOne(eleveFilter)
        .select('_id')
        .lean()
        .exec();
      if (!eleve) throw new ForbiddenException('Accès refusé à cet élève');
    }
    const filter: Record<string, unknown> = {
      eleveId: new Types.ObjectId(eleveId),
      date: { $gte: dateDebut, $lte: dateFin },
    };
    if (scopedEcoleId) filter.ecoleId = scopedEcoleId;
    return this.presenceModel
      .find(filter)
      .select('date session statut note')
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
