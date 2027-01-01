import { PlanningWorkflow, conflit } from './emploi-du-temps.workflow';
import { Types } from 'mongoose';
import {
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
const id = () => new Types.ObjectId().toString();
const e = id(),
  sectionId = id(),
  cible = id(),
  prof = { userId: id(), roles: ['ENSEIGNANT'] },
  dir = { userId: id(), roles: ['DIRECTEUR'] };
const slot = {
  sectionId,
  jour: 0,
  heureDebut: '08:00',
  heureFin: '09:00',
  matiere: 'Maths',
  salle: 'B 3',
  enseignantId: id(),
};
function setup(mode?: string) {
  const req = (data: unknown) => ({
    lean: () => ({ exec: async () => data }),
    exec: async () => data,
  });
  const configs = {
    findById: () => req(mode ? { mode } : null),
    findOneAndUpdate: () => req(null),
    updateOne: () => req(null),
  };
  const demandes: { [key: string]: unknown }[] = [];
  const propositions = {
    exists: async () => demandes.some((x) => x.etat === 'attente'),
    create: async (d: Record<string, unknown>) => demandes.push(d),
    findOne: () => req(demandes.find((x) => x.etat === 'attente')),
    updateOne: (_: unknown, d: { $set: object }) => {
      Object.assign(demandes[0], d.$set);
      return req(null);
    },
  };
  const autres: (typeof slot)[] = [];
  const original = { ...slot };
  const slots = { find: () => req(autres), findOne: () => req(original) };
  const access = {
    assertSectionAllowed: jest.fn().mockResolvedValue(undefined),
  };
  const service = { create: jest.fn(), update: jest.fn(), remove: jest.fn() };
  const w = new PlanningWorkflow(
    configs as never,
    propositions as never,
    slots as never,
    access as never,
    service as never,
    {} as never,
    {} as never,
  );
  return { w, service, access, autres, original, demandes };
}
describe('Droits du planning', () => {
  it.each(['centralise', 'collaboratif', undefined])(
    'refuse la publication directe par le professeur en mode %s',
    async (mode) => {
      const { w } = setup(mode);
      await expect(w.ecrire(e, prof, 'creation', slot)).rejects.toThrow(
        ForbiddenException,
      );
    },
  );
  it.each(['PARENT', 'ATSEM'])(
    'interdit la saisie et le suivi au rôle %s',
    async (role) => {
      const { w } = setup('autonome');
      const u = { ...prof, roles: [role] };
      await expect(w.ecrire(e, u, 'creation', slot)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(w.suivi(e, u, sectionId)).rejects.toThrow(
        ForbiddenException,
      );
    },
  );
  it('ne publie jamais une demande si le mode a changé', async () => {
    const { w } = setup('autonome');
    await expect(
      w.ecrire(e, prof, 'creation', slot, undefined, true),
    ).rejects.toThrow(ForbiddenException);
  });
  it('réserve le paramétrage à la direction et vérifie le mode', async () => {
    const { w } = setup();
    await expect(w.regler(e, prof, 'autonome')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(w.regler(e, dir, 'autonome')).resolves.toEqual({
      mode: 'autonome',
    });
    await expect(w.regler(e, dir, 'autre' as never)).rejects.toThrow(
      BadRequestException,
    );
  });
  it('autorise la direction en centralisé et le professeur en autonome', async () => {
    for (const [mode, user] of [
      ['centralise', dir],
      ['autonome', prof],
    ] as const) {
      const { w, service } = setup(mode);
      await w.ecrire(e, user, 'creation', slot);
      expect(service.create).toHaveBeenCalledTimes(1);
    }
  });
  it('refuse une classe non affectée', async () => {
    const { w, access } = setup();
    access.assertSectionAllowed.mockRejectedValue(new ForbiddenException());
    await expect(
      w.ecrire(e, prof, 'creation', slot, undefined, true),
    ).rejects.toThrow(ForbiddenException);
  });
  it('isole une demande puis publie une seule fois après validation', async () => {
    const { w, service } = setup();
    await w.ecrire(e, prof, 'creation', slot, undefined, true);
    expect(service.create).not.toHaveBeenCalled();
    await expect(w.regler(e, dir, 'centralise')).rejects.toThrow(
      ConflictException,
    );
    await expect(w.decider(e, prof, id(), true)).rejects.toThrow(
      ForbiddenException,
    );
    await w.decider(e, dir, id(), true);
    await expect(w.decider(e, dir, id(), true)).rejects.toThrow(
      ConflictException,
    );
    expect(service.create).toHaveBeenCalledTimes(1);
  });
  it('conserve le créneau si la suppression est refusée', async () => {
    const { w, service } = setup();
    await w.ecrire(e, prof, 'suppression', {}, cible, true);
    await w.decider(e, dir, id(), false);
    expect(service.remove).not.toHaveBeenCalled();
  });
  it('publie une annulation pour une semaine après validation', async () => {
    const { w, service } = setup();
    await w.ecrire(
      e,
      prof,
      'modification',
      { semainesAnnulees: ['2026-12-21'] },
      cible,
      true,
    );
    await w.decider(e, dir, id(), true);
    expect(service.update).toHaveBeenCalledWith(
      cible,
      expect.objectContaining({ semainesAnnulees: ['2026-12-21'] }),
      e,
      dir,
    );
  });
  it('détecte une modification postérieure à la proposition', async () => {
    const { w, original } = setup();
    await w.ecrire(e, prof, 'suppression', {}, cible, true);
    original.salle = 'B 4';
    await expect(w.decider(e, dir, id(), true)).rejects.toThrow(
      ConflictException,
    );
  });
  it('vérifie à nouveau les disponibilités lors de la validation', async () => {
    const { w, autres } = setup();
    await w.ecrire(e, prof, 'creation', slot, undefined, true);
    autres.push(slot);
    await expect(w.decider(e, dir, id(), true)).rejects.toThrow(
      ConflictException,
    );
  });
  it.each([
    { heureFin: '07:00' },
    { semaine: '2026-12-22' },
    { matiere: ' ' },
    { jour: 7 },
  ])('invalide %j', async (patch) => {
    await expect(
      setup().w.ecrire(e, dir, 'creation', { ...slot, ...patch }),
    ).rejects.toThrow(BadRequestException);
  });
  it('gère les chevauchements, remplacements et semaines exceptionnelles', () => {
    const autre = { ...slot, sectionId: id(), enseignantId: id(), salle: 'C' };
    expect(conflit(slot, autre)).toBe(false);
    expect(
      conflit(slot, {
        ...autre,
        enseignantId: slot.enseignantId.toUpperCase(),
      }),
    ).toBe(true);
    expect(
      conflit(slot, { ...autre, sectionId: slot.sectionId.toUpperCase() }),
    ).toBe(true);
    expect(
      conflit({ ...slot, salle: 'Étage' }, { ...autre, salle: 'E\u0301tage' }),
    ).toBe(true);
    expect(conflit(slot, { ...autre, salle: ' b  3 ' })).toBe(true);
    expect(conflit(slot, { ...autre, enseignantId: slot.enseignantId })).toBe(
      true,
    );
    expect(
      conflit(slot, { ...slot, heureDebut: '09:00', heureFin: '10:00' }),
    ).toBe(false);
    expect(
      conflit(
        { ...slot, semainesAnnulees: ['2026-12-21'] },
        { ...slot, semaine: '2026-12-21' },
      ),
    ).toBe(false);
    expect(
      conflit(
        { ...slot, semaine: '2026-12-14' },
        { ...slot, semaine: '2026-12-21' },
      ),
    ).toBe(false);
  });
});

it('revérifie l’affectation du professeur au moment de publier', async () => {
  const { w, service, access } = setup('collaboratif');
  await w.ecrire(e, prof, 'creation', slot, undefined, true);
  access.assertSectionAllowed.mockRejectedValueOnce(new ForbiddenException());
  await expect(w.decider(e, dir, id(), true)).rejects.toThrow(
    ForbiddenException,
  );
  expect(service.create).not.toHaveBeenCalled();
});

it('applique séparément deux politiques de planning', async () => {
  const a = setup('autonome');
  const b = setup('centralise');
  await a.w.ecrire(e, prof, 'creation', slot);
  await expect(b.w.ecrire(id(), prof, 'creation', slot)).rejects.toThrow(
    ForbiddenException,
  );
  expect(a.service.create).toHaveBeenCalledTimes(1);
  expect(b.service.create).not.toHaveBeenCalled();
});
