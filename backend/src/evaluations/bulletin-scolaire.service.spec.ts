import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { BulletinScolaireService } from './bulletin-scolaire.service';
import { Trimestre } from './evaluation.schema';
import {
  NIVEAUX_PRIMAIRE,
  REFERENTIEL_PRIMAIRE_CI,
} from './referentiel-primaire-ci.const';

const ECOLE_ID = new Types.ObjectId().toHexString();
const ELEVE_ID = new Types.ObjectId().toHexString();
const SECTION_ID = new Types.ObjectId();
const USER = {
  userId: new Types.ObjectId().toHexString(),
  roles: ['DIRECTEUR'],
};

function query(result: unknown) {
  return {
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(result),
  };
}

function makeService(niveau: string, acquis: unknown[] = []) {
  const eleveModel = {
    findById: jest.fn().mockReturnValue(query({ sectionId: SECTION_ID })),
  };
  const sectionModel = {
    findOne: jest.fn().mockReturnValue(query({ niveau })),
  };
  const acquisModel = { find: jest.fn().mockReturnValue(query(acquis)) };
  const evaluationsService = {
    assertAccesEleve: jest.fn().mockResolvedValue(undefined),
    getBulletinTrimestre: jest.fn().mockResolvedValue({
      eleveId: ELEVE_ID,
      trimestre: Trimestre.T1,
      anneeScol: '2025-2026',
      parMatiere: [
        { matiere: 'Mathématiques', moyenne: 14, coefficient: 2, notes: 2 },
      ],
      moyenneGenerale: 14,
      rang: 1,
      effectifClasse: 20,
    }),
  };
  return {
    service: new BulletinScolaireService(
      eleveModel as never,
      sectionModel as never,
      acquisModel as never,
      evaluationsService as never,
    ),
    acquisModel,
    evaluationsService,
  };
}

describe('BulletinScolaireService', () => {
  it('construit un bulletin primaire d’acquis et reprend les anciens libellés', async () => {
    const { service, acquisModel, evaluationsService } = makeService('CP2', [
      {
        competence: "Maîtrise les nombres jusqu'à 50",
        domaine: 'Mathématiques',
        niveau: 'acquis',
        commentaire: 'Progression validée',
      },
    ]);

    const bulletin = await service.getBulletinTrimestre(
      ELEVE_ID,
      ECOLE_ID,
      '2025-2026',
      Trimestre.T1,
      true,
      USER,
    );

    expect(bulletin.format).toBe('competences');
    if (bulletin.format !== 'competences') throw new Error('format inattendu');
    expect(bulletin.niveau).toBe('CP2');
    expect(bulletin.periode).toBe('2025-2026-T1');
    expect(bulletin.parDomaine.flatMap((d) => d.items)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          competence: 'Lit, écrit, décompose et compare les nombres de 0 à 100',
          niveau: 'acquis',
          commentaire: 'Progression validée',
        }),
      ]),
    );
    expect(bulletin.synthese.acquis).toBe(1);
    expect(bulletin.synthese.total).toBe(REFERENTIEL_PRIMAIRE_CI.CP2.length);
    expect(evaluationsService.getBulletinTrimestre).not.toHaveBeenCalled();
    expect(acquisModel.find).toHaveBeenCalledWith(
      expect.objectContaining({ periode: '2025-2026-T1' }),
    );
  });

  it('conserve le bulletin par matières pour le secondaire', async () => {
    const { service, evaluationsService, acquisModel } = makeService('3e');

    const bulletin = await service.getBulletinTrimestre(
      ELEVE_ID,
      ECOLE_ID,
      '2025-2026',
      Trimestre.T2,
      true,
      USER,
    );

    expect(bulletin).toEqual(
      expect.objectContaining({
        format: 'notes',
        cycle: 'college',
        niveau: '3e',
      }),
    );
    expect(evaluationsService.getBulletinTrimestre).toHaveBeenCalled();
    expect(acquisModel.find).not.toHaveBeenCalled();
  });

  it('refuse une année scolaire incohérente', async () => {
    const { service } = makeService('CP1');
    await expect(
      service.getBulletinTrimestre(
        ELEVE_ID,
        ECOLE_ID,
        '2025-2027',
        Trimestre.T1,
        true,
        USER,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('Référentiel primaire Côte d’Ivoire', () => {
  it.each(NIVEAUX_PRIMAIRE)(
    '%s possède un référentiel non vide et des codes uniques',
    (niveau) => {
      const references = REFERENTIEL_PRIMAIRE_CI[niveau];
      expect(references.length).toBeGreaterThanOrEqual(10);
      expect(new Set(references.map((reference) => reference.code)).size).toBe(
        references.length,
      );
      expect(
        references.some((reference) => reference.domaine === 'Français'),
      ).toBe(true);
      expect(
        references.some((reference) => reference.domaine === 'Mathématiques'),
      ).toBe(true);
    },
  );

  it('différencie explicitement les progressions mathématiques CP1 à CM2', () => {
    const mathematiques = Object.fromEntries(
      NIVEAUX_PRIMAIRE.map((niveau) => [
        niveau,
        REFERENTIEL_PRIMAIRE_CI[niveau]
          .filter((reference) => reference.domaine === 'Mathématiques')
          .map((reference) => reference.libelle)
          .join(' '),
      ]),
    );
    expect(mathematiques.CP1).toContain('0 à 20');
    expect(mathematiques.CP2).toContain('0 à 100');
    expect(mathematiques.CE1).toContain('0 à 1 000');
    expect(mathematiques.CE2).toContain('0 à 1 000 000');
    expect(mathematiques.CM1).toContain('milliard');
    expect(mathematiques.CM2).toContain('décimaux');
  });
});
