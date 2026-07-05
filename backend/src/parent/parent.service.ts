import { Injectable } from '@nestjs/common';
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

    const [
      responsables,
      acquis,
      presences,
      photos,
      inbox,
      unreadMessages,
      unreadNotifications,
      events,
      vieQuotidienne,
    ] = await Promise.all([
      this.familleService.getFamille(eleveId),
      this.acquisService.findByEleve(eleveId, ecoleId, {
        userId: parentId,
        roles: [Role.PARENT],
      }),
      this.presencesService.findByEleveMonth(eleveId, annee, mois, parentId),
      this.galerieService.findByEcole(
        ecoleId,
        undefined,
        undefined,
        eleveId,
        parentId,
        [Role.PARENT],
      ),
      this.messagesService.findInbox(ecoleId, parentId, 1, 3),
      this.messagesService.countUnread(ecoleId, parentId),
      this.notificationsService.countUnreadForResource(
        ecoleId,
        parentId,
        eleveId,
      ),
      this.agendaService.findByEcole(
        ecoleId,
        todayIso,
        in30.toISOString().slice(0, 10),
        { userId: parentId, roles: [Role.PARENT] },
      ),
      this.vieQuotidienneService.getByEleve(
        eleveId,
        ecoleId,
        { userId: parentId, roles: [Role.PARENT] },
        18,
      ),
    ]);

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
      responsables,
      acquis,
      presences,
      presenceStats,
      acquisSummary,
      todayPresence,
      latestPhotos: photos.slice(0, 4),
      latestMessages: inbox.items,
      nextEvent,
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
    const fin = new Date(dateFin + 'T23:59:59');
    const todayIso = new Date().toISOString().slice(0, 10);
    const in30 = new Date();
    in30.setDate(in30.getDate() + 30);

    const annee = debut.getFullYear();
    const mois = debut.getMonth() + 1;

    const [presencesMois, allAcquis, photos, events] = await Promise.all([
      this.presencesService.findByEleveMonth(eleveId, annee, mois, parentId),
      this.acquisService.findByEleve(eleveId, ecoleId, {
        userId: parentId,
        roles: [Role.PARENT],
      }),
      this.galerieService.findByEcole(
        ecoleId,
        undefined,
        undefined,
        eleveId,
        parentId,
        [Role.PARENT],
      ),
      this.agendaService.findByEcole(
        ecoleId,
        todayIso,
        in30.toISOString().slice(0, 10),
        { userId: parentId, roles: [Role.PARENT] },
      ),
    ]);

    // Présences filtrées sur la semaine
    const presencesSemaine = presencesMois.filter((p) => {
      const d = new Date(p.date);
      return d >= debut && d <= fin;
    });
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

    // Photos publiées cette semaine
    const photosCount = photos.filter((p) => {
      const cr = new Date(
        (p as Record<string, unknown>)['createdAt'] as string,
      );
      return cr >= debut && cr <= fin;
    }).length;

    const nextEvent = events[0] ?? null;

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
            titre: (nextEvent as EventLike & { titre?: string }).titre ?? '',
            dateDebut:
              (nextEvent as EventLike & { dateDebut?: Date | string })
                .dateDebut ?? '',
            type: (nextEvent as EventLike & { type?: string }).type ?? '',
          }
        : null,
    };
  }

  private buildCantineHistory(entries: CantineLike[]) {
    return entries
      .filter(
        (entry) =>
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
        repas: entry.repas ?? null,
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
    return {
      status,
      records,
      updatedAt: records.length > 0 ? new Date().toISOString() : null,
    };
  }

  private filterEventsForChild(events: EventLike[], eleve: EleveLike) {
    const sectionId = this.idToString(eleve.sectionId);
    return events.filter((event) => {
      const eventSectionId = this.idToString(event.sectionId);
      return !eventSectionId || !sectionId || eventSectionId === sectionId;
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
