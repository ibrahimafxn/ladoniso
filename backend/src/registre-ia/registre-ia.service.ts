import { Injectable } from '@nestjs/common';

/**
 * Registre IA & transparence algorithmique (US-SEC-05).
 *
 * Documente chaque traitement algorithmique de Doniso de façon lisible et
 * vérifiable, conformément à la gouvernance de l'IA portée par l'ARTCI
 * (feuille de route RAPDP 2026-2030). Le registre est **déclaratif et
 * versionné** : il décrit les algorithmes du produit eux-mêmes (moteurs
 * déterministes), donc aucune donnée personnelle n'y figure.
 *
 * Principe transverse : aucune décision entièrement automatisée n'est prise
 * sur une personne — chaque sortie IA est une aide à la décision validée par
 * un humain, avec opt-out documenté.
 */

export interface FicheTraitementIa {
  /** Identifiant stable du traitement. */
  id: string;
  nom: string;
  /** Finalité explicite (pourquoi ce traitement existe). */
  finalite: string;
  /** Base légale du traitement (loi n°2013-450 / mission). */
  baseLegale: string;
  /** Catégories de données mobilisées (jamais nominatives ici). */
  donneesUtilisees: string[];
  /** Description de la logique générale, en langage clair. */
  logique: string;
  /** Comment la sortie est rendue explicable à l'utilisateur. */
  explicabilite: string;
  /** Un humain valide-t-il avant tout effet ? (doit rester true). */
  humainDansLaBoucle: boolean;
  /** Décision entièrement automatisée sur une personne ? (doit rester false). */
  decisionAutomatisee: boolean;
  optOut: {
    disponible: boolean;
    modalite: string;
  };
  /** Localisation du modèle (souveraineté). */
  hebergement: string;
  version: string;
  derniereRevue: string; // ISO date
}

@Injectable()
export class RegistreIaService {
  /**
   * Fiches de transparence des traitements IA actifs. Source unique de vérité ;
   * toute évolution d'un modèle doit incrémenter `version` et `derniereRevue`.
   */
  static readonly FICHES: ReadonlyArray<FicheTraitementIa> = [
    {
      id: 'AIDE_MAISON_RECOMMANDATION',
      nom: 'Aide à la maison — recommandation de compétences',
      finalite:
        "Proposer aux parents des micro-activités ciblées sur les lacunes pédagogiques de l'enfant, à partir des résultats et des acquis par compétence.",
      baseLegale:
        'Mission éducative de suivi de la scolarité — intérêt de l’élève (loi n°2013-450).',
      donneesUtilisees: [
        'Notes par matière (agrégées)',
        'Acquis par compétence (niveau de maîtrise)',
        'Signaux transverses (taux d’absence, retards) — agrégés',
      ],
      logique:
        'Moteur déterministe (aucun apprentissage statistique) : croise notes et lacunes pour prioriser des cibles pédagogiques, puis associe des activités maison prédéfinies. Fonctionne hors-ligne.',
      explicabilite:
        'Chaque recommandation affiche le motif et les signaux qui l’ont déclenchée ; aucune boîte noire.',
      humainDansLaBoucle: true,
      decisionAutomatisee: false,
      optOut: {
        disponible: true,
        modalite:
          'Le parent peut désactiver les recommandations depuis son espace (notice de transparence).',
      },
      hebergement: 'Hébergement souverain CEDEAO — aucun appel externe requis.',
      version: '1.0',
      derniereRevue: '2026-06-25',
    },
    {
      id: 'EWS_DECROCHAGE',
      nom: 'Alerte précoce du décrochage (EWS)',
      finalite:
        'Repérer les élèves à risque de décrochage pour déclencher un accompagnement, du préscolaire au lycée.',
      baseLegale:
        'Mission de lutte contre le décrochage scolaire (MENA) — intérêt de l’élève.',
      donneesUtilisees: [
        'Présences / absences (agrégées)',
        'Moyennes et tendance des résultats (agrégées)',
        'Frais impayés (signal socio-économique, agrégé)',
        'Marqueurs de vulnérabilité déclarés',
      ],
      logique:
        'Score de risque 0–100 par pondération déterministe de signaux ; chaque point est rattaché à un facteur contributif explicite. Aucun apprentissage statistique.',
      explicabilite:
        'Chaque alerte liste ses facteurs contributifs et leur poids ; le score n’est jamais opaque.',
      humainDansLaBoucle: true,
      decisionAutomatisee: false,
      optOut: {
        disponible: false,
        modalite:
          'Traitement interne d’aide à la décision de la direction ; pas de profilage exposé au public. Aucune mesure individuelle automatique.',
      },
      hebergement:
        'Hébergement souverain CEDEAO — calcul local, aucun appel externe.',
      version: '1.0',
      derniereRevue: '2026-06-25',
    },
  ];

  /** Registre complet (vue DPO / administrateur). */
  getRegistre() {
    return {
      meta: {
        format: 'DONISO-REGISTRE-IA-v1',
        generatedAt: new Date().toISOString(),
        nbTraitements: RegistreIaService.FICHES.length,
        principe:
          'Aucune décision entièrement automatisée sur une personne ; humain dans la boucle et explicabilité systématiques.',
        cadre: 'Gouvernance IA — ARTCI / RAPDP 2026-2030, loi n°2013-450.',
      },
      traitements: RegistreIaService.FICHES,
    };
  }

  /** Notice de transparence d'un traitement (vue utilisateur). */
  getFiche(id: string): FicheTraitementIa | null {
    return RegistreIaService.FICHES.find((f) => f.id === id) ?? null;
  }
}
