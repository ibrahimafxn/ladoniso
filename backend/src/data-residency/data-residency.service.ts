import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Résidence & souveraineté des données (US-SEC-06).
 *
 * Inventaire des composants traitant des données personnelles, **dérivé de la
 * configuration d'infrastructure réelle** (endpoints) et complété par la
 * **zone déclarée par l'exploitant** via variables d'environnement.
 *
 * Honnêteté de conformité : une application ne peut pas *prouver* physiquement
 * la localisation d'un hébergeur. On expose donc deux faits distincts :
 *   1. l'endpoint réellement configuré (détecté, non déclaratif) ;
 *   2. la zone déclarée par l'exploitant (RESIDENCY_ZONE_*).
 * Toute zone non déclarée vaut `INCONNU` et est traitée comme **non conforme**
 * (pas de « 100 % conforme » par défaut).
 */

export type ZoneDonnees = 'CI' | 'CEDEAO' | 'HORS_ZONE' | 'INCONNU';
export type CategorieComposant = 'stockage' | 'sous_traitant';

export interface ComposantResidence {
  id: string;
  nom: string;
  categorie: CategorieComposant;
  donnees: string;
  /** Hôte réellement configuré (détecté depuis l'infra). */
  endpoint: string;
  /** Zone déclarée par l'exploitant. */
  zone: ZoneDonnees;
  /** La zone a-t-elle été explicitement déclarée ? */
  zoneDeclaree: boolean;
  chiffrement: string;
}

/** Un composant est conforme s'il est déclaré dans l'espace CEDEAO (CI inclus). */
export function estConforme(zone: ZoneDonnees): boolean {
  return zone === 'CI' || zone === 'CEDEAO';
}

/** Normalise une zone déclarée ; toute valeur inconnue → 'INCONNU'. */
export function parseZone(raw: string | undefined): ZoneDonnees {
  switch ((raw ?? '').trim().toUpperCase()) {
    case 'CI':
      return 'CI';
    case 'CEDEAO':
      return 'CEDEAO';
    case 'HORS_ZONE':
      return 'HORS_ZONE';
    default:
      return 'INCONNU';
  }
}

/** Extrait l'hôte d'une URI/endpoint (sans credentials ni port). */
export function extraireHote(valeur: string | undefined): string {
  const v = (valeur ?? '').trim();
  if (!v) return 'non configuré';
  try {
    // URI complète (mongodb://, redis://, https://…)
    if (v.includes('://')) return new URL(v).hostname;
  } catch {
    /* fallback ci-dessous */
  }
  // Endpoint simple "host" ou "host:port".
  return v.split('@').pop()?.split(':')[0] ?? v;
}

@Injectable()
export class DataResidencyService {
  constructor(private readonly config: ConfigService) {}

  /**
   * Construit l'inventaire à partir de la configuration réelle. L'hôte vient de
   * la connexion effective ; la zone vient d'une déclaration explicite de
   * l'exploitant (faute de quoi : INCONNU → non conforme).
   */
  private buildComposants(): ComposantResidence[] {
    const get = (k: string) => this.config.get<string>(k);
    const zone = (k: string) => {
      const raw = get(k);
      return {
        zone: parseZone(raw),
        zoneDeclaree: parseZone(raw) !== 'INCONNU',
      };
    };

    const composants: ComposantResidence[] = [
      {
        id: 'DB_PRINCIPALE',
        nom: 'Base de données principale (MongoDB)',
        categorie: 'stockage',
        donnees: 'Élèves, parents, personnels, scolarité',
        endpoint: extraireHote(get('MONGO_URI')),
        chiffrement: 'Champs sensibles AES-256',
        ...zone('RESIDENCY_ZONE_DB'),
      },
      {
        id: 'STOCKAGE_OBJET',
        nom: 'Stockage objet (MinIO)',
        categorie: 'stockage',
        donnees: 'Photos, pièces justificatives, bulletins PDF',
        endpoint: extraireHote(get('MINIO_ENDPOINT')),
        chiffrement: 'URLs signées éphémères',
        ...zone('RESIDENCY_ZONE_STORAGE'),
      },
      {
        id: 'CACHE_REDIS',
        nom: 'Cache / sessions (Redis)',
        categorie: 'stockage',
        donnees: 'Sessions, throttling, blocklist de jetons',
        endpoint: extraireHote(get('REDIS_URL')),
        chiffrement: 'Données éphémères, pas de nominatif persisté',
        ...zone('RESIDENCY_ZONE_CACHE'),
      },
    ];

    // Sous-traitant SMS : seulement s'il est activé.
    if ((get('SMS_ENABLED') ?? 'false').toLowerCase() === 'true') {
      composants.push({
        id: 'PASSERELLE_SMS',
        nom: 'Passerelle SMS',
        categorie: 'sous_traitant',
        donnees: 'Numéro de téléphone + contenu de notification',
        endpoint: extraireHote(get('SMS_PROVIDER_HOST')) || 'opérateur déclaré',
        chiffrement: 'Transport chiffré (TLS)',
        ...zone('RESIDENCY_ZONE_SMS'),
      });
    }

    return composants;
  }

  /** Tableau de bord de résidence : composants + synthèse de conformité. */
  getTableauBord() {
    const composants = this.buildComposants().map((c) => ({
      ...c,
      conforme: estConforme(c.zone),
    }));
    const nonConformes = composants.filter((c) => !c.conforme);
    const nonDeclares = composants.filter((c) => !c.zoneDeclaree);
    return {
      meta: {
        format: 'DONISO-DATA-RESIDENCY-v2',
        generatedAt: new Date().toISOString(),
        cadre:
          'Souveraineté des données — ARTCI / loi n°2013-450, hébergement CEDEAO sans transfert hors-zone.',
        note: "Endpoints détectés depuis l'infrastructure ; zones déclarées par l'exploitant (RESIDENCY_ZONE_*).",
      },
      synthese: {
        nbComposants: composants.length,
        nbConformes: composants.length - nonConformes.length,
        nbNonConformes: nonConformes.length,
        nbNonDeclares: nonDeclares.length,
        conforme: nonConformes.length === 0,
      },
      composants,
    };
  }

  /** Attestation de résidence exportable (datée), à transmettre à l'ARTCI/MENA. */
  getAttestation() {
    const tb = this.getTableauBord();
    return {
      titre: 'Attestation de résidence des données — DONISO (ADAMA SYSTEMS)',
      dateEmission: new Date().toISOString(),
      declaration: tb.synthese.conforme
        ? "L'ensemble des composants configurés est déclaré dans l'espace CEDEAO, sans transfert hors-zone."
        : `${tb.synthese.nbNonConformes} composant(s) non conforme(s) ou de zone non déclarée — mise en conformité requise.`,
      conforme: tb.synthese.conforme,
      composants: tb.composants,
      mention:
        "Endpoints détectés depuis la configuration réelle ; zones déclarées par l'exploitant. Document à co-signer par le DPO.",
    };
  }
}
