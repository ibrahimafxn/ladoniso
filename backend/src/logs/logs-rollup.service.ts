import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  JournalAcces,
  JournalAccesDocument,
  ActionLog,
  verbeCrudOf,
} from './journal-acces.schema';
import {
  JournalStatsJour,
  JournalStatsJourDocument,
} from './journal-stats-jour.schema';
import type { StatsUsage, VerbeCrud } from './stats-usage.type';

/** Forme neutre d'un pré-agrégat, qu'il vienne de Mongo ou d'un calcul direct. */
export interface RollupJour {
  jour: string;
  evenements: number;
  echecs: number;
  connexions: number;
  connexionsEchouees: number;
  parHeure: number[];
  actions: Array<{ cle: string; count: number }>;
  modules: Array<{ cle: string; count: number }>;
  echecsParAction: Array<{ cle: string; count: number }>;
  utilisateurs: Array<{
    userId: string;
    userEmail: string | null;
    roles: string[];
    evenements: number;
    connexions: number;
    derniereActivite: Date;
  }>;
}

const MS_JOUR = 86_400_000;
const TOP_UTILISATEURS = 25;
const TOP_MODULES = 15;
const TOP_ECHECS = 10;
/** Jours au plus rattrapés à la volée lors d'une lecture. */
const MAX_RATTRAPAGE_LECTURE = 40;

@Injectable()
export class LogsRollupService {
  private readonly logger = new Logger(LogsRollupService.name);

  constructor(
    @InjectModel(JournalAcces.name)
    private readonly journalModel: Model<JournalAccesDocument>,
    @InjectModel(JournalStatsJour.name)
    private readonly statsModel: Model<JournalStatsJourDocument>,
  ) {}

  // ── Planification ────────────────────────────────────────────────────────
  /**
   * Fige la journée écoulée. Programmé peu après minuit : à cette heure la
   * veille est close et ne recevra plus d'entrée, le pré-agrégat est donc
   * définitif.
   */
  @Cron('20 0 * * *', { timeZone: 'Africa/Abidjan' })
  async rollupQuotidien(): Promise<void> {
    const hier = LogsRollupService.jourDe(new Date(Date.now() - MS_JOUR));
    try {
      const nb = await this.rattraper(hier, hier);
      this.logger.log(`Pré-agrégat du ${hier} : ${nb} établissement(s).`);
    } catch (err) {
      this.logger.error(`Échec du pré-agrégat du ${hier}`, err as Error);
    }
  }

  /**
   * (Re)calcule les pré-agrégats sur une plage de jours, pour tous les
   * établissements ayant eu de l'activité. Idempotent — sert au premier
   * déploiement comme au rattrapage après une panne du planificateur.
   */
  async rattraper(jourDebut: string, jourFin: string): Promise<number> {
    const debut = new Date(`${jourDebut}T00:00:00.000Z`);
    const fin = new Date(`${jourFin}T23:59:59.999Z`);

    const ecoles = (await this.journalModel
      .distinct('ecoleId', {
        ecoleId: { $ne: null },
        timestamp: { $gte: debut, $lte: fin },
      })
      .exec()) as unknown as Types.ObjectId[];

    let ecrits = 0;
    for (const ecoleId of ecoles) {
      for (
        let t = new Date(`${jourDebut}T00:00:00.000Z`).getTime();
        t <= new Date(`${jourFin}T00:00:00.000Z`).getTime();
        t += MS_JOUR
      ) {
        const jour = LogsRollupService.jourDe(new Date(t));
        const rollup = await this.calculerJour(ecoleId, jour);
        await this.statsModel
          .updateOne(
            { ecoleId, jour },
            { $set: { ...rollup, ecoleId, calculeLe: new Date() } },
            { upsert: true },
          )
          .exec();
        ecrits++;
      }
    }
    return ecrits;
  }

  // ── Calcul ───────────────────────────────────────────────────────────────
  /** Pré-agrégat d'une journée entière. */
  async calculerJour(
    ecoleId: Types.ObjectId,
    jour: string,
  ): Promise<RollupJour> {
    return this.calculerPlage(
      ecoleId,
      jour,
      new Date(`${jour}T00:00:00.000Z`),
      new Date(`${jour}T23:59:59.999Z`),
    );
  }

  /**
   * Pré-agrégat sur une plage arbitraire, étiqueté `jour`. Sert aussi bien au
   * figeage d'une journée close qu'au calcul à la volée de la journée en cours.
   */
  async calculerPlage(
    ecoleId: Types.ObjectId,
    jour: string,
    debut: Date,
    fin: Date,
  ): Promise<RollupJour> {
    const vide = LogsRollupService.rollupVide(jour);
    const aggregate = (
      this.journalModel as unknown as {
        aggregate?: (pipeline: unknown[]) => { exec: () => Promise<unknown[]> };
      }
    ).aggregate;
    if (typeof aggregate !== 'function') return vide;

    const [raw] = (await aggregate
      .call(this.journalModel, [
        { $match: { ecoleId, timestamp: { $gte: debut, $lte: fin } } },
        {
          $facet: {
            parHeure: [
              { $match: { action: ActionLog.LOGIN } },
              { $group: { _id: { $hour: '$timestamp' }, count: { $sum: 1 } } },
            ],
            utilisateurs: [
              {
                $group: {
                  _id: '$userId',
                  userEmail: { $last: '$userEmail' },
                  roles: { $last: '$roles' },
                  evenements: { $sum: 1 },
                  connexions: {
                    $sum: {
                      $cond: [{ $eq: ['$action', ActionLog.LOGIN] }, 1, 0],
                    },
                  },
                  derniereActivite: { $max: '$timestamp' },
                },
              },
            ],
            actions: [{ $group: { _id: '$action', count: { $sum: 1 } } }],
            modules: [
              { $match: { module: { $nin: [null, ''] } } },
              { $group: { _id: '$module', count: { $sum: 1 } } },
            ],
            echecsParAction: [
              { $match: { success: false } },
              { $group: { _id: '$action', count: { $sum: 1 } } },
            ],
            totaux: [
              {
                $group: {
                  _id: null,
                  evenements: { $sum: 1 },
                  echecs: {
                    $sum: { $cond: [{ $eq: ['$success', false] }, 1, 0] },
                  },
                },
              },
            ],
          },
        },
      ])
      .exec()) as Array<Record<string, Array<Record<string, unknown>>>>;

    if (!raw) return vide;
    return LogsRollupService.mettreEnForme(jour, raw);
  }

  private static mettreEnForme(
    jour: string,
    raw: Record<string, Array<Record<string, unknown>>>,
  ): RollupJour {
    const out = LogsRollupService.rollupVide(jour);

    for (const row of raw.parHeure ?? []) {
      const h = Number(row._id ?? -1);
      if (h >= 0 && h < 24) out.parHeure[h] = Number(row.count ?? 0);
    }

    out.utilisateurs = (raw.utilisateurs ?? []).map((row) => ({
      userId: LogsRollupService.cle(row._id),
      userEmail: (row.userEmail as string | null) ?? null,
      roles: (row.roles as string[]) ?? [],
      evenements: Number(row.evenements ?? 0),
      connexions: Number(row.connexions ?? 0),
      derniereActivite: new Date(
        row.derniereActivite as string | number | Date,
      ),
    }));

    const compteurs = (
      lignes: Array<Record<string, unknown>> = [],
    ): Array<{ cle: string; count: number }> =>
      lignes.map((row) => ({
        cle: LogsRollupService.cle(row._id),
        count: Number(row.count ?? 0),
      }));

    out.actions = compteurs(raw.actions);
    out.modules = compteurs(raw.modules);
    out.echecsParAction = compteurs(raw.echecsParAction);

    const LOGIN: string = ActionLog.LOGIN;
    const LOGIN_FAILED: string = ActionLog.LOGIN_FAILED;
    for (const { cle, count } of out.actions) {
      if (cle === LOGIN) out.connexions += count;
      if (cle === LOGIN_FAILED) out.connexionsEchouees += count;
    }

    const totaux = (raw.totaux ?? [])[0];
    if (totaux) {
      out.evenements = Number(totaux.evenements ?? 0);
      out.echecs = Number(totaux.echecs ?? 0);
    }
    return out;
  }

  // ── Lecture ──────────────────────────────────────────────────────────────
  /**
   * Pré-agrégats d'une plage de jours CLOS, en calculant et figeant au passage
   * ceux qui manquent.
   *
   * Sans ce rattrapage paresseux, le tableau de bord perdrait tout son
   * historique le jour de la mise en service — les pré-agrégats n'existant pas
   * encore — et resterait muet si le planificateur venait à tomber. Le coût
   * n'est payé qu'une fois par jour et par établissement.
   */
  async assurerJours(
    ecoleId: Types.ObjectId,
    jourDebut: string,
    jourFin: string,
  ): Promise<RollupJour[]> {
    const existants = await this.rollupsPour(ecoleId, jourDebut, jourFin);
    const connus = new Set(existants.map((r) => r.jour));

    const manquants: string[] = [];
    for (
      let t = new Date(`${jourDebut}T00:00:00.000Z`).getTime();
      t <= new Date(`${jourFin}T00:00:00.000Z`).getTime();
      t += MS_JOUR
    ) {
      const jour = LogsRollupService.jourDe(new Date(t));
      if (!connus.has(jour)) manquants.push(jour);
    }

    // Garde-fou : une plage très large sur une base neuve ne doit pas
    // transformer un affichage de tableau de bord en travail de fond.
    if (manquants.length > MAX_RATTRAPAGE_LECTURE) {
      manquants.length = MAX_RATTRAPAGE_LECTURE;
    }

    for (const jour of manquants) {
      const rollup = await this.calculerJour(ecoleId, jour);
      await this.statsModel
        .updateOne(
          { ecoleId, jour },
          { $set: { ...rollup, ecoleId, calculeLe: new Date() } },
          { upsert: true },
        )
        .exec();
      existants.push(rollup);
    }

    return existants.sort((a, b) => a.jour.localeCompare(b.jour));
  }

  /** Pré-agrégats figés d'un établissement sur une plage de jours. */
  async rollupsPour(
    ecoleId: Types.ObjectId,
    jourDebut: string,
    jourFin: string,
  ): Promise<RollupJour[]> {
    const docs = await this.statsModel
      .find({ ecoleId, jour: { $gte: jourDebut, $lte: jourFin } })
      .sort({ jour: 1 })
      .lean<
        Array<{
          jour: string;
          evenements: number;
          echecs: number;
          connexions: number;
          connexionsEchouees: number;
          parHeure: number[];
          actions: Array<{ cle: string; count: number }>;
          modules: Array<{ cle: string; count: number }>;
          echecsParAction: Array<{ cle: string; count: number }>;
          utilisateurs: RollupJour['utilisateurs'];
        }>
      >()
      .exec();

    return docs.map((d) => ({
      jour: d.jour,
      evenements: d.evenements ?? 0,
      echecs: d.echecs ?? 0,
      connexions: d.connexions ?? 0,
      connexionsEchouees: d.connexionsEchouees ?? 0,
      parHeure:
        d.parHeure?.length === 24 ? d.parHeure : new Array<number>(24).fill(0),
      actions: d.actions ?? [],
      modules: d.modules ?? [],
      echecsParAction: d.echecsParAction ?? [],
      utilisateurs: (d.utilisateurs ?? []).map((u) => ({
        ...u,
        derniereActivite: new Date(u.derniereActivite),
      })),
    }));
  }

  // ── Fusion ───────────────────────────────────────────────────────────────
  /**
   * Recompose les statistiques de la période à partir des pré-agrégats
   * journaliers. Les classements (top utilisateurs / modules / échecs) et le
   * décompte d'utilisateurs distincts sont établis ICI, sur l'ensemble fusionné
   * — jamais jour par jour, ce qui les fausserait.
   */
  static fusionner(
    rollups: RollupJour[],
    periode: { from: string | null; to: string | null },
  ): StatsUsage {
    const crud: Record<VerbeCrud, number> = {
      creation: 0,
      lecture: 0,
      modification: 0,
      suppression: 0,
      autre: 0,
    };

    const parHeure = new Array<number>(24).fill(0);
    const actions = new Map<string, number>();
    const modules = new Map<string, number>();
    const echecs = new Map<string, number>();
    const utilisateurs = new Map<string, RollupJour['utilisateurs'][number]>();

    let evenements = 0;
    let totalEchecs = 0;
    let connexions = 0;
    let connexionsEchouees = 0;

    const connexionsParJour = rollups.map((r) => {
      evenements += r.evenements;
      totalEchecs += r.echecs;
      connexions += r.connexions;
      connexionsEchouees += r.connexionsEchouees;

      r.parHeure.forEach((n, h) => (parHeure[h] += n));
      for (const c of r.actions)
        actions.set(c.cle, (actions.get(c.cle) ?? 0) + c.count);
      for (const c of r.modules)
        modules.set(c.cle, (modules.get(c.cle) ?? 0) + c.count);
      for (const c of r.echecsParAction)
        echecs.set(c.cle, (echecs.get(c.cle) ?? 0) + c.count);

      for (const u of r.utilisateurs) {
        const cumul = utilisateurs.get(u.userId);
        if (!cumul) {
          utilisateurs.set(u.userId, { ...u });
          continue;
        }
        cumul.evenements += u.evenements;
        cumul.connexions += u.connexions;
        if (u.derniereActivite > cumul.derniereActivite) {
          cumul.derniereActivite = u.derniereActivite;
          cumul.userEmail = u.userEmail ?? cumul.userEmail;
          cumul.roles = u.roles.length ? u.roles : cumul.roles;
        }
      }

      return {
        jour: r.jour,
        reussies: r.connexions,
        echouees: r.connexionsEchouees,
      };
    });

    // Départage alphabétique systématique : à volume égal, l'ordre issu de
    // Mongo diffère entre un pré-agrégat relu et un calcul à la volée. Sans
    // ce second critère, le classement sauterait d'un rechargement à l'autre,
    // et la journée en cours ne s'ordonnerait pas comme les journées figées.
    const actionsTriees = [...actions.entries()]
      .map(([action, count]) => ({ action, count }))
      .sort((a, b) => b.count - a.count || a.action.localeCompare(b.action));
    for (const { action, count } of actionsTriees)
      crud[verbeCrudOf(action)] += count;

    const classer = (m: Map<string, number>, limite: number) =>
      [...m.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, limite);

    return {
      periode,
      totaux: {
        evenements,
        utilisateursActifs: utilisateurs.size,
        connexions,
        connexionsEchouees,
        echecs: totalEchecs,
      },
      connexionsParJour: connexionsParJour.sort((a, b) =>
        a.jour.localeCompare(b.jour),
      ),
      // Contrat inchangé : seules les heures effectivement fréquentées sont
      // renvoyées, le client complète les 24 créneaux.
      connexionsParHeure: parHeure
        .map((count, heure) => ({ heure, count }))
        .filter((h) => h.count > 0),
      utilisateurs: [...utilisateurs.values()]
        .sort(
          (a, b) =>
            b.evenements - a.evenements || a.userId.localeCompare(b.userId),
        )
        .slice(0, TOP_UTILISATEURS)
        .map((u) => ({
          userId: u.userId,
          userEmail: u.userEmail,
          roles: u.roles,
          evenements: u.evenements,
          connexions: u.connexions,
          derniereActivite: u.derniereActivite.toISOString(),
        })),
      crud,
      actions: actionsTriees,
      modules: classer(modules, TOP_MODULES).map(([module, count]) => ({
        module,
        count,
      })),
      echecs: classer(echecs, TOP_ECHECS).map(([action, count]) => ({
        action,
        count,
      })),
    };
  }

  // ── Utilitaires ──────────────────────────────────────────────────────────
  /** Jour `YYYY-MM-DD`. Le fuseau des établissements est UTC+0 (Abidjan/Bamako). */
  static jourDe(d: Date): string {
    return d.toISOString().slice(0, 10);
  }

  private static rollupVide(jour: string): RollupJour {
    return {
      jour,
      evenements: 0,
      echecs: 0,
      connexions: 0,
      connexionsEchouees: 0,
      parHeure: new Array<number>(24).fill(0),
      actions: [],
      modules: [],
      echecsParAction: [],
      utilisateurs: [],
    };
  }

  private static cle(valeur: unknown): string {
    if (typeof valeur === 'string') return valeur;
    if (typeof valeur === 'number' || typeof valeur === 'boolean')
      return String(valeur);
    return '';
  }
}
