import { SectionAccessService } from '../sections/section-access.service';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { EvaluationsService } from '../evaluations/evaluations.service';
import { Trimestre, TypeEvaluation } from '../evaluations/evaluation.schema';
import { CarnetService } from './carnet.service';
import { CycleScolaire } from '../sections/section.schema';
import { Role } from '../common/enums/roles.enum';

const ELEVE = new Types.ObjectId();
const SECTION = new Types.ObjectId();
const ECOLE = new Types.ObjectId().toString();

function leanChain(value: unknown) {
  return {
    select: () => ({ lean: () => ({ exec: () => Promise.resolve(value) }) }),
  };
}

function build(
  opts: {
    eleve?: Record<string, unknown> | null;
    sectionNiveau?: string;
    acquis?: Array<{
      competence: string;
      domaine: string | null;
      niveau: string;
      periode: string;
    }>;
    bulletins?: Array<Record<string, unknown>>;
    observations?: unknown[];
    observationsThrows?: Error;
  } = {},
) {
  const eleveModel = {
    findById: jest
      .fn()
      .mockReturnValue(
        leanChain(
          opts.eleve === undefined
            ? { _id: ELEVE, prenom: 'Awa', nom: 'Koné', sectionId: SECTION }
            : opts.eleve,
        ),
      ),
  };
  const sectionModel = {
    findById: jest.fn().mockReturnValue(
      leanChain({
        niveau: opts.sectionNiveau ?? 'CE1',
        anneeScol: '2025-2026',
      }),
    ),
  };
  const acquis = {
    findByEleve: jest.fn().mockResolvedValue(opts.acquis ?? []),
  };
  const evaluations = {
    listBulletins: jest.fn().mockResolvedValue(opts.bulletins ?? []),
  };
  const observations = {
    findByEleve: opts.observationsThrows
      ? jest.fn().mockRejectedValue(opts.observationsThrows)
      : jest.fn().mockResolvedValue(opts.observations ?? []),
  };
  const svc = new CarnetService(
    eleveModel as never,
    sectionModel as never,
    acquis as never,
    evaluations as never,
    observations as never,
  );
  return { svc, eleveModel, sectionModel, acquis, evaluations, observations };
}

const USER = { userId: 'u1', roles: [Role.DIRECTEUR] };

describe('CarnetService.getDossier', () => {
  it('assemble identité, cycle courant, registres et observations', async () => {
    const { svc, observations, acquis, evaluations } = build({
      sectionNiveau: 'CE1', // primaire
      acquis: [
        {
          competence: "Compter jusqu'à 10",
          domaine: 'Mathématiques',
          niveau: 'acquis',
          periode: '2024-S1',
        },
        {
          competence: 'Reconnaître les lettres',
          domaine: 'Langage',
          niveau: 'en_cours',
          periode: '2024-S1',
        },
      ],
      bulletins: [
        {
          anneeScol: '2025-2026',
          trimestre: 'T1',
          moyenneGenerale: 14.2,
          rang: 3,
          effectifClasse: 28,
        },
      ],
      observations: [{ id: 'o1', texte: 'Bonne progression' }],
    });

    const d = await svc.getDossier(ELEVE.toString(), ECOLE, USER);

    expect(d.eleve).toMatchObject({
      prenom: 'Awa',
      nom: 'Koné',
      cycleActuel: CycleScolaire.PRIMAIRE,
    });
    expect(d.parcours).toHaveLength(1);
    expect(d.parcours[0]).toMatchObject({
      anneeScol: '2025-2026',
      niveau: 'CE1',
      cycle: CycleScolaire.PRIMAIRE,
    });
    expect(d.registreNotes.bulletins[0]).toMatchObject({
      moyenneGenerale: 14.2,
      rang: 3,
    });
    expect(d.observations).toHaveLength(1);
    expect(d.generatedAt).toBeTruthy();
    // L'accès est asserté en premier par les observations.
    expect(observations.findByEleve).toHaveBeenCalledWith(
      ELEVE.toString(),
      ECOLE,
      USER,
    );
    expect(acquis.findByEleve).toHaveBeenCalled();
    expect(evaluations.listBulletins).toHaveBeenCalled();
  });

  it('groupe les compétences par période puis domaine', async () => {
    const { svc } = build({
      sectionNiveau: 'GS',
      acquis: [
        {
          competence: 'A',
          domaine: 'Langage',
          niveau: 'acquis',
          periode: '2024-S1',
        },
        {
          competence: 'B',
          domaine: 'Langage',
          niveau: 'en_cours',
          periode: '2024-S1',
        },
        {
          competence: 'C',
          domaine: null,
          niveau: 'acquis',
          periode: '2024-S2',
        },
      ],
    });

    const d = await svc.getDossier(ELEVE.toString(), ECOLE, USER);
    // Périodes triées décroissant : 2024-S2 avant 2024-S1
    expect(d.registreCompetences.periodes.map((p) => p.periode)).toEqual([
      '2024-S2',
      '2024-S1',
    ]);
    const s1 = d.registreCompetences.periodes.find(
      (p) => p.periode === '2024-S1',
    )!;
    const langage = s1.domaines.find((x) => x.domaine === 'Langage')!;
    expect(langage.competences).toHaveLength(2);
    const s2 = d.registreCompetences.periodes.find(
      (p) => p.periode === '2024-S2',
    )!;
    expect(s2.domaines[0].domaine).toBe('Général'); // domaine null → "Général"
  });

  it("propage le refus d'accès levé par les observations (cloisonnement)", async () => {
    const { svc, eleveModel } = build({
      observationsThrows: new ForbiddenException('refusé'),
    });
    await expect(
      svc.getDossier(ELEVE.toString(), ECOLE, USER),
    ).rejects.toBeInstanceOf(ForbiddenException);
    // L'identité n'est jamais chargée si l'accès est refusé.
    expect(eleveModel.findById).not.toHaveBeenCalled();
  });

  it("lève NotFound si l'élève n'existe pas", async () => {
    const { svc } = build({ eleve: null });
    await expect(
      svc.getDossier(ELEVE.toString(), ECOLE, USER),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('gère un élève sans section (parcours vide, cycle null)', async () => {
    const { svc } = build({
      eleve: { _id: ELEVE, prenom: 'X', nom: 'Y', sectionId: null },
    });
    const d = await svc.getDossier(ELEVE.toString(), ECOLE, USER);
    expect(d.parcours).toEqual([]);
    expect(d.eleve.cycleActuel).toBeNull();
  });
});

it('recalcule le carnet famille après correction sans créer une note supplémentaire', async () => {
  const section = new Types.ObjectId(),
    parent = new Types.ObjectId();
  const eleve = {
    _id: ELEVE,
    sectionId: section,
    ecoleId: ECOLE,
    parentIds: [parent],
    actif: true,
  };
  const enseignant = {
    userId: String(new Types.ObjectId()),
    roles: [Role.ENSEIGNANT],
  };
  const famille = { userId: String(parent), roles: [Role.PARENT] };
  const query = (value: unknown) => ({
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(value),
  });
  const eleves = { findById: () => query(eleve), find: () => query([eleve]) };
  const notes: Record<string, unknown>[] = [];
  const noteId = new Types.ObjectId().toHexString();
  const modele = {
    create: (ligne: Record<string, unknown>) => notes.push(ligne),
    find: () => query(notes),
    findById: () => query(notes[0]),
    findOneAndUpdate: (
      filter: Record<string, unknown>,
      patch: { $set: Record<string, unknown> },
    ) => {
      expect(filter).toEqual({
        _id: noteId, ecoleId: new Types.ObjectId(ECOLE), eleveId: ELEVE, sectionId: section,
      });
      return query(Object.assign(notes[0], patch.$set));
    },
  };
  const evaluations = new EvaluationsService(
    modele as never,
    eleves as never,
    {
      isTeacher: SectionAccessService.prototype.isTeacher,
      assertSectionAllowed: jest.fn(),
      getSectionIdsForUser: jest.fn().mockResolvedValue(null),
    } as never,
    { assertPeriodeOuverte: jest.fn() } as never,
  );
  const vide = { findByEleve: jest.fn().mockResolvedValue([]) };
  const carnet = new CarnetService(
    eleves as never,
    {
      findById: () => query({ niveau: '3e', anneeScol: '2026-2027' }),
    } as never,
    vide as never,
    evaluations,
    vide as never,
  );
  for (const note of [12, 16])
    await evaluations.create(String(ECOLE), enseignant, {
      sectionId: String(section),
      eleveId: String(ELEVE),
      matiere: 'Mathématiques',
      type: TypeEvaluation.DEVOIR,
      trimestre: Trimestre.T1,
      anneeScol: '2026-2027',
      note,
      bareme: 20,
      coefficient: 1,
    });
  const lire = () => carnet.getDossier(String(ELEVE), String(ECOLE), famille);
  expect((await lire()).registreNotes.bulletins[0].moyenneGenerale).toBe(14);
  await evaluations.update(
    noteId,
    String(ECOLE),
    enseignant,
    { note: 18 },
  );
  const bulletin = (await lire()).registreNotes.bulletins[0];
  expect(bulletin.moyenneGenerale).toBe(17);
  expect(bulletin.details).toHaveLength(2);
  expect(bulletin.details.map((n) => n.note)).toEqual(
    expect.arrayContaining([18, 16]),
  );
});
