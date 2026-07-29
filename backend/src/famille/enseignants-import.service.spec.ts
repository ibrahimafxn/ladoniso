import { BadRequestException } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { EnseignantsImportService } from './enseignants-import.service';
import { Role } from '../common/enums/roles.enum';

const ECOLE_ID = 'ecole-1';

async function buildXlsx(rows: unknown[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Enseignants');
  ws.addRow(['Prénom', 'Nom', 'Email', 'Téléphone', 'Mot de passe']);
  for (const row of rows) ws.addRow(row);
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

function makeUserModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([]),
    }),
    create: jest.fn().mockResolvedValue({ _id: 'u1' }),
    ...overrides,
  };
}

describe('EnseignantsImportService', () => {
  describe('genererTemplate', () => {
    it('génère un fichier Excel avec en-têtes et instructions', async () => {
      const service = new EnseignantsImportService(makeUserModel() as never);
      const buffer = await service.genererTemplate();
      expect(buffer).toBeInstanceOf(Buffer);

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
      const ws = wb.getWorksheet('Enseignants');
      expect(ws?.getRow(1).getCell(1).value).toBe('Prénom');
      expect(wb.getWorksheet('Instructions')).toBeDefined();
    });
  });

  describe('analyser', () => {
    it('rejette un fichier illisible', async () => {
      const service = new EnseignantsImportService(makeUserModel() as never);
      await expect(
        service.analyser(Buffer.from('pas un excel'), ECOLE_ID, false),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejette un fichier sans ligne exploitable', async () => {
      const buffer = await buildXlsx([]);
      const service = new EnseignantsImportService(makeUserModel() as never);
      await expect(service.analyser(buffer, ECOLE_ID, false)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('valide une ligne correcte sans mot de passe (génération auto)', async () => {
      const buffer = await buildXlsx([
        ['Awa', 'Traoré', 'awa@ecole.ci', '0700000001', ''],
      ]);
      const service = new EnseignantsImportService(makeUserModel() as never);
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.valides).toBe(1);
      expect(result.lignes[0].motDePasseGenere).toBe(true);
    });

    it('signale prénom/nom/email manquants', async () => {
      const buffer = await buildXlsx([['', '', '', '0700000001', '']]);
      const service = new EnseignantsImportService(makeUserModel() as never);
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.lignes[0].erreurs).toEqual(
        expect.arrayContaining([
          'Prénom manquant',
          'Nom manquant',
          'Email manquant',
        ]),
      );
    });

    it('signale un email invalide', async () => {
      const buffer = await buildXlsx([
        ['Awa', 'Traoré', 'pas-un-email', '', ''],
      ]);
      const service = new EnseignantsImportService(makeUserModel() as never);
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.lignes[0].erreurs).toContain('Email invalide');
    });

    it('signale un email déjà utilisé (toutes écoles confondues)', async () => {
      const buffer = await buildXlsx([
        ['Awa', 'Traoré', 'existe@ecole.ci', '', ''],
      ]);
      const service = new EnseignantsImportService(
        makeUserModel({
          find: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockResolvedValue([{ email: 'EXISTE@ecole.ci' }]),
          }),
        }) as never,
      );
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.lignes[0].erreurs).toContain(
        'Un compte existe déjà avec cet email',
      );
    });

    it('signale un email en doublon dans le fichier', async () => {
      const buffer = await buildXlsx([
        ['Awa', 'Traoré', 'awa@ecole.ci', '', ''],
        ['Awa2', 'Traoré2', 'awa@ecole.ci', '', ''],
      ]);
      const service = new EnseignantsImportService(makeUserModel() as never);
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.lignes[1].erreurs).toContain(
        'Email en doublon dans le fichier',
      );
    });

    it('signale un mot de passe trop faible', async () => {
      const buffer = await buildXlsx([
        ['Awa', 'Traoré', 'awa@ecole.ci', '', 'court'],
      ]);
      const service = new EnseignantsImportService(makeUserModel() as never);
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.lignes[0].erreurs).toContain(
        'Mot de passe trop faible (10 caractères min., avec majuscule, minuscule et chiffre)',
      );
    });

    it('ignore les lignes entièrement vides', async () => {
      const buffer = await buildXlsx([
        ['', '', '', '', ''],
        ['Awa', 'Traoré', 'awa@ecole.ci', '', ''],
      ]);
      const service = new EnseignantsImportService(makeUserModel() as never);
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.total).toBe(1);
    });

    it("n'insère rien si commit=false (dry-run)", async () => {
      const buffer = await buildXlsx([
        ['Awa', 'Traoré', 'awa@ecole.ci', '', ''],
      ]);
      const userModel = makeUserModel();
      const service = new EnseignantsImportService(userModel as never);
      const result = await service.analyser(buffer, ECOLE_ID, false);
      expect(result.committed).toBe(false);
      expect(result.importes).toBe(0);
      expect(userModel.create).not.toHaveBeenCalled();
      expect(result.lignes[0].motDePasse).toBeNull();
    });

    it('crée les comptes ENSEIGNANT avec mot de passe généré si commit=true', async () => {
      const buffer = await buildXlsx([
        ['Awa', 'Traoré', 'awa@ecole.ci', '0700000001', ''],
      ]);
      const userModel = makeUserModel();
      const service = new EnseignantsImportService(userModel as never);
      const result = await service.analyser(buffer, ECOLE_ID, true);
      expect(result.committed).toBe(true);
      expect(result.importes).toBe(1);
      expect(userModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'awa@ecole.ci',
          roles: [Role.ENSEIGNANT],
          ecoleId: ECOLE_ID,
          nom: 'Traoré',
          prenom: 'Awa',
          telephone: '0700000001',
        }),
      );
      expect(result.lignes[0].motDePasse).toMatch(/^[A-Z][a-z]{3}-\d{5}$/);
    });

    it('utilise le mot de passe saisi tel quel si commit=true', async () => {
      const buffer = await buildXlsx([
        ['Awa', 'Traoré', 'awa@ecole.ci', '', 'MotDePasse123'],
      ]);
      const userModel = makeUserModel();
      const service = new EnseignantsImportService(userModel as never);
      const result = await service.analyser(buffer, ECOLE_ID, true);
      expect(result.lignes[0].motDePasse).toBe('MotDePasse123');
    });

    it("n'insère rien si commit=true mais aucune ligne valide", async () => {
      const buffer = await buildXlsx([['', 'SeulNom', '', '', '']]);
      const userModel = makeUserModel();
      const service = new EnseignantsImportService(userModel as never);
      const result = await service.analyser(buffer, ECOLE_ID, true);
      expect(result.importes).toBe(0);
      expect(userModel.create).not.toHaveBeenCalled();
    });
  });
});
