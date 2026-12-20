import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ElevesService } from '../eleves/eleves.service';
import { AcquisService } from '../acquis/acquis.service';
import { FamilleService } from '../famille/famille.service';
import { PresencesService } from '../presences/presences.service';
import { AgendaService } from '../agenda/agenda.service';
import { GalerieService } from '../galerie/galerie.service';
import { MessagesService } from '../messages/messages.service';
import { NotificationsService } from '../notifications/notifications.service';
import { Role } from '../common/enums/roles.enum';
import { VieQuotidienneService } from '../vie-quotidienne/vie-quotidienne.service';

type PresenceLike = { date: Date | string; statut: string; session?: string };
type EleveLike = {
  _id: unknown;
  sectionId?: unknown;
  vulnerabilite?: { amenagementRequis?: boolean } | null;
};
type EventLike = {
  _id?: unknown;
  sectionId?: unknown;
  dateDebut?: Date | string;
  type?: string;
  titre?: string;
};
type CantineLike = {
  cantineEtat?: string;
  date: string;
  repas?: string | null;
  menuCantine?: string[] | string | null;
  platPrincipal?: string | null;
  accompagnement?: string | null;
  dessert?: string | null;
  boisson?: string | null;
  commentaire?: string | null;
};

@Injectable()
export class ParentService {
  private readonly logger = new Logger(ParentService.name);

  constructor(
    private readonly elevesService: ElevesService,
    private readonly acquisService: AcquisService,
    private readonly familleService: FamilleService,
    private readonly presencesService: PresencesService,
    private readonly agendaService: AgendaService,
    private readonly galerieService: GalerieService,
    private readonly messagesService: MessagesService,
    private readonly notificationsService: NotificationsService,
    private readonly vieQuotidienneService: VieQuotidienneService,
  ) {}

  async getChildSummary(
    eleveId: string,
    parentId: string,
    ecoleId: string,
    annee: number,
    mois: number,
  ) {
    const eleve = (await this.elevesService.findOne(
      eleveId,
      { userId: parentId, roles: [Role.PARENT] },
      ecoleId,
    )) as EleveLike;

    const today = new Date();
    const todayIso = today.toISOString().slice(0, 10);
    const in30 = new Date(today);
    in30.setDate(today.getDate() + 30);

    const indisponibles: string[] = [];
    const [
      responsables,
      acquis,
      presences,
      gallery,
      inbox,
      unreadMessages,
      events,
      vieQuotidienne,
    ] = await Promise.all([
      this.optional(
        'responsables légaux',
        this.familleService.getFamille(
          eleveId,
          { userId: parentId, roles: [Role.PARENT] },
          ecoleId,
        ),
        [],
      ),
      this.optional(
        'acquis',
        this.acquisService.findByEleve(eleveId, ecoleId, {
          userId: parentId,
          roles: [Role.PARENT],
        }),
        [],
        indisponibles,
      ),
      this.optional(
        'présences',
        this.presencesService.findByEleveMonth(
          eleveId,
          annee,
          mois,
          parentId,
          ecoleId,
        ),
        [],
        indisponibles,
      ),
      this.optional(
        'galerie',
        this.galerieService.getChildPreview(ecoleId, eleveId, parentId),
        { photos: [], ids: [] },
      ),
      this.optional(
        'boîte de réception',
        this.messagesService.findInbox(ecoleId, parentId, 1, 3),
        {
          items: [],
          total: 0,
          page: 1,
          limit: 3,
        },
      ),
      this.optional(
        'messages non lus',
        this.messagesService.countUnread(ecoleId, parentId),
        {
          nonLus: 0,
          nonLusVocaux: 0,
        },
      ),
      this.optional(
        'agenda',
        this.agendaService.findByEcole(
          ecoleId,
          todayIso,
          in30.toISOString().slice(0, 10),
          { userId: parentId, roles: [Role.PARENT] },
        ),
        [],
      ),
      this.optional(
        'vie quotidienne',
        this.vieQuotidienneService.getByEleve(
          eleveId,
          ecoleId,
          { userId: parentId, roles: [Role.PARENT] },
          18,
        ),
        [],
      ),
    ]);
    const unreadNotifications = await this.optional(
      'notifications galerie',
      this.notificationsService.countUnreadForResources(
        ecoleId,
        parentId,
        gallery.ids,
      ),
      { nonLues: 0 },
    );

    const presentCount = presences.filter((p) => p.statut === 'present').length;
    const cantineCount = presences.filter((p) => p.statut === 'cantine').length;
    const justifieCount = presences.filter(
      (p) => p.statut === 'justifie',
    ).length;
    const absentCount = presences.filter((p) => p.statut === 'absent').length;
    const totalPresence = presences.length;

    const presenceStats = {
      present: presentCount,
      absent: absentCount,
      justifie: justifieCount,
      cantine: cantineCount,
      total: totalPresence,
      tauxPresent:
        totalPresence > 0
          ? Math.round(((presentCount + cantineCount) / totalPresence) * 100)
          : 0,
    };

    const acquisSummary = {
      total: acquis.length,
      acquis: acquis.filter((a) => a.niveau === 'acquis').length,
      enCours: acquis.filter((a) => a.niveau === 'en_cours').length,
      nonEvalue: acquis.filter((a) => a.niveau === 'non_evalue').length,
    };

    const todayPresence = this.buildTodayPresence(
      presences as PresenceLike[],
      todayIso,
    );
    const childEvents = this.filterEventsForChild(events as EventLike[], eleve);
    const todayActivities = childEvents
      .filter((event) =>
        event.dateDebut
          ? new Date(event.dateDebut).toISOString().slice(0, 10) === todayIso
          : false,
      )
      .filter((event) =>
        ['ACTIVITE', 'RYTHME', 'RAPPEL'].includes(event.type ?? ''),
      )
      .slice(0, 3);
    const nextEvent = childEvents[0] ?? null;
    const alerts = this.buildAlerts(todayPresence.status, eleve, absentCount);

    return {
      eleve,
      child: eleve,
      indisponibles,
      responsables,
      acquis,
      presences,
      presenceStats,
      acquisSummary,
      todayPresence,
      latestPhotos: gallery.photos,
      latestMessages: inbox.items,
      nextEvent,
      upcomingEvents: childEvents.slice(0, 5),
      todayActivities,
      cantineHistory: this.buildCantineHistory(vieQuotidienne as CantineLike[]),
      alerts,
      unreadMessages: unreadMessages.nonLus,
      notificationCount: unreadNotifications.nonLues,
      generatedAt: new Date().toISOString(),
    };
  }

  async getBilanSemaine(
    eleveId: string,
    parentId: string,
    ecoleId: string,
    dateDebut: string,
    dateFin: string,
  ) {
    const eleve = (await this.elevesService.findOne(
      eleveId,
      { userId: parentId, roles: [Role.PARENT] },
      ecoleId,
    )) as EleveLike & { prenom: string; nom: string };

    const debut = new Date(dateDebut);
    const fin = new Date(dateFin + 'T23:59:59.999Z');
    const todayIso = new Date().toISOString().slice(0, 10);
    const in30 = new Date();
    in30.setDate(in30.getDate() + 30);

    const [presencesSemaine, allAcquis, photosCount, events] =
      await Promise.all([
        this.optional(
          'présences semaine',
          this.presencesService.findByEleveRange(
            eleveId,
            debut,
            fin,
            parentId,
            ecoleId,
          ),
          [],
        ),
        this.optional(
          'acquis semaine',
          this.acquisService.findByEleve(eleveId, ecoleId, {
            userId: parentId,
            roles: [Role.PARENT],
          }),
          [],
        ),
        this.optional(
          'galerie semaine',
          this.galerieService.countForChild(
            ecoleId,
            eleveId,
            parentId,
            debut,
            fin,
          ),
          0,
        ),
        this.optional(
          'agenda semaine',
          this.agendaService.findByEcole(
            ecoleId,
            todayIso,
            in30.toISOString().slice(0, 10),
            { userId: parentId, roles: [Role.PARENT] },
          ),
          [],
        ),
      ]);

    const present = presencesSemaine.filter(
      (p) => p.statut === 'present' || p.statut === 'cantine',
    ).length;
    const absent = presencesSemaine.filter(
      (p) => p.statut === 'absent' || p.statut === 'justifie',
    ).length;
    const total = presencesSemaine.length;

    // Acquis nouveaux cette semaine (niveau === acquis ET updatedAt dans la plage)
    const acquisNouveaux = allAcquis
      .filter((a) => {
        if (a.niveau !== 'acquis') return false;
        const updAt = new Date(
          (a as unknown as Record<string, unknown>)['updatedAt'] as string,
        );
        return updAt >= debut && updAt <= fin;
      })
      .map((a) => ({ competence: a.competence, domaine: a.domaine ?? null }));

    const nextEvent =
      this.filterEventsForChild(events as EventLike[], eleve)[0] ?? null;

    return {
      eleve: {
        prenom: (eleve as Record<string, unknown>)['prenom'] as string,
        nom: (eleve as Record<string, unknown>)['nom'] as string,
      },
      semaine: { debut: dateDebut, fin: dateFin },
      presences: { present, absent, total },
      acquisNouveaux,
      photosCount,
      nextEvent: nextEvent
        ? {
            titre: nextEvent.titre ?? '',
            dateDebut: nextEvent.dateDebut ?? '',
            type: nextEvent.type ?? '',
          }
        : null,
    };
  }

  private async optional<T>(
    label: string,
    promise: Promise<T>,
    fallback: T,
    indisponibles?: string[],
  ): Promise<T> {
    try {
      return await promise;
    } catch (error) {
      // Ne pas présenter une suspension des droits comme une simple panne.
      if (error instanceof HttpException && [401, 403].includes(error.getStatus())) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Résumé parent partiel : ${label} indisponible (${message}).`,
      );
      indisponibles?.push(label);
      return fallback;
    }
  }

  private buildCantineHistory(entries: CantineLike[]) {
    return entries
      .filter(
        (entry) =>
          entry.cantineEtat ||
          entry.repas ||
          this.normalizeMenuCantine(entry.menuCantine).length > 0 ||
          entry.platPrincipal ||
          entry.accompagnement ||
          entry.dessert ||
          entry.boisson,
      )
      .slice(0, 10)
      .map((entry) => ({
        date: entry.date,
        repas: entry.cantineEtat ?? entry.repas ?? null,
        menuCantine: this.normalizeMenuCantine(entry.menuCantine),
        platPrincipal: entry.platPrincipal ?? null,
        accompagnement: entry.accompagnement ?? null,
        dessert: entry.dessert ?? null,
        boisson: entry.boisson ?? null,
        commentaire: entry.commentaire ?? null,
      }));
  }

  private normalizeMenuCantine(
    value: string[] | string | null | undefined,
  ): string[] {
    if (Array.isArray(value)) return value.filter(Boolean);
    if (typeof value === 'string') {
      return value
        .split(/\s*(?:[·|,-]| - )\s*/g)
        .map((item) => item.trim())
        .filter(Boolean);
    }
    return [];
  }

  private buildTodayPresence(presences: PresenceLike[], todayIso: string) {
    const records = presences.filter(
      (p) => new Date(p.date).toISOString().slice(0, 10) === todayIso,
    );
    const statuses = records.map((p) => p.statut);
    let status: 'present' | 'absent' | 'justifie' | 'cantine' | 'unknown' =
      'unknown';
    if (statuses.includes('absent')) status = 'absent';
    else if (statuses.includes('present')) status = 'present';
    else if (statuses.includes('justifie')) status = 'justifie';
    else if (statuses.includes('cantine')) status = 'cantine';
    const latestDate = records.reduce<Date | null>((latest, record) => {
      const current = new Date(record.date);
      if (Number.isNaN(current.getTime())) return latest;
      return !latest || current > latest ? current : latest;
    }, null);

    return {
      status,
      records,
      updatedAt: latestDate ? latestDate.toISOString() : null,
    };
  }

  private filterEventsForChild(events: EventLike[], eleve: EleveLike) {
    const sectionId = this.idToString(eleve.sectionId);
    return events.filter((event) => {
      const eventSectionId = this.idToString(event.sectionId);
      // `!sectionId` (élève sans section assignée) ne doit PAS rendre la
      // condition vraie pour tout événement : seuls les événements globaux
      // (sans section) doivent rester visibles pour un enfant non affecté,
      // pas ceux de toutes les autres classes de l'école.
      return !eventSectionId || eventSectionId === sectionId;
    });
  }

  private buildAlerts(
    todayStatus: string,
    eleve: EleveLike,
    absentCount: number,
  ) {
    const alerts: Array<{
      type: string;
      priority: 'normal' | 'important' | 'urgent';
      message: string;
    }> = [];
    if (todayStatus === 'absent') {
      alerts.push({
        type: 'absence',
        priority: 'urgent',
        message: "Absence enregistrée aujourd'hui.",
      });
    }
    if (absentCount >= 3) {
      alerts.push({
        type: 'attendance',
        priority: 'important',
        message: `${absentCount} absences ce mois-ci.`,
      });
    }
    if (eleve.vulnerabilite?.amenagementRequis) {
      alerts.push({
        type: 'health',
        priority: 'important',
        message: 'Aménagement ou suivi particulier à consulter.',
      });
    }
    return alerts;
  }

  private idToString(value: unknown): string | null {
    if (!value) return null;
    if (typeof value === 'string') return value;
    if (typeof value === 'object' && 'toString' in value)
      return value.toString();
    return null;
  }
}
