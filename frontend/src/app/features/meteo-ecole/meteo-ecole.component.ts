import { Component, Input, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { VueEnsemble } from '../../core/services/dashboard-api.service';

export type Temps = 'soleil' | 'beau' | 'nuageux' | 'pluie' | 'orage';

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
  private _data = signal<VueEnsemble | null>(null);
  private _alerteCount = signal(0);

  @Input() set data(v: VueEnsemble | null) {
    this._data.set(v);
  }
  @Input() set alerteCount(v: number) {
    this._alerteCount.set(v);
  }

  meteo = computed<MeteoResult | null>(() => {
    const d = this._data();
    if (!d) return null;

    // ── Scores par pilier (0..1) ───────────────────────────────────────────
    const scorePres = d.presencesAujourdhui.tauxPresence / 100;

    const msgs = d.compteurs.messagesNonLus;
    const scoreMsgs = 1 - Math.min(msgs / 20, 1);

    const sansAutorisation = d.alertesSecurite.sansSortieAutorisee;
    const scoreSecurite = 1 - Math.min(sansAutorisation / 5, 1);

    // On ne compte que les jours d'école : un jour sans aucune saisie
    // (week-end, jour férié) a un taux de 0 % qui ne doit pas fausser la
    // tendance à la baisse.
    const jours7 = (d.presences7jours ?? []).filter((j) => j.total > 0);
    const avg7j =
      jours7.length > 0
        ? jours7.reduce((s, j) => s + j.tauxPresence, 0) / jours7.length
        : d.presencesAujourdhui.tauxPresence;
    const scoreTendance = avg7j / 100;

    // ── Score global pondéré ───────────────────────────────────────────────
    const score = Math.round(
      scorePres * 40 + scoreMsgs * 25 + scoreSecurite * 20 + scoreTendance * 15,
    );

    // ── Indicateurs détaillés ──────────────────────────────────────────────
    const indicateurs: Indicateur[] = [
      {
        label: 'Présences',
        ok: scorePres >= 0.75,
        detail: `${d.presencesAujourdhui.tauxPresence} % aujourd'hui (${d.presencesAujourdhui.present} présents · ${d.presencesAujourdhui.absent} absents)`,
      },
      {
        label: 'Messagerie',
        ok: msgs === 0,
        detail:
          msgs === 0
            ? 'Boîte à jour'
            : `${msgs} message${msgs > 1 ? 's' : ''} non lu${msgs > 1 ? 's' : ''}`,
      },
      {
        label: 'Sécurité sorties',
        ok: sansAutorisation === 0,
        detail:
          sansAutorisation === 0
            ? 'Tous les élèves ont une personne autorisée'
            : `${sansAutorisation} élève${sansAutorisation > 1 ? 's' : ''} sans autorisation de sortie`,
      },
      {
        label: 'Tendance 7 j.',
        ok: scoreTendance >= 0.75,
        detail: `Moyenne présences : ${round1(avg7j)} %`,
      },
    ];

    if (this._alerteCount() > 0) {
      const n = this._alerteCount();
      indicateurs.push({
        label: 'Absences répétées',
        ok: false,
        detail: `${n} élève${n > 1 ? 's' : ''} avec absences répétées ce mois`,
      });
    }

    // ── Météo ──────────────────────────────────────────────────────────────
    let temps: Temps;
    let emoji: string;
    let titre: string;
    let soustitre: string;
    let couleur: string;
    let couleurBg: string;

    if (score >= 80) {
      temps = 'soleil';
      emoji = '☀️';
      titre = 'Ensoleillé';
      soustitre = "L'école se porte très bien aujourd'hui.";
      couleur = '#059669';
      couleurBg = '#ecfdf5';
    } else if (score >= 60) {
      temps = 'beau';
      emoji = '🌤️';
      titre = 'Beau temps';
      soustitre = 'Bonne journée — quelques points à surveiller.';
      couleur = '#0891b2';
      couleurBg = '#ecfeff';
    } else if (score >= 40) {
      temps = 'nuageux';
      emoji = '⛅';
      titre = 'Nuageux';
      soustitre = 'Vigilance requise sur plusieurs indicateurs.';
      couleur = '#d97706';
      couleurBg = '#fffbeb';
    } else if (score >= 20) {
      temps = 'pluie';
      emoji = '🌧️';
      titre = 'Pluvieux';
      soustitre = 'Plusieurs signaux négatifs — action conseillée.';
      couleur = '#ea580c';
      couleurBg = '#fff7ed';
    } else {
      temps = 'orage';
      emoji = '⛈️';
      titre = 'Orageux';
      soustitre = 'Situation critique — intervention urgente requise.';
      couleur = '#dc2626';
      couleurBg = '#fef2f2';
    }

    return { temps, emoji, titre, soustitre, score, indicateurs, couleur, couleurBg };
  });

  // Circumference d'un cercle r=40 pour la jauge SVG
  readonly circ = 2 * Math.PI * 40;

  dashOffset = computed(() => {
    const score = this.meteo()?.score ?? 0;
    return this.circ * (1 - score / 100);
  });
}
