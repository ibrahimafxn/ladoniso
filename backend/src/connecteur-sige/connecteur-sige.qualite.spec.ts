import { ConnecteurSigeService } from './connecteur-sige.service';
import { Role } from '../common/enums/roles.enum';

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

describe('ConnecteurSigeService — intégrité des KPI SIGE', () => {
  const makeCount = (value: number) => ({
    countDocuments: jest.fn().mockResolvedValue(value),
  });
  const makeFind = (value: unknown[]) => ({
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(value),
    }),
  });
  const makeAggregate = (value: unknown[]) => ({
    aggregate: jest.fn().mockResolvedValue(value),
  });

  it('compte les enseignants SIGE avec ecoleId string, comme le schéma User', async () => {
    const schoolId = { toString: () => '64f000000000000000000001' };
    const eleveModel = {
      countDocuments: jest
        .fn()
        .mockResolvedValueOnce(52)
        .mockResolvedValueOnce(48),
    };
    const sectionModel = {
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([{ niveau: 'CM2' }]),
      }),
    };
    const userModel = makeCount(4);
    const evaluationModel = makeAggregate([{ moyenne: 12.5, nb: 8 }]);
    const fraisModel = makeAggregate([{ du: 100000, paye: 75000 }]);
    const service = new ConnecteurSigeService(
      {} as never,
      eleveModel as never,
      sectionModel as never,
      userModel as never,
      evaluationModel as never,
      fraisModel as never,
    );

    const ligne = await (
      service as unknown as {
        buildLigneEcole(
          ecole: Record<string, unknown>,
          anneeScol: string,
        ): Promise<Record<string, unknown>>;
      }
    ).buildLigneEcole({ _id: schoolId, nom: 'EPP Test' }, '2025-2026');

    expect(userModel.countDocuments).toHaveBeenCalledWith({
      ecoleId: '64f000000000000000000001',
      roles: Role.ENSEIGNANT,
    });
    expect(ligne.NB_ENSEIGNANTS).toBe(4);
    expect(ligne.RATIO_E_M).toBe(25);
  });

  it('expose anneeScolaire dans le delta depuis Section.anneeScol', async () => {
    const schoolId = { toString: () => '64f000000000000000000001' };
    const schoolModel = makeFind([{ _id: schoolId, nom: 'EPP Test' }]);
    const sectionModel = makeFind([
      {
        _id: { toString: () => 'section-1' },
        ecoleId: schoolId,
        nom: 'CM2 A',
        niveau: 'CM2',
        capacite: 50,
        anneeScol: '2025-2026',
      },
    ]);
    const eleveModel = makeAggregate([]);
    const service = new ConnecteurSigeService(
      schoolModel as never,
      eleveModel as never,
      sectionModel as never,
      {} as never,
      {} as never,
      {} as never,
    );

    const delta = await service.getDelta(new Date('2026-01-01T00:00:00Z'));

    expect(sectionModel.find).toHaveBeenCalledWith({
      ecoleId: { $in: [schoolId] },
    });
    expect(delta.classes[0]).toMatchObject({
      nom: 'CM2 A',
      anneeScolaire: '2025-2026',
    });
  });
});
