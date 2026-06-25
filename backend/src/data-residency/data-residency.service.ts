import { Injectable } from '@nestjs/common';

/**
 * Résidence & souveraineté des données (US-SEC-06).
 *
 * Inventaire déclaratif des composants stockant ou traitant des données
 * personnelles et de leurs sous-traitants ultérieurs, avec leur localisation.
 * Matérialise la preuve d'un hébergement souverain CEDEAO sans transfert
 * hors-zone, exigence centrale de l'ARTCI (souveraineté des données d'enfants).
 *
 * Source de vérité à tenir à jour à chaque évolution d'infrastructure.
 */

/** Zone de localisation : CI et CEDEAO sont conformes ; HORS_ZONE ne l'est pas. */
export type ZoneDonnees = 'CI' | 'CEDEAO' | 'HORS_ZONE';

export type CategorieComposant = 'stockage' | 'sous_traitant';

export interface ComposantResidence {
  id: string;
  nom: string;
  categorie: CategorieComposant;
  /** Nature des données hébergées/traitées. */
  donnees: string;
  hebergeur: string;
  pays: string;
  zone: ZoneDonnees;
  chiffrement: string;
}

/** Un composant est conforme s'il reste dans l'espace CEDEAO (CI inclus). */
export function estConforme(zone: ZoneDonnees): boolean {
  return zone === 'CI' || zone === 'CEDEAO';
}

@Injectable()
export class DataResidencyService {
  /**
   * Inventaire des composants. Toute modification d'hébergement ou ajout de
   * sous-traitant ultérieur doit être reflété ici (registre de conformité).
   */
  static readonly COMPOSANTS: ReadonlyArray<ComposantResidence> = [
    {
      id: 'DB_PRINCIPALE',
      nom: 'Base de données principale (MongoDB)',
      categorie: 'stockage',
      donnees:
        'Élèves, parents, personnels, scolarité (hors données médicales en clair)',
      hebergeur: 'Datacenter souverain',
      pays: "Côte d'Ivoire",
      zone: 'CI',
      chiffrement: 'Chiffrement au repos + champs sensibles AES-256',
    },
    {
      id: 'STOCKAGE_OBJET',
      nom: 'Stockage objet (MinIO)',
      categorie: 'stockage',
      donnees: 'Photos, pièces justificatives, bulletins PDF',
      hebergeur: 'Datacenter souverain',
      pays: "Côte d'Ivoire",
      zone: 'CI',
      chiffrement: 'URLs signées éphémères + chiffrement au repos',
    },
    {
      id: 'CACHE_REDIS',
      nom: 'Cache / sessions (Redis)',
      categorie: 'stockage',
      donnees: 'Sessions, throttling, blocklist de jetons',
      hebergeur: 'Datacenter souverain',
      pays: "Côte d'Ivoire",
      zone: 'CI',
      chiffrement: 'Données éphémères, pas de donnée nominative persistée',
    },
    {
      id: 'PASSERELLE_SMS',
      nom: 'Passerelle SMS',
      categorie: 'sous_traitant',
      donnees: 'Numéro de téléphone + contenu de notification',
      hebergeur: 'Opérateur télécom national',
      pays: "Côte d'Ivoire",
      zone: 'CI',
      chiffrement: 'Transport chiffré (TLS)',
    },
    {
      id: 'MOBILE_MONEY',
      nom: 'Encaissement Mobile Money',
      categorie: 'sous_traitant',
      donnees: 'Référence de transaction, numéro payeur',
      hebergeur: 'Opérateurs Mobile Money nationaux',
      pays: "Côte d'Ivoire",
      zone: 'CI',
      chiffrement:
        'API sécurisée (TLS), pas de stockage des secrets de paiement',
    },
  ];

  /** Tableau de bord de résidence : composants + synthèse de conformité. */
  getTableauBord() {
    const composants = DataResidencyService.COMPOSANTS.map((c) => ({
      ...c,
      conforme: estConforme(c.zone),
    }));
    const nbHorsZone = composants.filter((c) => !c.conforme).length;
    return {
      meta: {
        format: 'DONISO-DATA-RESIDENCY-v1',
        generatedAt: new Date().toISOString(),
        cadre:
          'Souveraineté des données — ARTCI / loi n°2013-450, hébergement CEDEAO sans transfert hors-zone.',
      },
      synthese: {
        nbComposants: composants.length,
        nbConformes: composants.length - nbHorsZone,
        nbHorsZone,
        conforme: nbHorsZone === 0,
      },
      composants,
    };
  }

  /** Attestation de résidence exportable (datée), à transmettre à l'ARTCI/MENA. */
  getAttestation() {
    const tb = this.getTableauBord();
    return {
      titre: 'Attestation de résidence des données — Doniso (ADAMA SYSTEMS)',
      dateEmission: new Date().toISOString(),
      declaration: tb.synthese.conforme
        ? "L'ensemble des données personnelles est hébergé dans l'espace CEDEAO, sans transfert hors-zone."
        : 'Des composants hors zone CEDEAO ont été détectés — mise en conformité requise.',
      conforme: tb.synthese.conforme,
      composants: tb.composants,
      mention:
        'Document généré automatiquement depuis le registre de résidence ; engage l’éditeur sous réserve de mise à jour de l’infrastructure.',
    };
  }
}
