import { NotFoundException } from '@nestjs/common';
import { ExportService } from './export.service';
import { CryptoService } from '../crypto/crypto.service';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';

const VALID_KEY = 'a'.repeat(64);

function makeCrypto(): CryptoService {
  const cfg = {
    getOrThrow: jest.fn().mockReturnValue(VALID_KEY),
  } as unknown as ConfigService;
  return new CryptoService(cfg);
}

const baseEleve = {
  _id: new Types.ObjectId().toString(),
  prenom: 'Aminata',
  nom: 'Diallo',
  dateNaissance: new Date('2021-01-15'),
  actif: true,
  sante: null,
  responsablesLegaux: [],
  consentementImage: null,
};

function makeModel(doc: unknown) {
  return {
    findById: jest.fn().mockReturnValue({
      lean: () => ({ exec: jest.fn().mockResolvedValue(doc) }),
    }),
  };
}

function makeAcquisModel() {
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
  };
}

const mockEleveAccess = {
  assertCanAccessEleve: jest.fn().mockResolvedValue(undefined),
};

function makeService(doc: unknown, crypto = makeCrypto()) {
  return new ExportService(
    makeModel(doc) as never,
    makeAcquisModel() as never,
    crypto,
    mockEleveAccess as never,
  );
}

describe('ExportService', () => {
  it("exporte uniquement les trois trimestres explicites de l'année scolaire", async () => {
    const acquisModel = makeAcquisModel();
    const service = new ExportService(
      makeModel(baseEleve) as never,
      acquisModel as never,
      makeCrypto(),
      mockEleveAccess as never,
    );
    const pdf = await service.exportAcquisPdf(
      baseEleve._id,
      { userId: 'direction', roles: ['DIRECTEUR'] },
      undefined,
      '2026-2027',
    );
    expect(pdf.toString('ascii', 0, 4)).toBe('%PDF');
    expect(acquisModel.find).toHaveBeenCalledWith({
      eleveId: new Types.ObjectId(baseEleve._id),
      periode: { $in: ['2026-2027-T1', '2026-2027-T2', '2026-2027-T3'] },
    });
  });

  beforeEach(() => {
    mockEleveAccess.assertCanAccessEleve.mockResolvedValue(undefined);
  });

  it('lève NotFoundException si élève inexistant', async () => {
    const service = makeService(null);
    await expect(service.exportDossierPdf('nonexistent')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('retourne un Buffer non vide', async () => {
    const service = makeService(baseEleve);
    const buffer = await service.exportDossierPdf('some-id');
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(0);
  });

  it('le PDF commence par %PDF', async () => {
    const service = makeService(baseEleve);
    const buffer = await service.exportDossierPdf('some-id');
    expect(buffer.toString('ascii', 0, 4)).toBe('%PDF');
  });

  it('génère un PDF valide avec données santé', async () => {
    const crypto = makeCrypto();
    const eleve = {
      ...baseEleve,
      sante: {
        allergies: crypto.encrypt('arachides'),
        pathologies: null,
        traitements: crypto.encrypt('ventoline'),
        medecinContact: null,
        updatedAt: new Date(),
      },
    };
    const service = makeService(eleve, crypto);
    const buffer = await service.exportDossierPdf('some-id');
    // Le PDF est valide (commence par %PDF et taille > seuil minimal)
    expect(buffer.toString('ascii', 0, 4)).toBe('%PDF');
    expect(buffer.length).toBeGreaterThan(500);
  });

  it('génère un PDF valide avec responsables légaux', async () => {
    const eleve = {
      ...baseEleve,
      responsablesLegaux: [
        {
          type: 'mere',
          prenom: 'Fatoumata',
          nom: 'Koné',
          telephone: null,
          email: null,
          situationFamiliale: null,
          autoriteParentale: true,
        },
      ],
    };
    const service = makeService(eleve);
    const buffer = await service.exportDossierPdf('some-id');
    expect(buffer.toString('ascii', 0, 4)).toBe('%PDF');
    expect(buffer.length).toBeGreaterThan(500);
  });

  it('gère un élève archivé (actif: false)', async () => {
    const service = makeService({ ...baseEleve, actif: false });
    const buffer = await service.exportDossierPdf('some-id');
    expect(Buffer.isBuffer(buffer)).toBe(true);
  });

  it('inclut les infos de consentement image', async () => {
    const eleve = {
      ...baseEleve,
      consentementImage: {
        accord: true,
        dateSignature: new Date(),
        dateRetrait: null,
      },
    };
    const service = makeService(eleve);
    const buffer = await service.exportDossierPdf('some-id');
    expect(buffer.length).toBeGreaterThan(0);
  });

  it('génère un PDF d’acquis depuis une liste d’acquis', async () => {
    const acquis = [
      {
        eleveId: baseEleve._id,
        competence: 'Lecture',
        niveau: 2,
        updatedAt: new Date('2024-02-01'),
      },
    ];
    const service = new ExportService(
      makeModel(baseEleve) as never,
      {
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(acquis),
        }),
      } as never,
      makeCrypto(),
      mockEleveAccess as never,
    );
    const buffer = await service.exportAcquisPdf(baseEleve._id);
    expect(buffer.toString('ascii', 0, 4)).toBe('%PDF');
    expect(buffer.length).toBeGreaterThan(200);
  });
});
