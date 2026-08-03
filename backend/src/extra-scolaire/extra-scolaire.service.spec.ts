import { Types } from 'mongoose';
import { ExtraScolaireService } from './extra-scolaire.service';

function chain(result: unknown) {
  return {
    select: () => chain(result),
    sort: () => chain(result),
    lean: () => chain(result),
    exec: () => Promise.resolve(result),
  };
}

describe('ExtraScolaireService — findParentActivites', () => {
  const ecoleId = new Types.ObjectId().toString();
  const parentId = new Types.ObjectId().toString();
  const eleveId = new Types.ObjectId();
  const activiteId = new Types.ObjectId();
  const responsableId = new Types.ObjectId();

  function makeService(overrides: {
    activites: Record<string, unknown>[];
    responsables?: Record<string, unknown>[];
  }) {
    const eleveModel = {
      find: () => chain([{ _id: eleveId, prenom: 'Aïcha', nom: 'Koné' }]),
    } as any;
    const inscriptionModel = {
      find: () =>
        chain([
          {
            _id: new Types.ObjectId(),
            activiteId,
            eleveId,
            statut: 'inscrit',
          },
        ]),
    } as any;
    const activiteModel = {
      find: () => chain(overrides.activites),
    } as any;
    const userModel = {
      find: () => chain(overrides.responsables ?? []),
    } as any;

    return new ExtraScolaireService(
      activiteModel,
      inscriptionModel,
      eleveModel,
      userModel,
    );
  }

  it('dérive responsableNom depuis le compte affecté (responsableId)', async () => {
    const service = makeService({
      activites: [
        {
          _id: activiteId,
          nom: 'Football',
          encadrant: null,
          responsableId,
        },
      ],
      responsables: [{ _id: responsableId, prenom: 'Frank', nom: 'Jackai' }],
    });

    const result = await service.findParentActivites(ecoleId, parentId);

    expect(result).toHaveLength(1);
    expect(result[0].activite.responsableNom).toBe('Frank Jackai');
  });

  it('responsableNom=null quand aucun compte n’est affecté (fallback sur encadrant côté frontend)', async () => {
    const service = makeService({
      activites: [
        {
          _id: activiteId,
          nom: 'Taekwondo',
          encadrant: 'Coach externe',
          responsableId: null,
        },
      ],
      responsables: [],
    });

    const result = await service.findParentActivites(ecoleId, parentId);

    expect(result[0].activite.responsableNom).toBeNull();
    expect(result[0].activite.encadrant).toBe('Coach externe');
  });
});
