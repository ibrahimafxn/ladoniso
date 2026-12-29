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

function makeService(
  niveau: string,
  acquis: unknown[] = [],
  bulletinNotesPrimaire = false,
) {
  const eleveModel = {
    findById: jest.fn().mockReturnValue(query({ sectionId: SECTION_ID })),
  };
  const sectionModel = {
    findOne: jest
      .fn()
      .mockReturnValue(query({ niveau, bulletinNotesPrimaire })),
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

  it('regroupe les acquis réels de TPS par domaine et période sans classement', async () => {
    const { service, acquisModel, evaluationsService } = makeService('TPS', [
      {
        _id: 'a',
        competence: 'Demander un objet',
        domaine: 'Langage',
        niveau: 'acquis',
        commentaire: 'Avec deux mots',
      },
      {
        _id: 'b',
        competence: 'Nommer',
        domaine: 'Langage',
        niveau: 'en_cours',
      },
      { _id: 'c', competence: 'Marcher', niveau: 'non_evalue' },
    ]);
    const b = await service.getBulletinTrimestre(
      ELEVE_ID,
      ECOLE_ID,
      '2026-2027',
      Trimestre.T1,
      true,
      USER,
    );
    expect(b).toMatchObject({
      cycle: 'maternelle',
      format: 'competences',
      sourceReferentiel: null,
      synthese: { total: 3, acquis: 1, enCours: 1, nonEvalue: 1 },
    });
    expect(b).not.toHaveProperty('rang');
    expect(b).not.toHaveProperty('moyenneGenerale');
    if (b.format !== 'competences') throw new Error('Bilan attendu');
    expect(b.parDomaine[0].items[0].commentaire).toBe('Avec deux mots');
    expect(b.parDomaine).toHaveLength(2);
    expect(acquisModel.find).toHaveBeenCalledWith({
      ecoleId: new Types.ObjectId(ECOLE_ID),
      eleveId: new Types.ObjectId(ELEVE_ID),
      periode: '2026-2027-T1',
    });
    expect(evaluationsService.assertAccesEleve).toHaveBeenCalledWith(
      ELEVE_ID,
      ECOLE_ID,
      USER,
    );
    expect(evaluationsService.getBulletinTrimestre).not.toHaveBeenCalled();
  });

  it('utilise les notes du fondamental malien sans référentiel CI', async () => {
    const { service } = makeService('ML_FOND1_3A');
    const bulletin = await service.getBulletinTrimestre(ELEVE_ID, ECOLE_ID, '2025-2026', Trimestre.T2, true, USER);
    expect(bulletin).toMatchObject({ format: 'notes', cycle: 'primaire' });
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

it('génère un bulletin chiffré au primaire sur choix explicite de la direction', async () => {
  const { service } = makeService(NIVEAUX_PRIMAIRE[0], [], true);
  const bulletin = await service.getBulletinTrimestre(
    ELEVE_ID,
    ECOLE_ID,
    '2025-2026',
    Trimestre.T1,
    true,
    USER,
  );
  expect(bulletin).toMatchObject({
    cycle: 'primaire',
    format: 'notes',
    moyenneGenerale: 14,
  });
});
