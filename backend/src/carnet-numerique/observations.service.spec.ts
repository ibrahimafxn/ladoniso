import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ObservationsService } from './observations.service';
import { CycleScolaire } from '../sections/section.schema';
import { Role } from '../common/enums/roles.enum';

const ECOLE_A = new Types.ObjectId();
const ECOLE_B = new Types.ObjectId();
const ELEVE = new Types.ObjectId();
const SECTION = new Types.ObjectId();
const PARENT_OID = new Types.ObjectId();
const PARENT_ID = PARENT_OID.toString();

function leanChain(value: unknown) {
  return {
    select: () => ({ lean: () => ({ exec: () => Promise.resolve(value) }) }),
  };
}

function makeDeps(
  opts: {
    eleve?: Record<string, unknown> | null;
    sectionNiveau?: string;
    sectionIdsForUser?: string[] | null;
  } = {},
) {
  const eleve =
    opts.eleve === undefined
      ? {
          _id: ELEVE,
          ecoleId: ECOLE_A,
          sectionId: SECTION,
          parentIds: [PARENT_OID],
        }
      : opts.eleve;

  const eleveModel = { findById: jest.fn().mockReturnValue(leanChain(eleve)) };
  const sectionModel = {
    findById: jest
      .fn()
      .mockReturnValue(leanChain({ niveau: opts.sectionNiveau ?? 'GS' })),
  };
  const sectionAccess = {
    getSectionIdsForUser: jest
      .fn()
      .mockResolvedValue(
        opts.sectionIdsForUser === undefined ? null : opts.sectionIdsForUser,
      ),
  };
  const crypto = {
    encrypt: jest.fn().mockImplementation((s: string) => `enc(${s})`),
    decrypt: jest
      .fn()
      .mockImplementation((s: string) => s.replace(/^enc\((.*)\)$/, '$1')),
  };
  const logs = { logAudit: jest.fn().mockResolvedValue(undefined) };

  return { eleveModel, sectionModel, sectionAccess, crypto, logs };
}

function makeObservationModel() {
  const saved: Record<string, unknown>[] = [];
  return {
    _saved: saved,
    create: jest.fn().mockImplementation((doc: Record<string, unknown>) => {
      const _id = new Types.ObjectId();
      saved.push({ ...doc, _id });
      return Promise.resolve({
        ...doc,
        _id,
        toObject: () => ({ ...doc, _id }),
      });
    }),
    find: jest.fn(),
    findById: jest.fn(),
    findByIdAndDelete: jest
      .fn()
      .mockReturnValue({ exec: () => Promise.resolve({}) }),
  };
}

function service(observationModel: unknown, deps: ReturnType<typeof makeDeps>) {
  return new ObservationsService(
    observationModel as never,
    deps.eleveModel as never,
    deps.sectionModel as never,
    deps.sectionAccess as never,
    deps.crypto as never,
    deps.logs as never,
  );
}

const ENSEIGNANT = {
  userId: 'ens-1',
  roles: [Role.ENSEIGNANT],
  prenom: 'Awa',
  nom: 'Koné',
};
const DIRECTEUR = { userId: 'dir-1', roles: [Role.DIRECTEUR] };
const PARENT = { userId: PARENT_ID, roles: [Role.PARENT] };

describe('ObservationsService.create', () => {
  it('chiffre le texte, force visibleParent=false et dérive le cycle de la section', async () => {
    const obsModel = makeObservationModel();
    const deps = makeDeps({ sectionNiveau: 'GS' }); // GS → maternelle
    const svc = service(obsModel, deps);

    const result = await svc.create(
      {
        eleveId: ELEVE.toString(),
        periode: '2025-S1',
        texte: 'Très bonne progression',
      },
      ECOLE_A.toString(),
      ENSEIGNANT,
    );

    const stored = obsModel.create.mock.calls[0][0];
    expect(stored.texteChiffre).toBe('enc(Très bonne progression)');
    expect(stored.visibleParent).toBe(false);
    expect(stored.cycle).toBe(CycleScolaire.MATERNELLE);
    expect(stored.auteurNom).toBe('Awa Koné');
    // Le DTO retourné déchiffre le texte.
    expect(result.texte).toBe('Très bonne progression');
    expect(deps.logs.logAudit).toHaveBeenCalled();
  });

  it('refuse un enseignant hors de son périmètre de section', async () => {
    const obsModel = makeObservationModel();
    const deps = makeDeps({ sectionIdsForUser: ['une-autre-section'] });
    const svc = service(obsModel, deps);

    await expect(
      svc.create(
        { eleveId: ELEVE.toString(), periode: '2025-S1', texte: 'x' },
        ECOLE_A.toString(),
        ENSEIGNANT,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(obsModel.create).not.toHaveBeenCalled();
  });

  it("refuse un élève d'une autre école", async () => {
    const obsModel = makeObservationModel();
    const deps = makeDeps({
      eleve: {
        _id: ELEVE,
        ecoleId: ECOLE_B,
        sectionId: SECTION,
        parentIds: [],
      },
    });
    const svc = service(obsModel, deps);

    await expect(
      svc.create(
        { eleveId: ELEVE.toString(), periode: '2025-S1', texte: 'x' },
        ECOLE_A.toString(),
        DIRECTEUR,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("lève NotFound si l'élève n'existe pas", async () => {
    const obsModel = makeObservationModel();
    const deps = makeDeps({ eleve: null });
    const svc = service(obsModel, deps);

    await expect(
      svc.create(
        { eleveId: ELEVE.toString(), periode: '2025-S1', texte: 'x' },
        ECOLE_A.toString(),
        DIRECTEUR,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ObservationsService.validate', () => {
  it('passe visibleParent=true et trace le validateur', async () => {
    const deps = makeDeps();
    const obs = {
      _id: new Types.ObjectId(),
      ecoleId: ECOLE_A,
      eleveId: ELEVE,
      cycle: 'maternelle',
      periode: '2025-S1',
      texteChiffre: 'enc(note)',
      visibleParent: false,
      valideePar: null as string | null,
      valideeAt: null as Date | null,
      save: jest.fn().mockResolvedValue(undefined),
      toObject() {
        return { ...this };
      },
    };
    const obsModel = {
      ...makeObservationModel(),
      findById: jest.fn().mockReturnValue({ exec: () => Promise.resolve(obs) }),
    };
    const svc = service(obsModel, deps);

    const res = await svc.validate(
      obs._id.toString(),
      ECOLE_A.toString(),
      DIRECTEUR,
    );

    expect(obs.visibleParent).toBe(true);
    expect(obs.valideePar).toBe('dir-1');
    expect(obs.valideeAt).toBeInstanceOf(Date);
    expect(obs.save).toHaveBeenCalled();
    expect(res.visibleParent).toBe(true);
  });

  it("refuse la validation d'une observation d'une autre école", async () => {
    const deps = makeDeps();
    const obs = {
      _id: new Types.ObjectId(),
      ecoleId: ECOLE_B,
      eleveId: ELEVE,
      save: jest.fn(),
    };
    const obsModel = {
      ...makeObservationModel(),
      findById: jest.fn().mockReturnValue({ exec: () => Promise.resolve(obs) }),
    };
    const svc = service(obsModel, deps);

    await expect(
      svc.validate(obs._id.toString(), ECOLE_A.toString(), DIRECTEUR),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(obs.save).not.toHaveBeenCalled();
  });
});

describe('ObservationsService.findByEleve', () => {
  function findReturning(list: unknown[]) {
    return jest.fn().mockReturnValue({
      sort: () => ({ lean: () => ({ exec: () => Promise.resolve(list) }) }),
    });
  }

  it('bloque une révocation avant de charger les observations', async () => {
    const deps = makeDeps({
      eleve: {
        _id: ELEVE, ecoleId: ECOLE_A, sectionId: SECTION,
        parentIds: [PARENT_OID], parentIdsRevoques: [PARENT_OID],
      },
    });
    const model = makeObservationModel();
    await expect(service(model, deps).findByEleve(ELEVE.toString(), ECOLE_A.toString(), {
      userId: PARENT_OID.toString(), roles: [Role.PARENT],
    })).rejects.toBeInstanceOf(ForbiddenException);
    expect(model.find).not.toHaveBeenCalled();
  });

  it('restreint un PARENT aux observations validées (visibleParent=true)', async () => {
    const deps = makeDeps();
    const obsModel = makeObservationModel();
    obsModel.find = findReturning([
      {
        _id: new Types.ObjectId(),
        eleveId: ELEVE,
        auteurId: 'ens-1',
        auteurNom: 'A',
        cycle: 'maternelle',
        periode: '2025-S1',
        texteChiffre: 'enc(ok)',
        visibleParent: true,
        valideePar: 'dir-1',
        valideeAt: new Date(),
      },
    ]);
    const svc = service(obsModel, deps);

    const res = await svc.findByEleve(
      ELEVE.toString(),
      ECOLE_A.toString(),
      PARENT,
    );

    const filter = obsModel.find.mock.calls[0][0];
    expect(filter.visibleParent).toBe(true);
    expect(res[0].texte).toBe('ok'); // déchiffré
  });

  it("n'applique pas le filtre visibleParent pour un ENSEIGNANT", async () => {
    const deps = makeDeps();
    const obsModel = makeObservationModel();
    obsModel.find = findReturning([]);
    const svc = service(obsModel, deps);

    await svc.findByEleve(ELEVE.toString(), ECOLE_A.toString(), ENSEIGNANT);

    const filter = obsModel.find.mock.calls[0][0];
    expect(filter.visibleParent).toBeUndefined();
  });

  it("refuse un parent qui n'est pas rattaché à l'élève", async () => {
    const deps = makeDeps({
      eleve: {
        _id: ELEVE,
        ecoleId: ECOLE_A,
        sectionId: SECTION,
        parentIds: [],
      },
    });
    const obsModel = makeObservationModel();
    const svc = service(obsModel, deps);

    await expect(
      svc.findByEleve(ELEVE.toString(), ECOLE_A.toString(), {
        userId: 'autre-parent',
        roles: [Role.PARENT],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
