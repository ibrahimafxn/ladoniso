import { ConnecteurSigeService } from './connecteur-sige.service';

/**
 * scoreEtablissement() est une logique pure et déterministe : elle ne touche
 * pas la base. On l'appelle en statique avec des lignes établissement fictives
 * et une horloge injectée pour figer la fraîcheur (US-SIGE-08).
 */

const NOW = new Date('2026-06-25T00:00:00Z').getTime();

/** Établissement complet, cohérent et frais → score quasi parfait. */
function ligneParfaite(): Record<string, unknown> {
  return {
    CODE_ETAB: 'E1',
    NOM_ETAB: 'EPP Cocody',
    CODE_ETAB_MIN: '0123456',
    CODE_STATMEN: 'STAT-1',
    REGION_DRENA: 'Abidjan 1',
    DEPARTEMENT: 'Abidjan',
    TYPE_GESTION: 'PUBLIC',
    CODE_IEPP: 'IEPP-1',
    LATITUDE: 5.35,
    LONGITUDE: -3.99,
    NB_ELEVES_TOTAL: 100,
    NB_ELEVES_G: 52,
    NB_ELEVES_F: 48,
    TAUX_FILLES_PCT: 48,
    NB_ENSEIGNANTS: 4,
    RATIO_E_M: 25,
    MOYENNE_GENERALE: 12.5,
    TAUX_RECOUVREMENT_PCT: 80,
  };
}

describe('ConnecteurSigeService.scoreEtablissement', () => {
  it('donne complétude/cohérence à 100 et fraîcheur 100 si MAJ récente', () => {
    const r = ConnecteurSigeService.scoreEtablissement(
      ligneParfaite(),
      new Date('2026-06-20T00:00:00Z'), // 5 j → frais
      NOW,
    );
    expect(r.completude).toBe(100);
    expect(r.coherence).toBe(100);
    expect(r.fraicheur).toBe(100);
    expect(r.scoreGlobal).toBe(100);
    expect(r.bloquant).toBe(false);
    expect(r.champsManquants).toEqual([]);
    expect(r.anomalies).toEqual([]);
  });

  it('liste les champs manquants et baisse la complétude', () => {
    const ligne = ligneParfaite();
    delete ligne.CODE_STATMEN;
    ligne.CODE_IEPP = '';
    ligne.LATITUDE = null; // géoloc incomplète (lat seule manquante)
    const r = ConnecteurSigeService.scoreEtablissement(
      ligne,
      new Date(NOW),
      NOW,
    );
    expect(r.champsManquants).toEqual(
      expect.arrayContaining([
        'Code STATMEN',
        'Code IEPP',
        'Géolocalisation (latitude/longitude)',
      ]),
    );
    expect(r.completude).toBeLessThan(100);
  });

  it('marque bloquant quand la cohérence chute sous le seuil', () => {
    const ligne = ligneParfaite();
    ligne.NB_ELEVES_G = 10; // 10 + 48 ≠ 100  → -40
    ligne.RATIO_E_M = 200; // implausible      → -25
    const r = ConnecteurSigeService.scoreEtablissement(
      ligne,
      new Date(NOW),
      NOW,
    );
    expect(r.coherence).toBe(35);
    expect(r.bloquant).toBe(true);
    expect(r.anomalies.length).toBeGreaterThanOrEqual(2);
  });

  it('annule la fraîcheur si donnée trop ancienne ou MAJ inconnue', () => {
    const vieux = ConnecteurSigeService.scoreEtablissement(
      ligneParfaite(),
      new Date('2026-01-01T00:00:00Z'), // > 120 j
      NOW,
    );
    expect(vieux.fraicheur).toBe(0);

    const inconnu = ConnecteurSigeService.scoreEtablissement(
      ligneParfaite(),
      null,
      NOW,
    );
    expect(inconnu.fraicheur).toBe(0);
    expect(inconnu.joursDepuisMaj).toBeNull();
  });

  it('décroît linéairement la fraîcheur entre 30 et 120 jours', () => {
    // 75 j = milieu de l'intervalle [30;120] → ~50.
    const maj = new Date(NOW - 75 * 86_400_000);
    const r = ConnecteurSigeService.scoreEtablissement(
      ligneParfaite(),
      maj,
      NOW,
    );
    expect(r.joursDepuisMaj).toBe(75);
    expect(r.fraicheur).toBe(50);
  });
});
