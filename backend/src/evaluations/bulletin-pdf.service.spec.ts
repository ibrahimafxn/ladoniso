import { Types } from 'mongoose';
import { BulletinPdfService } from './bulletin-pdf.service';
import { BulletinScolaireService } from './bulletin-scolaire.service';
import { Trimestre } from './evaluation.schema';

const ECOLE_ID = new Types.ObjectId();
const ELEVE_ID = new Types.ObjectId();
const SECTION_ID = new Types.ObjectId();
const USER = { userId: new Types.ObjectId().toString(), roles: ['DIRECTEUR'] };

function makeBulletinService(
  bulletinOverride: Record<string, unknown> = {},
): BulletinScolaireService {
  return {
    getBulletinTrimestre: jest.fn().mockResolvedValue({
      format: 'notes',
      cycle: 'lycee',
      niveau: 'Tle',
      eleveId: ELEVE_ID.toString(),
      trimestre: 'T2' as Trimestre,
      anneeScol: '2025-2026',
      parMatiere: [
        { matiere: 'Mathématiques', moyenne: 14.5, coefficient: 4, notes: 3 },
        { matiere: 'Français', moyenne: 12.0, coefficient: 4, notes: 2 },
        { matiere: 'Anglais', moyenne: 16.0, coefficient: 3, notes: 2 },
      ],
      moyenneGenerale: 13.86,
      rang: 3,
      effectifClasse: 28,
      ...bulletinOverride,
    }),
  } as unknown as BulletinScolaireService;
}

function makeEleveModel() {
  return {
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({
        _id: ELEVE_ID,
        ecoleId: ECOLE_ID,
        sectionId: SECTION_ID,
        nom: 'KOUAME',
        prenom: 'Aya',
        dateNaissance: new Date('2010-06-15'),
      }),
    }),
  };
}

function makeSectionModel() {
  return {
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({
        _id: SECTION_ID,
        nom: 'Tle C',
        niveau: 'Tle',
        serie: 'C',
      }),
    }),
  };
}

function makeSchoolModel() {
  return {
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({
        _id: ECOLE_ID,
        nom: "Groupe Scolaire Pilote d'Abidjan",
        ville: 'Abidjan',
        pays: 'CI',
        codeIepp: 'IEPP-22',
        numeroAgrement: 'AG-2018-04',
      }),
    }),
  };
}

describe('BulletinPdfService', () => {
  it('génère un Buffer PDF valide (signature %PDF-)', async () => {
    const service = new BulletinPdfService(
      makeEleveModel() as never,
      makeSectionModel() as never,
      makeSchoolModel() as never,
      makeBulletinService(),
    );

    const pdf = await service.generateBulletinPdf(
      ELEVE_ID.toString(),
      ECOLE_ID.toString(),
      '2025-2026',
      'T2',
      USER,
    );

    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.length).toBeGreaterThan(1000);
    // Tous les fichiers PDF commencent par "%PDF-"
    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('gère un bulletin vide (aucune note) sans planter', async () => {
    const service = new BulletinPdfService(
      makeEleveModel() as never,
      makeSectionModel() as never,
      makeSchoolModel() as never,
      makeBulletinService({
        parMatiere: [],
        moyenneGenerale: 0,
        rang: null,
        effectifClasse: null,
      }),
    );

    const pdf = await service.generateBulletinPdf(
      ELEVE_ID.toString(),
      ECOLE_ID.toString(),
      '2025-2026',
      'T1',
      USER,
    );

    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('génère le PDF primaire à partir des acquis, sans tableau de matières', async () => {
    const service = new BulletinPdfService(
      makeEleveModel() as never,
      makeSectionModel() as never,
      makeSchoolModel() as never,
      makeBulletinService({
        format: 'competences',
        cycle: 'primaire',
        niveau: 'CE1',
        periode: '2025-S1',
        parDomaine: [
          {
            domaine: 'Français',
            items: [
              {
                code: 'CE1-FRAN-01',
                domaine: 'Français',
                competence:
                  'Lit un texte et en dégage les informations essentielles',
                niveau: 'acquis',
                commentaire: null,
              },
            ],
            acquis: 1,
            enCours: 0,
            nonEvalue: 0,
            total: 1,
          },
        ],
        synthese: {
          acquis: 1,
          enCours: 0,
          nonEvalue: 0,
          evalues: 1,
          total: 1,
          pourcentageAcquis: 100,
        },
        sourceReferentiel: {
          organisme: 'MENA-DPFC',
          version: 'DONISO-DPFC-PRIMAIRE-2026.1',
          niveau: 'CE1',
          url: 'https://dpfc-ci.net/CE1.pdf',
          consulteLe: '2026-07-04',
        },
      }),
    );

    const pdf = await service.generateBulletinPdf(
      ELEVE_ID.toString(),
      ECOLE_ID.toString(),
      '2025-2026',
      'T1',
      USER,
    );

    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1000);
  });

  it("propage l'erreur si l'élève est introuvable", async () => {
    const eleveModel = {
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      }),
    };
    const service = new BulletinPdfService(
      eleveModel as never,
      makeSectionModel() as never,
      makeSchoolModel() as never,
      makeBulletinService(),
    );

    await expect(
      service.generateBulletinPdf(
        ELEVE_ID.toString(),
        ECOLE_ID.toString(),
        '2025-2026',
        'T1',
        USER,
      ),
    ).rejects.toThrow('Élève introuvable');
  });
});
