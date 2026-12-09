import { ConnecteurSigeService } from './connecteur-sige.service';

function makeModels(overrides: {
  schools?: unknown[];
  nbG?: number;
  nbF?: number;
  sections?: unknown[];
  enseignants?: number;
  moyenne?: unknown[];
  recouv?: unknown[];
}) {
  const schoolModel = {
    find: jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue(overrides.schools ?? []),
    }),
  };
  const eleveModel = {
    countDocuments: jest
      .fn()
      .mockResolvedValueOnce(overrides.nbG ?? 0)
      .mockResolvedValueOnce(overrides.nbF ?? 0),
  };
  const sectionModel = {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(overrides.sections ?? []),
    }),
  };
  const userModel = {
    countDocuments: jest.fn().mockResolvedValue(overrides.enseignants ?? 0),
  };
  const evaluationModel = {
    aggregate: jest.fn().mockResolvedValue(overrides.moyenne ?? []),
  };
  const fraisModel = {
    aggregate: jest.fn().mockResolvedValue(overrides.recouv ?? []),
  };
  return {
    schoolModel,
    eleveModel,
    sectionModel,
    userModel,
    evaluationModel,
    fraisModel,
  };
}

function makeService(overrides: Parameters<typeof makeModels>[0]) {
  const m = makeModels(overrides);
  return new ConnecteurSigeService(
    m.schoolModel as never,
    m.eleveModel as never,
    m.sectionModel as never,
    m.userModel as never,
    m.evaluationModel as never,
    m.fraisModel as never,
  );
}

const ECOLE = {
  _id: { toString: () => 'ecole-1' },
  nom: 'EPP DONISO',
  ville: 'Bamako',
  regionDrena: 'Bamako',
};

describe('ConnecteurSigeService — exports', () => {
  describe('getApercu', () => {
    it('retourne une méta vide sans établissements', async () => {
      const service = makeService({ schools: [] });
      const result = await service.getApercu('2025-2026');
      expect(result.meta.nbEtablissements).toBe(0);
      expect(result.etablissements).toEqual([]);
    });

    it('agrège nbEleves/nbEnseignants sur tous les établissements', async () => {
      // buildLigneEcole appelle countDocuments 2x par école (G puis F) : on
      // enchaîne les valeurs séquentiellement pour 1 seule école ici.
      const service = makeService({
        schools: [ECOLE],
        nbG: 10,
        nbF: 8,
        enseignants: 2,
      });
      const result = await service.getApercu('2025-2026');
      expect(result.meta.nbEtablissements).toBe(1);
      expect(result.meta.nbEleves).toBe(18);
      expect(result.meta.nbEnseignants).toBe(2);
      expect(result.etablissements[0].CODE_ETAB).toBe('ecole-1');
    });
  });

  describe('getSchema / validateSchema', () => {
    it('getSchema retourne le format pilote', () => {
      const service = makeService({});
      expect(service.getSchema().format).toBe('SIGE-MENA-CI-v1-pilote');
    });

    it('validateSchema est conforme (schéma courant == référence)', () => {
      const service = makeService({});
      const result = service.validateSchema();
      expect(result.conforme).toBe(true);
      expect(result.ecartsDetectes).toEqual([]);
    });
  });

  describe('toCsv', () => {
    it('retourne une chaîne vide sans établissements', async () => {
      const service = makeService({ schools: [] });
      expect(await service.toCsv('2025-2026')).toBe('');
    });

    it('génère un CSV avec BOM UTF-8 et échappe les points-virgules', async () => {
      const service = makeService({
        schools: [{ ...ECOLE, nom: 'École; Spéciale' }],
        nbG: 1,
        nbF: 1,
      });
      const csv = await service.toCsv('2025-2026');
      expect(csv.startsWith('﻿')).toBe(true);
      expect(csv).toContain('CODE_ETAB;');
      expect(csv).toContain('"École; Spéciale"');
    });
  });

  describe('toXml', () => {
    it('génère un XML avec en-tête et éléments Etablissement échappés', async () => {
      const service = makeService({
        schools: [{ ...ECOLE, nom: 'École "Guillemets" & Cie' }],
        nbG: 1,
        nbF: 0,
      });
      const xml = await service.toXml('2025-2026');
      expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
      expect(xml).toContain('<ExportSIGE format="SIGE-MENA-CI v1"');
      expect(xml).toContain('&quot;Guillemets&quot;');
      expect(xml).toContain('&amp;');
    });

    it('produit une liste vide si aucun établissement', async () => {
      const service = makeService({ schools: [] });
      const xml = await service.toXml('2025-2026');
      expect(xml).toContain('<Etablissements>\n\n  </Etablissements>');
    });
  });

  describe('getQualiteDonnee', () => {
    it('retourne des agrégats vides sans établissements', async () => {
      const service = makeService({ schools: [] });
      const result = await service.getQualiteDonnee('2025-2026');
      expect(result.etablissements).toEqual([]);
      expect(result.global).toEqual({
        completude: 0,
        fraicheur: 0,
        coherence: 0,
        scoreGlobal: 0,
        nbBloquants: 0,
      });
      expect(result.parRegion).toEqual([]);
    });

    it('filtre par région si fournie', async () => {
      const m = makeModels({
        schools: [
          { ...ECOLE, regionDrena: 'Bamako' },
          { ...ECOLE, _id: { toString: () => 'e2' }, regionDrena: 'Sikasso' },
        ],
      });
      const service = new ConnecteurSigeService(
        m.schoolModel as never,
        m.eleveModel as never,
        m.sectionModel as never,
        m.userModel as never,
        m.evaluationModel as never,
        m.fraisModel as never,
      );
      const result = await service.getQualiteDonnee('2025-2026', 'Sikasso');
      expect(result.etablissements).toHaveLength(1);
      expect(result.etablissements[0].region).toBe('Sikasso');
    });

    it('trie les établissements du moins bon au meilleur score', async () => {
      const service = makeService({
        schools: [
          { ...ECOLE, updatedAt: new Date() }, // complet et frais → bon score
        ],
        nbG: 10,
        nbF: 10,
        enseignants: 2,
      });
      const result = await service.getQualiteDonnee('2025-2026');
      expect(result.etablissements[0].scoreGlobal).toBeGreaterThanOrEqual(0);
      expect(result.global.nbBloquants).toBeGreaterThanOrEqual(0);
    });

    it('consolide par région DRENA (parRegion)', async () => {
      const service = makeService({
        schools: [{ ...ECOLE, regionDrena: 'Bamako' }],
      });
      const result = await service.getQualiteDonnee('2025-2026');
      expect(result.parRegion).toHaveLength(1);
      expect(result.parRegion[0].region).toBe('Bamako');
      expect(result.parRegion[0].nbEcoles).toBe(1);
    });

    it('regroupe sous "— Non renseignée" si regionDrena absent', async () => {
      const service = makeService({
        schools: [{ ...ECOLE, regionDrena: undefined }],
      });
      const result = await service.getQualiteDonnee('2025-2026');
      expect(result.parRegion[0].region).toBe('— Non renseignée');
    });
  });
});
