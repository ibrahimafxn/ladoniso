import { Component, Input, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FermetureJour, VueEnsemble } from '../../core/services/dashboard-api.service';
import { TranslationService } from '../../core/services/translation.service';

const LOCALES: Record<string, string> = { fr: 'fr-FR', en: 'en-US', ar: 'ar' };

export type Temps = 'soleil' | 'beau' | 'nuageux' | 'pluie' | 'orage' | 'ferme';

interface Indicateur {
  label: string;
  ok: boolean;
  detail: string;
  routerPath?: string;
}

interface MeteoResult {
  temps: Temps;
  emoji: string;
  titre: string;
  soustitre: string;
  score: number; // 0–100
  indicateurs: Indicateur[];
  couleur: string;
  couleurBg: string;
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

@Component({
  selector: 'app-meteo-ecole',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './meteo-ecole.component.html',
  styleUrls: ['./meteo-ecole.component.scss'],
})
export class MeteoEcoleComponent {
  private readonly ts = inject(TranslationService);
  private _data = signal<VueEnsemble | null>(null);

  /** Raccourci : `meteo()` est un computed, `t()` lit le signal des traductions. */
  private t(key: string): string {
    return this.ts.t(`meteoEcole.${key}`);
  }
  private _alerteCount = signal(0);

  /**
   * Plage de dates d'une fermeture, condensée selon sa portée (un seul jour,
   * un mois, ou à cheval sur plusieurs mois/années) avec le bon ordre
   * jour/mois pour chaque langue. `formatRange` gère nativement ces règles —
   * une reconstruction manuelle (ex. « Du {jour} au {complet} ») calque
   * l'ordre français et produit un anglais incorrect du type
   * « From 24 to July 31, 2026 » au lieu de « July 24 – 31, 2026 ».
   *
   * `formatRange` est absent des navigateurs plus anciens (Safari < 14.1,
   * WebView Android datés) — plausible sur le parc mobile bas de gamme visé
   * par l'appli. On y retombe sur deux dates complètes séparées par un tiret
   * (moins condensé, mais qui ne casse jamais le widget météo).
   */
  private formatPlageFermeture(f: FermetureJour): string {
    const locale = LOCALES[this.ts.lang()] ?? 'fr-FR';
    const debut = new Date(f.dateDebut);
    const fin = new Date(f.dateFin);
    const fmt = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    if (typeof fmt.formatRange === 'function') {
      return fmt.formatRange(debut, fin);
    }
    return debut.getTime() === fin.getTime()
      ? fmt.format(debut)
      : `${fmt.format(debut)} – ${fmt.format(fin)}`;
  }

  @Input() set data(v: VueEnsemble | null) {
    this._data.set(v);
  }
  @Input() set alerteCount(v: number) {
    this._alerteCount.set(v);
  }

  meteo = computed<MeteoResult | null>(() => {
    const d = this._data();
    if (!d) return null;

    // Un jour de fermeture (congé, vacances, jour férié) déclaré au calendrier
    // scolaire (ADR-013, `jourFerme`) n'a pas de présences à relever : sans ce
    // garde-fou, le taux de présence retombe à 0 % — aussi bien pour
    // aujourd'hui (`scorePres` plus bas) que pour la tendance 7 j. (`jours7`
    // ci-dessous) — et fait basculer la météo en pluie/orage alors que
    // l'école est simplement fermée.
    const ecoleFermeeAujourdhui = d.presencesAujourdhui.jourFerme;

    // On ne compte que les jours d'école pour la tendance. Le filtre
    // `total > 0` complète `!j.jourFerme` : un jour ouvré dont l'appel n'a
    // simplement pas encore été saisi (ex. weekend hors calendrier scolaire
    // configuré, tout début de matinée) ne doit pas non plus compter comme
    // 0 % de présence.
    const jours7 = (d.presences7jours ?? []).filter(
      (j) => !j.jourFerme && j.total > 0,
    );
    // Neutralise le score de tendance quand une fermeture prolongée (vacances
    // > 7 j.) laisse `jours7` vide ET `presencesAujourdhui.tauxPresence` à
    // 0 % (jour fermé lui aussi) : retomber sur ce 0 % reproduirait
    // exactement l'artefact que `ecoleFermeeAujourdhui` cherche à éviter.
    const TAUX_NEUTRE_FERMETURE_PROLONGEE = 100;
    const avg7j =
      jours7.length > 0
        ? jours7.reduce((s, j) => s + j.tauxPresence, 0) / jours7.length
        : ecoleFermeeAujourdhui
          ? TAUX_NEUTRE_FERMETURE_PROLONGEE
          : d.presencesAujourdhui.tauxPresence;
    const scoreTendance = avg7j / 100;

    // ── Scores par pilier (0..1) ───────────────────────────────────────────
    // École fermée aujourd'hui : le taux de présence du jour est sans objet,
    // on retombe sur la tendance 7 j. plutôt que sur un 0 % artificiel. Un
    // jour ouvré normal, `presences7jours` inclut aujourd'hui : son taux
    // pèse donc à la fois ici (poids 40) et dans `scoreTendance` (poids 15) —
    // volontaire, pour que le jour courant compte plus que la moyenne seule.
    const scorePres = ecoleFermeeAujourdhui
      ? scoreTendance
      : d.presencesAujourdhui.tauxPresence / 100;

    const msgs = d.compteurs.messagesNonLus;
    const scoreMsgs = 1 - Math.min(msgs / 20, 1);

    const sansAutorisation = d.alertesSecurite.sansSortieAutorisee;
    const scoreSecurite = 1 - Math.min(sansAutorisation / 5, 1);

    // ── Score global pondéré ───────────────────────────────────────────────
    const score = Math.round(
      scorePres * 40 + scoreMsgs * 25 + scoreSecurite * 20 + scoreTendance * 15,
    );

    // ── Indicateurs détaillés ──────────────────────────────────────────────
    const indicateurs: Indicateur[] = [
      {
        label: this.t('presences.label'),
        ok: ecoleFermeeAujourdhui || scorePres >= 0.75,
        detail: ecoleFermeeAujourdhui
          ? this.t('presences.ecoleFermee')
          : `${d.presencesAujourdhui.tauxPresence} % ${this.t('presences.aujourdhui')} (${d.presencesAujourdhui.present} ${this.t('presences.presents')} · ${d.presencesAujourdhui.absent} ${this.t('presences.absents')})`,
      },
      {
        label: this.t('messagerie.label'),
        ok: msgs === 0,
        detail:
          msgs === 0
            ? this.t('messagerie.aJour')
            : `${msgs} ${this.t(msgs > 1 ? 'messagerie.nonLusPluriel' : 'messagerie.nonLusSingulier')}`,
      },
      {
        label: this.t('securite.label'),
        ok: sansAutorisation === 0,
        detail:
          sansAutorisation === 0
            ? this.t('securite.tousAutorises')
            : `${sansAutorisation} ${this.t(sansAutorisation > 1 ? 'securite.sansAutorisationPluriel' : 'securite.sansAutorisationSingulier')}`,
      },
      {
        label: this.t('tendance.label'),
        ok: scoreTendance >= 0.75,
        detail: `${this.t('tendance.moyenne')} ${round1(avg7j)} %`,
      },
    ];

    if (this._alerteCount() > 0) {
      const n = this._alerteCount();
      indicateurs.push({
        label: this.t('absencesRepetees.label'),
        ok: false,
        detail: `${n} ${this.t(n > 1 ? 'absencesRepetees.detailPluriel' : 'absencesRepetees.detailSingulier')}`,
      });
    }

    // ── Météo ──────────────────────────────────────────────────────────────
    let temps: Temps;
    let emoji: string;
    let titre: string;
    let soustitre: string;
    let couleur: string;
    let couleurBg: string;

    if (ecoleFermeeAujourdhui) {
      // La météo garde son score (basé sur messagerie/sécurité/tendance),
      // mais l'icône et le titre priment sur l'échelle sun→storm : ce n'est
      // pas un jour d'école, pas la peine d'annoncer de la pluie.
      temps = 'ferme';
      emoji = '🌙';
      couleur = '#6366f1';
      couleurBg = '#eef2ff';
    } else if (score >= 80) {
      temps = 'soleil';
      emoji = '☀️';
      couleur = '#059669';
      couleurBg = '#ecfdf5';
    } else if (score >= 60) {
      temps = 'beau';
      emoji = '🌤️';
      couleur = '#0891b2';
      couleurBg = '#ecfeff';
    } else if (score >= 40) {
      temps = 'nuageux';
      emoji = '⛅';
      couleur = '#d97706';
      couleurBg = '#fffbeb';
    } else if (score >= 20) {
      temps = 'pluie';
      emoji = '🌧️';
      couleur = '#ea580c';
      couleurBg = '#fff7ed';
    } else {
      temps = 'orage';
      emoji = '⛈️';
      couleur = '#dc2626';
      couleurBg = '#fef2f2';
    }
    const fermeture = d.presencesAujourdhui.fermeture;
    if (temps === 'ferme' && fermeture) {
      // Le nom et les dates de la période priment sur le libellé générique
      // « École fermée » — c'est l'information que la direction vient
      // chercher (« c'est bien mes vacances de Pâques qui sont prises en
      // compte, et jusqu'à quand ? »).
      titre = fermeture.libelle;
      soustitre = this.formatPlageFermeture(fermeture);
    } else {
      titre = this.t(`temps.${temps}.titre`);
      soustitre = this.t(`temps.${temps}.soustitre`);
    }

    return { temps, emoji, titre, soustitre, score, indicateurs, couleur, couleurBg };
  });

  // Circumference d'un cercle r=40 pour la jauge SVG
  readonly circ = 2 * Math.PI * 40;

  dashOffset = computed(() => {
    const m = this.meteo();
    // École fermée : le score n'est pas affiché (cf. template), l'anneau
    // reste donc vide plutôt que de montrer un remplissage sans légende.
    if (!m || m.temps === 'ferme') return this.circ;
    return this.circ * (1 - m.score / 100);
  });
}
