import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { CahierController } from './cahier.controller';
import { Role } from '../common/enums/roles.enum';
import { NIVEAUX_PRIMAIRE } from './referentiel-primaire-ci.const';

const id = () => String(new Types.ObjectId());
const ecole = id(),
  section = id(),
  enfant = id(),
  coursId = id();
const prof = { headers: {}, user: { userId: id(), roles: [Role.ENSEIGNANT] } };
const parent = { headers: {}, user: { userId: id(), roles: [Role.PARENT] } };
const direction = {
  headers: {},
  user: { userId: id(), roles: [Role.DIRECTEUR] },
};
const query = (value: unknown) => ({
  select: jest.fn().mockReturnThis(),
  sort: jest.fn().mockReturnThis(),
  limit: jest.fn().mockReturnThis(),
  lean: jest.fn().mockReturnThis(),
  exec: jest.fn().mockResolvedValue(value),
});
function setup() {
  const lecon = {
    _id: coursId,
    sectionId: section,
    devoir: 'Lire',
    echeance: '2099-12-30',
  };
  const cours = {
    find: jest.fn(() => query([lecon])),
    findOne: jest.fn(() => query(lecon)),
    create: jest.fn().mockResolvedValue(lecon),
  };
  const copies = {
    find: jest.fn(() => query([])),
    updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    findOneAndUpdate: jest.fn(() => query({ eleveId: enfant })),
  };
  const sections = {
    findOne: jest.fn(() =>
      query({ niveau: NIVEAUX_PRIMAIRE[0], anneeScol: '2026-2027' }),
    ),
    updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }),
  };
  const eleves = { exists: jest.fn().mockResolvedValue(true) };
  const acces = {
    assertSectionAllowed: jest.fn().mockResolvedValue(undefined),
  };
  const cloture = {
    assertPeriodeOuverte: jest.fn().mockResolvedValue(undefined),
  };
  const api = new CahierController(
    cours as never,
    copies as never,
    sections as never,
    eleves as never,
    acces as never,
    {} as never,
    cloture as never,
  );
  return { api, cours, copies, sections, eleves, acces, cloture };
}
const dto = {
  sectionId: section,
  date: '2026-12-15',
  matiere: 'Mathématiques',
  objectif: 'Calculer',
  titre: 'Les fractions',
  contenu: 'Addition',
  devoir: 'Exercice',
  echeance: '2026-12-18',
};
describe('Cahier', () => {
  it('vérifie la classe avant publication', async () => {
    const { api, cours, acces } = setup();
    acces.assertSectionAllowed.mockRejectedValueOnce(new ForbiddenException());
    await expect(api.publier(ecole, prof, dto)).rejects.toThrow(
      ForbiddenException,
    );
    expect(cours.create).not.toHaveBeenCalled();
  });
  it('rejette une date incohérente et un faux PDF', async () => {
    const { api } = setup();
    await expect(
      api.publier(ecole, prof, { ...dto, echeance: '2026-12-14' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      api.publier(ecole, prof, dto, {
        buffer: Buffer.from('test'),
        mimetype: 'application/pdf',
      } as never),
    ).rejects.toThrow(BadRequestException);
  });
  it('limite les remises au seul enfant choisi', async () => {
    const { api, eleves, copies } = setup();
    await api.liste(ecole, parent, section, enfant);
    expect(eleves.exists).toHaveBeenCalledWith({
      _id: enfant,
      ecoleId: ecole,
      actif: true,
      sectionId: section,
      parentIds: new Types.ObjectId(parent.user.userId),
      parentIdsRevoques: { $ne: new Types.ObjectId(parent.user.userId) },
    });
    expect(copies.find).toHaveBeenCalledWith(
      expect.objectContaining({ eleveId: enfant, ecoleId: ecole }),
    );
    eleves.exists.mockResolvedValueOnce(false);
    await expect(
      api.remettre(ecole, parent, coursId, enfant, { texte: 'réponse' }),
    ).rejects.toThrow(ForbiddenException);
    expect(copies.updateOne).not.toHaveBeenCalled();
  });
  it('enregistre puis protège les réponses corrigées', async () => {
    const { api, copies } = setup();
    await api.remettre(ecole, parent, coursId, enfant, { texte: 'réponse' });
    expect(copies.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        correction: '',
        eleveId: enfant,
        leconId: coursId,
      }),
      expect.anything(),
      { upsert: true },
    );
    copies.updateOne.mockRejectedValueOnce({ code: 11000 });
    await expect(
      api.remettre(ecole, parent, coursId, enfant, { texte: 'autre' }),
    ).rejects.toThrow(ConflictException);
  });
  it('limite la correction au devoir et à l’école', async () => {
    const { api, copies } = setup();
    const copieId = id();
    await api.corriger(ecole, prof, coursId, copieId, { texte: 'Très bien' });
    expect(copies.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: copieId, ecoleId: ecole, leconId: coursId },
      expect.anything(),
    );
  });
  it('refuse un changement de format après clôture', async () => {
    const { api, cloture, sections } = setup();
    cloture.assertPeriodeOuverte.mockRejectedValueOnce(
      new ForbiddenException(),
    );
    await expect(
      api.format(ecole, direction, section, { notes: true }),
    ).rejects.toThrow(ForbiddenException);
    expect(sections.updateOne).not.toHaveBeenCalled();
  });
});
