/**
 * Moteur d'alerte précoce du décrochage (EWS) — US-IA-11.
 *
 * Transforme des signaux agrégés par élève (absentéisme, résultats, impayés,
 * vulnérabilités) en un score de risque 0–100 **explicable** : chaque point
 * du score est rattaché à un facteur contributif lisible. Aucune décision
 * automatisée — l'EWS produit une aide à la décision validée par un humain.
 *
 * Logique pure et déterministe (aucune I/O), testable isolément et exécutable
 * en contexte faible connectivité — à l'image de `competency-recommender`.
 */

export type NiveauRisque = 'indetermine' | 'aucun' | 'surveille' | 'eleve';
export type CycleEleve = 'maternelle' | 'primaire' | 'college' | 'lycee' | null;
export type QualiteDonnees = 'complete' | 'partielle' | 'insuffisante';
export type RisqueDeclare = 'aucun' | 'surveille' | 'eleve';

/** Signaux agrégés d'un élève sur l'année scolaire + fenêtre récente. */
export interface SignauxEleve {
  eleveId: string;
  nom: string;
  cycle: CycleEleve;
  /** Sessions de présence saisies sur l'année (matin/après-midi). */
  sessionsTotal: number;
  /** Absences non justifiées sur l'année. */
  sessionsAbsent: number;
  /** Sessions saisies sur la fenêtre récente (≈ 30 j). */
  sessionsTotalRecent: number;
  /** Absences non justifiées sur la fenêtre récente. */
  sessionsAbsentRecent: number;
  /** Fréquentations cantine enregistrées sur l'année. */
  sessionsCantine: number;
  /** Fréquentations cantine sur la fenêtre récente. */
  sessionsCantineRecent: number;
  /** Nombre de notes valides utilisées pour la moyenne annuelle. */
  nbNotes: number;
  /** Nombre de notes valides dans la fenêtre récente. */
  nbNotesRecent: number;
  /** Moyenne générale /20 sur l'année (null si trop peu de notes). */
  moyenneGenerale: number | null;
  /** Moyenne /20 avant la fenêtre récente, utilisée comme référence. */
  moyenneReference: number | null;
  /** Moyenne /20 sur la fenêtre récente (null si moins de 2 notes). */
  moyenneRecente: number | null;
  /** Nombre de frais impayés ou partiels sur l'année. */
  nbFraisImpayes: number;
  /** Libellés de vulnérabilité (orphelin, déplacé, handicap…). */
  vulnerabilites: string[];
  /** Signalement validé par un humain dans le dossier de l'élève. */
  risqueDeclare: RisqueDeclare;
}

/** Facteur contributif explicite : sa part dans le score de risque. */
export interface FacteurRisque {
  code: string;
  libelle: string;
  contribution: number;
  detail: string;
}

export interface EvaluationRisque {
  eleveId: string;
  nom: string;
  cycle: CycleEleve;
  score: number;
  niveauRisque: NiveauRisque;
  qualiteDonnees: QualiteDonnees;
  signauxDisponibles: string[];
  donneesManquantes: string[];
  facteurs: FacteurRisque[];
}

/** Poids maximum de chaque famille de signaux. Le score final reste borné à 100. */
export const POIDS = {
  absence: 40,
  absenceHausse: 8,
  notesFaibles: 35,
  chuteNotes: 10,
  chuteCantine: 10,
  impayes: 15,
  vulnerabilite: 10,
  signalementHumainSurveille: 35,
  signalementHumainEleve: 60,
} as const;

export const SEUIL_RISQUE_ELEVE = 60;
export const SEUIL_RISQUE_SURVEILLE = 35;
export const MIN_SESSIONS_EXPLOITABLES = 10;
export const MIN_NOTES_EXPLOITABLES = 3;
export const MIN_SESSIONS_TENDANCE = 10;

const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));

/**
 * Calcule le score de risque d'un élève et la liste des facteurs contributifs.
 * Déterministe : mêmes signaux ⇒ même score.
 */
export function scorerEleve(s: SignauxEleve): EvaluationRisque {
  const facteurs: FacteurRisque[] = [];
  const signauxDisponibles: string[] = [];
  const donneesManquantes: string[] = [];

  const presenceExploitable = s.sessionsTotal >= MIN_SESSIONS_EXPLOITABLES;
  const notesExploitables =
    s.nbNotes >= MIN_NOTES_EXPLOITABLES && s.moyenneGenerale !== null;
  const signalementHumain = s.risqueDeclare !== 'aucun';
  const notesAttendues = s.cycle !== 'maternelle';

  if (presenceExploitable) signauxDisponibles.push('presences');
  else donneesManquantes.push('présences suffisantes');
  if (notesExploitables) signauxDisponibles.push('evaluations');
  else if (notesAttendues) donneesManquantes.push('évaluations suffisantes');
  if (s.nbFraisImpayes > 0) signauxDisponibles.push('impayes');
  if (s.vulnerabilites.length > 0) signauxDisponibles.push('vulnerabilites');
  if (signalementHumain) signauxDisponibles.push('signalement_humain');

  const qualiteDonnees: QualiteDonnees =
    presenceExploitable && (!notesAttendues || notesExploitables)
      ? 'complete'
      : presenceExploitable || notesExploitables || signalementHumain
        ? 'partielle'
        : 'insuffisante';

  // ── Absentéisme (signal le plus prédictif) ──
  if (presenceExploitable) {
    const taux = s.sessionsAbsent / s.sessionsTotal;
    // 40 % d'absences ⇒ contribution maximale.
    const contribution = Math.round(clamp(taux / 0.4, 0, 1) * POIDS.absence);
    if (contribution > 0) {
      facteurs.push({
        code: 'ABSENTEISME',
        libelle: 'Absentéisme',
        contribution,
        detail: `${Math.round(taux * 100)} % d'absences non justifiées (${s.sessionsAbsent}/${s.sessionsTotal} sessions)`,
      });
    }

    // Aggravation récente : la tendance compte autant que le niveau.
    const sessionsAvantRecent = s.sessionsTotal - s.sessionsTotalRecent;
    const absencesAvantRecent = s.sessionsAbsent - s.sessionsAbsentRecent;
    if (
      s.sessionsTotalRecent >= MIN_SESSIONS_TENDANCE &&
      sessionsAvantRecent >= MIN_SESSIONS_TENDANCE
    ) {
      const tauxRecent = s.sessionsAbsentRecent / s.sessionsTotalRecent;
      const tauxReference = absencesAvantRecent / sessionsAvantRecent;
      if (tauxRecent - tauxReference >= 0.15) {
        facteurs.push({
          code: 'ABSENTEISME_HAUSSE',
          libelle: 'Absentéisme en hausse',
          contribution: POIDS.absenceHausse,
          detail: `Absences récentes en forte hausse (${Math.round(tauxRecent * 100)} % sur la période récente)`,
        });
      }
    }
  }

  // ── Résultats scolaires ──
  if (notesExploitables && s.moyenneGenerale !== null) {
    // En dessous de 12/20, la contribution croît jusqu'à 35 à 0/20.
    const contribution = Math.round(
      clamp((12 - s.moyenneGenerale) / 12, 0, 1) * POIDS.notesFaibles,
    );
    if (contribution > 0) {
      facteurs.push({
        code: 'NOTES_FAIBLES',
        libelle: 'Résultats faibles',
        contribution,
        detail: `Moyenne générale ${s.moyenneGenerale.toFixed(1)}/20`,
      });
    }
    if (
      s.moyenneReference !== null &&
      s.moyenneRecente !== null &&
      s.moyenneReference - s.moyenneRecente >= 2
    ) {
      facteurs.push({
        code: 'CHUTE_NOTES',
        libelle: 'Chute des résultats',
        contribution: POIDS.chuteNotes,
        detail: `Moyenne récente ${s.moyenneRecente.toFixed(1)}/20, en baisse de ${(s.moyenneReference - s.moyenneRecente).toFixed(1)} points par rapport à la période antérieure`,
      });
    }
  }

  // ── Décrochage de fréquentation de la cantine ──
  const sessionsAvantRecent = s.sessionsTotal - s.sessionsTotalRecent;
  const cantineAvantRecent = s.sessionsCantine - s.sessionsCantineRecent;
  if (
    s.sessionsTotalRecent >= MIN_SESSIONS_TENDANCE &&
    sessionsAvantRecent >= MIN_SESSIONS_TENDANCE
  ) {
    const tauxCantineReference = cantineAvantRecent / sessionsAvantRecent;
    const tauxCantineRecent = s.sessionsCantineRecent / s.sessionsTotalRecent;
    if (
      tauxCantineReference >= 0.1 &&
      tauxCantineReference - tauxCantineRecent >= 0.1
    ) {
      facteurs.push({
        code: 'CANTINE_BAISSE',
        libelle: 'Fréquentation cantine en baisse',
        contribution: POIDS.chuteCantine,
        detail: `Fréquentation récente ${Math.round(tauxCantineRecent * 100)} %, contre ${Math.round(tauxCantineReference * 100)} % auparavant`,
      });
    }
  }

  // ── Signal socio-économique : impayés persistants ──
  if (s.nbFraisImpayes > 0) {
    const contribution = Math.min(POIDS.impayes, s.nbFraisImpayes * 5);
    facteurs.push({
      code: 'IMPAYES',
      libelle: 'Frais impayés',
      contribution,
      detail: `${s.nbFraisImpayes} frais impayé(s) ou partiel(s)`,
    });
  }

  // ── Vulnérabilités déclarées ──
  if (s.vulnerabilites.length > 0) {
    const contribution = Math.min(
      POIDS.vulnerabilite,
      s.vulnerabilites.length * 5,
    );
    facteurs.push({
      code: 'VULNERABILITE',
      libelle: 'Vulnérabilité',
      contribution,
      detail: s.vulnerabilites.join(', '),
    });
  }

  // ── Signalement humain : prioritaire, explicite et auditable ──
  if (s.risqueDeclare !== 'aucun') {
    const contribution =
      s.risqueDeclare === 'eleve'
        ? POIDS.signalementHumainEleve
        : POIDS.signalementHumainSurveille;
    facteurs.push({
      code: 'SIGNALEMENT_HUMAIN',
      libelle: 'Signalement validé par l’équipe éducative',
      contribution,
      detail:
        s.risqueDeclare === 'eleve'
          ? 'Niveau élevé déclaré dans le dossier élève'
          : 'Élève déclaré à surveiller dans son dossier',
    });
  }

  const score = Math.min(
    100,
    facteurs.reduce((sum, f) => sum + f.contribution, 0),
  );

  const niveauRisque: NiveauRisque =
    qualiteDonnees === 'insuffisante'
      ? 'indetermine'
      : score >= SEUIL_RISQUE_ELEVE
        ? 'eleve'
        : score >= SEUIL_RISQUE_SURVEILLE
          ? 'surveille'
          : 'aucun';

  return {
    eleveId: s.eleveId,
    nom: s.nom,
    cycle: s.cycle,
    score,
    niveauRisque,
    qualiteDonnees,
    signauxDisponibles,
    donneesManquantes,
    // Facteurs triés par contribution décroissante (les plus parlants d'abord).
    facteurs: facteurs.sort((a, b) => b.contribution - a.contribution),
  };
}
