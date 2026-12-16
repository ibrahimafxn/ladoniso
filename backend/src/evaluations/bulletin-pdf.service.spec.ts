import { Types } from 'mongoose';
import { BulletinPdfService } from './bulletin-pdf.service';
import { BulletinScolaireService } from './bulletin-scolaire.service';
import { Trimestre } from './evaluation.schema';

const ECOLE_ID = new Types.ObjectId();
const ELEVE_ID = new Types.ObjectId();
const SECTION_ID = new Types.ObjectId();
const USER = { userId: new Types.ObjectId().toString(), roles: ['DIRECTEUR'] };

function makeBulletinScolaireService(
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

function makeEleveModel(sectionId: Types.ObjectId | null = SECTION_ID) {
  return {
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({
        _id: ELEVE_ID,
        ecoleId: ECOLE_ID,
        sectionId,
        nom: 'KOUAME',
        prenom: 'Aya',
        dateNaissance: new Date('2010-06-15'),
      }),
    }),
  };
}

function makeSectionModel(
  overrides: Record<string, unknown> = {
    nom: 'Tle C',
    niveau: 'Tle',
    serie: 'C',
  },
) {
  return {
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({ _id: SECTION_ID, ...overrides }),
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
  it('génère la progression de TPS avec les observations et sans notes', async () => {
    const service = new BulletinPdfService(
      makeEleveModel() as never,
      makeSectionModel({ nom: 'TPS Démo', niveau: 'TPS' }) as never,
      makeSchoolModel() as never,
      makeBulletinScolaireService({
        cycle: 'maternelle',
        format: 'competences',
        niveau: 'TPS',
        parDomaine: [
          {
            domaine: 'Langage',
            items: [
              {
                competence: 'Nommer un objet',
                niveau: 'en_cours',
                commentaire: 'Avec une image',
              },
            ],
          },
        ],
        synthese: { total: 1, acquis: 0, enCours: 1, nonEvalue: 0 },
        parMatiere: undefined,
      }),
    );
    const pdf = await service.generateBulletinPdf(
      ELEVE_ID.toString(),
      ECOLE_ID.toString(),
      '2025-2026',
      'T2',
      USER,
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('génère un Buffer PDF valide (signature %PDF-)', async () => {
    const service = new BulletinPdfService(
      makeEleveModel() as never,
      makeSectionModel() as never,
      makeSchoolModel() as never,
      makeBulletinScolaireService(),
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
      makeBulletinScolaireService({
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
      makeBulletinScolaireService(),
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

  // Non-régression : le PDF appelait EvaluationsService.getBulletinTrimestre
  // directement, sans jamais passer par BulletinScolaireService — un élève
  // de primaire (noté par compétences, pas par notes chiffrées) recevait un
  // bulletin PDF affichant 0/20 « Très Insuffisant » au lieu de son bulletin
  // de compétences. Cf. rapport d'audit API.
  describe('bulletin de compétences (primaire)', () => {
    function makeCompetencesBulletinScolaireService() {
      return {
        getBulletinTrimestre: jest.fn().mockResolvedValue({
          format: 'competences',
          cycle: 'primaire',
          niveau: 'CP1',
          eleveId: ELEVE_ID.toString(),
          trimestre: 'T2' as Trimestre,
          anneeScol: '2025-2026',
          periode: '2025-S2',
          parDomaine: [
            {
              domaine: 'Langage',
              items: [
                {
                  code: 'L1',
                  domaine: 'Langage',
                  competence: 'Reconnaît les lettres de l’alphabet',
                  niveau: 'acquis',
                  commentaire: null,
                },
                {
                  code: 'L2',
                  domaine: 'Langage',
                  competence: 'Lit une phrase simple',
                  niveau: 'en_cours',
                  commentaire: 'Progrès réguliers',
                },
              ],
              acquis: 1,
              enCours: 1,
              nonEvalue: 0,
              total: 2,
            },
            {
              domaine: 'Mathématiques',
              items: [
                {
                  code: 'M1',
                  domaine: 'Mathématiques',
                  competence: 'Compte jusqu’à 20',
                  niveau: 'non_evalue',
                  commentaire: null,
                },
              ],
              acquis: 0,
              enCours: 0,
              nonEvalue: 1,
              total: 1,
            },
          ],
          synthese: {
            acquis: 1,
            enCours: 1,
            nonEvalue: 1,
            evalues: 2,
            total: 3,
            pourcentageAcquis: 50,
          },
          sourceReferentiel: 'mena-ci',
        }),
      } as unknown as BulletinScolaireService;
    }

    it('génère un PDF valide pour un bulletin de compétences (primaire)', async () => {
      const service = new BulletinPdfService(
        makeEleveModel() as never,
        makeSectionModel({ nom: 'CP1 A', niveau: 'CP1' }) as never,
        makeSchoolModel() as never,
        makeCompetencesBulletinScolaireService(),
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
      expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    });

    it('gère un bulletin de compétences sans aucune saisie sans planter', async () => {
      const bulletinScolaireService = {
        getBulletinTrimestre: jest.fn().mockResolvedValue({
          format: 'competences',
          cycle: 'primaire',
          niveau: 'PS',
          eleveId: ELEVE_ID.toString(),
          trimestre: 'T1' as Trimestre,
          anneeScol: '2025-2026',
          periode: '2025-S1',
          parDomaine: [],
          synthese: {
            acquis: 0,
            enCours: 0,
            nonEvalue: 0,
            evalues: 0,
            total: 0,
            pourcentageAcquis: 0,
          },
          sourceReferentiel: 'mena-ci',
        }),
      } as unknown as BulletinScolaireService;

      const service = new BulletinPdfService(
        makeEleveModel() as never,
        makeSectionModel({ nom: 'PS A', niveau: 'PS' }) as never,
        makeSchoolModel() as never,
        bulletinScolaireService,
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
  });
});
