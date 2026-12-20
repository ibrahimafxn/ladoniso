import { linkedParents } from '../eleves/student-scope';
import {
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Presence, PresenceDocument, StatutPresence } from '../presences/presence.schema';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Pointage, PointageDocument } from './pointage.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from '../notifications/notification-rules.service';
import { SectionAccessService } from '../sections/section-access.service';
import { ecoleObjectId } from '../common/tenant-scope';

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

@Injectable()
export class PointageService {
  private readonly logger = new Logger(PointageService.name);

  constructor(
    @InjectModel(Pointage.name) private pointageModel: Model<PointageDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private readonly notificationRules: NotificationRulesService,
    private readonly sectionAccess: SectionAccessService,
    @InjectModel(Presence.name) private readonly presences?: Model<PresenceDocument>,
  ) {}

  async getBySection(
    ecoleId: string,
    sectionId: string | undefined,
    date: string,
    allowedSectionIds?: string[] | null,
  ) {
    if (
      allowedSectionIds !== undefined &&
      allowedSectionIds !== null &&
      allowedSectionIds.length === 0
    ) {
      return [];
    }

    if (sectionId && allowedSectionIds && !allowedSectionIds.includes(sectionId)) {
      throw new ForbiddenException('Classe non attribuée');
    }
    const schoolId = ecoleObjectId(ecoleId);
    const filter: Record<string, unknown> = {
      ecoleId: schoolId,
      actif: true,
    };
    if (sectionId) {
      filter.sectionId = new Types.ObjectId(sectionId);
    } else if (allowedSectionIds !== undefined && allowedSectionIds !== null) {
      filter.sectionId = {
        $in: allowedSectionIds.map((id) => new Types.ObjectId(id)),
      };
    }

    const eleves = await this.eleveModel
      .find(filter)
      .sort({ nom: 1, prenom: 1 })
      .lean()
      .exec();

    if (eleves.length === 0) return [];

    const eleveIds = eleves.map((eleve) => eleve._id);
    const pointages = await this.pointageModel
      .find({ ecoleId: schoolId, date, eleveId: { $in: eleveIds } })
      .lean()
      .exec();

    // L'appel et le passage au portail restent deux observations distinctes.
    const onSite = pointages.filter((p) => p.heureArrivee && !p.heureDepart);
    const sessions = new Map<string, string[]>();
    if (onSite.length && this.presences) {
      const absences = await this.presences.find({
        ecoleId: schoolId,
        date: new Date(date),
        statut: StatutPresence.ABSENT,
        eleveId: { $in: onSite.map((p) => p.eleveId) },
      }).select('eleveId session').lean().exec();
      for (const item of absences) {
        const key = item.eleveId.toString();
        sessions.set(key, [...(sessions.get(key) ?? []), item.session]);
      }
    }
    const map = new Map(pointages.map((p) => [p.eleveId.toString(), p]));

    return eleves.map((e) => ({
      eleveId: e._id.toString(),
      prenom: e.prenom,
      nom: e.nom,
      genre: e.genre,
      photoMinioPath: null,
      absencesAVerifier: sessions.get(e._id.toString()) ?? [],
      heureArrivee: map.get(e._id.toString())?.heureArrivee ?? null,
      heureDepart: map.get(e._id.toString())?.heureDepart ?? null,
    }));
  }

  async pointerArrivee(
    ecoleId: string,
    eleveId: string,
    date: string,
    user: { userId: string; roles: string[] },
    occurredAt?: string,
  ) {
    const receivedAt = new Date();
    const eventAt = this.eventTime(occurredAt, receivedAt, date);
    const schoolId = ecoleObjectId(ecoleId);
    const studentId = new Types.ObjectId(eleveId);
    const eleve = await this.eleveModel
      .findOne({
        _id: studentId,
        ecoleId: schoolId,
        actif: true,
      }, '_id sectionId prenom nom parentIds parentIdsRevoques')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.assertElevePointageAllowed(ecoleId, eleve, user);

    const pointage = await this.pointageModel
      .findOneAndUpdate(
        {
          ecoleId: schoolId,
          eleveId: studentId,
          date,
          heureArrivee: null,
          heureDepart: null,
        },
        {
          $set: {
            heureArrivee: eventAt.toISOString().slice(11, 16),
            arriveePar: user.userId,
            arriveeSaisieLe: eventAt,
            arriveeRecueLe: receivedAt,
            sectionId: eleve.sectionId ?? null,
          },
        },
        { upsert: true, returnDocument: 'after', lean: true },
      )
      .exec()
      .catch((error: unknown) => {
        if ((error as { code?: number })?.code === 11000) {
          throw new ConflictException('Arrivée déjà enregistrée. Actualisez le pointage.');
        }
        throw error;
      });
    await this.notifyPointageParents(
      ecoleId,
      eleve,
      date,
      NotificationBusinessEventType.PRESENCE_ENREGISTREE,
      'arrivee',
      `${eleve.prenom} ${eleve.nom} est arrivé(e) à l'école à ${
        pointage?.heureArrivee ?? nowHHMM()
      }.`,
    );
    return pointage;
  }

  async pointerDepart(
    ecoleId: string,
    eleveId: string,
    date: string,
    user: { userId: string; roles: string[] },
    occurredAt?: string,
  ) {
    const receivedAt = new Date();
    const eventAt = this.eventTime(occurredAt, receivedAt, date);
    const schoolId = ecoleObjectId(ecoleId);
    const studentId = new Types.ObjectId(eleveId);
    const eleve = await this.eleveModel
      .findOne({
        _id: studentId,
        ecoleId: schoolId,
        actif: true,
      }, '_id sectionId prenom nom parentIds parentIdsRevoques')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.assertElevePointageAllowed(ecoleId, eleve, user);

    const pointage = await this.pointageModel
      .findOneAndUpdate(
        {
          ecoleId: schoolId,
          eleveId: studentId,
          date,
          heureArrivee: { $ne: null },
          heureDepart: null,
          $or: [
            { arriveeSaisieLe: { $lte: eventAt } },
            { arriveeSaisieLe: null, heureArrivee: { $lte: eventAt.toISOString().slice(11, 16) } },
          ],
        },
        {
          $set: {
            heureDepart: eventAt.toISOString().slice(11, 16),
            departPar: user.userId,
            departSaisieLe: eventAt,
            departRecueLe: receivedAt,
            sectionId: eleve.sectionId ?? null,
          },
        },
        { upsert: false, returnDocument: 'after', lean: true },
      )
      .exec();
    if (!pointage) {
      throw new ConflictException('Vérifiez l’arrivée, l’ordre des horaires et les départs déjà enregistrés.');
    }
    await this.notifyPointageParents(
      ecoleId,
      eleve,
      date,
      NotificationBusinessEventType.SORTIE_ENREGISTREE,
      'depart',
      `${eleve.prenom} ${eleve.nom} a quitté l'école à ${
        pointage?.heureDepart ?? nowHHMM()
      }.`,
    );
    return pointage;
  }

  async getHistorique(
    ecoleId: string,
    dateDebut: string,
    dateFin: string,
    sectionIds?: string[] | null,
    currentRosterOnly = sectionIds != null,
  ) {
    if (currentRosterOnly && !sectionIds?.length) return [];
    const schoolId = ecoleObjectId(ecoleId);
    const sectionObjectIds: Types.ObjectId[] = (sectionIds ?? []).map(
      (id) => new Types.ObjectId(id),
    );
    const filter = {
      ecoleId: schoolId,
      date: { $gte: dateDebut, $lte: dateFin },
      ...(sectionIds != null ? { sectionId: { $in: sectionObjectIds } } : {}),
    };
    // sectionIds === null/undefined → aucune restriction (staff non-enseignant)
    // sectionIds === []            → enseignant sans section → aucun résultat
    if (sectionIds != null && !sectionObjectIds.length) return [];

    const pointages = await this.pointageModel
      .find(filter)
      .sort({ date: -1, heureArrivee: 1 })
      .lean()
      .exec();

    if (pointages.length === 0) return [];

    const eleveIdSet = [...new Set(pointages.map((p) => p.eleveId.toString()))];
    const eleves = await this.eleveModel
      .find({
        _id: { $in: eleveIdSet.map((id) => new Types.ObjectId(id)) },
        ecoleId: schoolId,
        // La classe du pointage ne suffit pas après une mutation de l'élève.
        ...(currentRosterOnly ? { actif: true, sectionId: { $in: sectionObjectIds } } : {}),
      })
      .select('prenom nom genre')
      .lean()
      .exec();
    const eleveMap = new Map(eleves.map((e) => [e._id.toString(), e]));

    const visible = currentRosterOnly
      ? pointages.filter((p) => eleveMap.has(p.eleveId.toString()))
      : pointages;
    return visible.map((p) => ({
      ...p,
      prenom: eleveMap.get(p.eleveId.toString())?.prenom ?? '—',
      nom: eleveMap.get(p.eleveId.toString())?.nom ?? '—',
      genre: eleveMap.get(p.eleveId.toString())?.genre ?? '—',
    }));
  }

  async resetPointage(ecoleId: string, eleveId: string, date: string) {
    const schoolId = ecoleObjectId(ecoleId);
    await this.pointageModel
      .deleteOne({
        ecoleId: schoolId,
        eleveId: new Types.ObjectId(eleveId),
        date,
      })
      .exec();
    return { reset: true };
  }

  private eventTime(
    value: string | undefined,
    received: Date,
    date: string,
  ): Date {
    if (!value) return received; // compatibilité des anciens clients en ligne
    const event = new Date(value);
    if (
      !Number.isFinite(event.getTime()) ||
      event.getTime() > received.getTime() + 5 * 60_000 ||
      received.getTime() - event.getTime() > 31 * 86400_000 ||
      event.toISOString().slice(0, 10) !== date
    ) {
      throw new BadRequestException(
        'Horodatage du pointage invalide, trop ancien, futur ou différent du jour sélectionné.',
      );
    }
    return event;
  }

  private async assertElevePointageAllowed(
    ecoleId: string,
    eleve: { sectionId?: Types.ObjectId | null },
    user: { userId: string; roles: string[] },
  ): Promise<void> {
    const allowedSectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (allowedSectionIds === null) return;

    const sectionId = eleve.sectionId?.toString();
    if (!sectionId || !allowedSectionIds.includes(sectionId)) {
      throw new ForbiddenException(
        'Accès refusé : élève hors de votre périmètre de section',
      );
    }
  }

  private async notifyPointageParents(
    ecoleId: string,
    eleve: {
      _id: unknown;
      prenom: string;
      nom: string;
      parentIds?: Types.ObjectId[];
      parentIdsRevoques?: Types.ObjectId[];
    },
    date: string,
    type: NotificationBusinessEventType,
    action: 'arrivee' | 'depart',
    message: string,
  ) {
    const parentIds = linkedParents(eleve).map((parentId) =>
      parentId.toString(),
    );
    if (parentIds.length === 0) return;

    const eleveId = eleve._id?.toString();
    if (!eleveId) return;

    try {
      await this.notificationRules.dispatch({
        ecoleId,
        eventId: `pointage:${action}:${eleveId}:${date}`,
        type,
        recipients: { parents: parentIds },
        subject: {
          eleveId,
          elevePrenom: eleve.prenom,
          eleveNom: eleve.nom,
        },
        ressourceId: eleveId,
        occurredAt: date,
        message,
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Notification pointage non envoyée pour ${eleveId}: ${errorMessage}`,
      );
    }
  }
}
