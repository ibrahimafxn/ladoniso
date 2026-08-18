import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import * as ExcelJS from 'exceljs';
import { ElevesImportService } from './eleves-import.service';

const ECOLE_ID = new Types.ObjectId().toString();

async function buildXlsx(rows: unknown[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Élèves');
  ws.addRow([
    'Prénom',
    'Nom',
    'Date de naissance',
    'Genre',
    'Classe',
    'Nationalité',
  ]);
  for (const row of rows) ws.addRow(row);
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

function makeEleveModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([]),
    }),
    insertMany: jest.fn().mockResolvedValue([]),
    ...overrides,
  };
}

function makeSectionModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([]),
    }),
    ...overrides,
  };
}

describe('ElevesImportService', () => {
  describe('genererTemplate', () => {
    it('génère un fichier Excel valide avec en-têtes et exemples', async () => {
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel() as never,
      );
      const buffer = await service.genererTemplate();
      expect(buffer).toBeInstanceOf(Buffer);
      expect(buffer.length).toBeGreaterThan(0);

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
      const ws = wb.getWorksheet('Élèves');
      expect(ws?.getRow(1).getCell(1).value).toBe('Prénom');
      expect(ws?.getRow(2).getCell(1).value).toBe('Aya');
      expect(wb.getWorksheet('Instructions')).toBeDefined();
    });
  });

  describe('analyser', () => {
    it('rejette un fichier illisible', async () => {
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel() as never,
      );
      await expect(
        service.analyser(Buffer.from('pas un excel'), ECOLE_ID, false),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejette un fichier sans ligne exploitable', async () => {
      const buffer = await buildXlsx([]);
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel() as never,
      );
      await expect(service.analyser(buffer, ECOLE_ID, false)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('ignore les lignes entièrement vides', async () => {
      const buffer = await buildXlsx([
        ['', '', '', '', '', ''],
        ['Aya', 'Koné', '12/03/2019', 'Fille', '', 'CI'],
      ]);
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel() as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.total).toBe(1);
    });

    it('valide une ligne correcte sans classe', async () => {
      const buffer = await buildXlsx([
        ['Aya', 'Koné', '12/03/2019', 'Fille', '', 'CI'],
      ]);
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel() as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.valides).toBe(1);
      expect(result.enErreur).toBe(0);
      expect(result.lignes[0].valide).toBe(true);
    });

    it('signale prénom/nom/date/genre manquants', async () => {
      const buffer = await buildXlsx([['', '', '', '', '', '']]);
      // Une ligne totalement vide est ignorée ; on force une valeur partielle
      // pour qu'elle soit prise en compte (classe renseignée mais reste vide sinon).
      const buffer2 = await buildXlsx([['', '', '', '', 'PS A', '']]);
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel() as never,
      );
      const result = await service.analyser(buffer2, ECOLE_ID, false);
      expect(result.lignes[0].erreurs).toEqual(
        expect.arrayContaining([
          'Prénom manquant',
          'Nom manquant',
          'Date de naissance manquante',
          'Genre manquant',
          expect.stringContaining('Classe'),
        ]),
      );
      void buffer;
    });

    it('signale une date invalide', async () => {
      const buffer = await buildXlsx([
        ['Aya', 'Koné', '31/02/2019', 'Fille', '', 'CI'],
      ]);
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel() as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.lignes[0].erreurs).toContain(
        'Date invalide (attendu JJ/MM/AAAA)',
      );
    });

    it('signale un âge implausible (trop vieux)', async () => {
      const buffer = await buildXlsx([
        ['Aya', 'Koné', '12/03/1980', 'Fille', '', 'CI'],
      ]);
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel() as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.lignes[0].erreurs).toContain(
        'Date invalide (attendu JJ/MM/AAAA)',
      );
    });

    it('signale un genre invalide', async () => {
      const buffer = await buildXlsx([
        ['Aya', 'Koné', '12/03/2019', 'Autre', '', 'CI'],
      ]);
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel() as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.lignes[0].erreurs).toContain(
        'Genre invalide (Garçon ou Fille)',
      );
    });

    it('accepte les abréviations de genre (G/F)', async () => {
      const buffer = await buildXlsx([
        ['Aya', 'Koné', '12/03/2019', 'F', '', 'CI'],
        ['Yao', 'Kouamé', '05/09/2018', 'G', '', 'CI'],
      ]);
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel() as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.valides).toBe(2);
    });

    it('signale une classe introuvable', async () => {
      const buffer = await buildXlsx([
        ['Aya', 'Koné', '12/03/2019', 'Fille', 'CLASSE-INEXISTANTE', 'CI'],
      ]);
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel() as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.lignes[0].erreurs).toContain(
        "Classe « CLASSE-INEXISTANTE » introuvable dans l'établissement",
      );
    });

    it('accepte une classe existante (insensible à la casse/espaces)', async () => {
      const sectionId = new Types.ObjectId();
      const buffer = await buildXlsx([
        ['Aya', 'Koné', '12/03/2019', 'Fille', '  ps a  ', 'CI'],
      ]);
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel({
          find: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest
              .fn()
              .mockResolvedValue([{ _id: sectionId, nom: 'PS A' }]),
          }),
        }) as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.valides).toBe(1);
    });

    it('détecte un doublon déjà présent en base', async () => {
      const buffer = await buildXlsx([
        ['Aya', 'Koné', '12/03/2019', 'Fille', '', 'CI'],
      ]);
      const service = new ElevesImportService(
        makeEleveModel({
          find: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockResolvedValue([
              {
                prenom: 'Aya',
                nom: 'Koné',
                // Reflète la conversion réelle du service (Date locale → ISO) pour
                // que la comparaison de clés soit indépendante du fuseau du runner.
                dateNaissance: new Date(new Date(2019, 2, 12).toISOString()),
              },
            ]),
          }),
        }) as never,
        makeSectionModel() as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.lignes[0].erreurs).toContain('Élève déjà présent en base');
      expect(result.doublons).toBe(1);
    });

    it('détecte un doublon interne au fichier', async () => {
      const buffer = await buildXlsx([
        ['Aya', 'Koné', '12/03/2019', 'Fille', '', 'CI'],
        ['Aya', 'Koné', '12/03/2019', 'Fille', '', 'CI'],
      ]);
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel() as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.lignes[1].erreurs).toContain('Doublon dans le fichier');
      // Non-régression : `.includes('doublon')` (minuscule) ne matchait
      // jamais le message réel 'Doublon dans le fichier' (majuscule) — le
      // doublon était bien détecté ligne par ligne mais jamais compté dans
      // le résumé statistique renvoyé au front.
      expect(result.doublons).toBe(1);
    });

    it("n'insère rien si commit=false (dry-run)", async () => {
      const buffer = await buildXlsx([
        ['Aya', 'Koné', '12/03/2019', 'Fille', '', 'CI'],
      ]);
      const eleveModel = makeEleveModel();
      const service = new ElevesImportService(
        eleveModel as never,
        makeSectionModel() as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.committed).toBe(false);
      expect(result.importes).toBe(0);
      expect(eleveModel.insertMany).not.toHaveBeenCalled();
    });

    it('insère les lignes valides si commit=true', async () => {
      const sectionId = new Types.ObjectId();
      const buffer = await buildXlsx([
        ['Aya', 'Koné', '12/03/2019', 'Fille', 'PS A', 'CI'],
        ['', 'Manquant', '12/03/2019', 'Fille', '', 'CI'], // invalide, exclue
      ]);
      const eleveModel = makeEleveModel({
        insertMany: jest.fn().mockResolvedValue([{ _id: 'e1' }]),
      });
      const service = new ElevesImportService(
        eleveModel as never,
        makeSectionModel({
          find: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest
              .fn()
              .mockResolvedValue([{ _id: sectionId, nom: 'PS A' }]),
          }),
        }) as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, true);
      expect(result.committed).toBe(true);
      expect(result.importes).toBe(1);
      expect(eleveModel.insertMany).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            prenom: 'Aya',
            nom: 'Koné',
            genre: 'Fille',
            sectionId,
            actif: true,
          }),
        ],
        { ordered: false },
      );
    });

    it("n'insère rien si commit=true mais aucune ligne valide", async () => {
      const buffer = await buildXlsx([['', 'Manquant', '', '', '', 'CI']]);
      const eleveModel = makeEleveModel();
      const service = new ElevesImportService(
        eleveModel as never,
        makeSectionModel() as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, true);
      expect(result.importes).toBe(0);
      expect(eleveModel.insertMany).not.toHaveBeenCalled();
    });

    it('applique CI comme nationalité par défaut', async () => {
      const buffer = await buildXlsx([
        ['Aya', 'Koné', '12/03/2019', 'Fille', '', ''],
      ]);
      const service = new ElevesImportService(
        makeEleveModel() as never,
        makeSectionModel() as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.lignes[0].nationalite).toBe('CI');
    });
  });
});
