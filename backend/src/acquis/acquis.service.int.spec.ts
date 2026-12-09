import { MongoMemoryServer } from 'mongodb-memory-server';
import { Connection, createConnection, Model, Types } from 'mongoose';
import { AcquisService } from './acquis.service';
import { Acquis, AcquisSchema, NiveauMaitrise } from './acquis.schema';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';

// Aucune configuration AppModule / .env et aucune connexion globale : seule
// l'URI produite par NOTRE MongoMemoryServer peut ouvrir cette connexion.
describe('AcquisService — périodes, base locale isolée', () => {
  jest.setTimeout(120_000);
  let mongo: MongoMemoryServer | undefined;
  let connection: Connection | undefined;
  let model: Model<Acquis>;
  let service: AcquisService;
  const ecoleId = new Types.ObjectId().toString();
  const eleveId = new Types.ObjectId().toString();
  const user = { userId: 'direction', roles: ['DIRECTEUR'] };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create({
      instance: { ip: '127.0.0.1', launchTimeout: 60_000 },
    });
    const uri = mongo.getUri('acquis_regression');
    if (!uri.startsWith('mongodb://127.0.0.1:'))
      throw new Error('Base de test non locale');
    connection = await createConnection(uri).asPromise();
    model = connection.model(Acquis.name, AcquisSchema);
    const eleves = connection.model(Eleve.name, EleveSchema);
    await model.init();
    await eleves.create({
      _id: eleveId,
      ecoleId,
      prenom: 'Test',
      nom: 'Local',
      dateNaissance: new Date('2020-01-01'),
      genre: 'Fille',
      actif: true,
    });
    service = new AcquisService(
      model as never,
      eleves as never,
      { create: async () => undefined } as never,
      { getSectionIdsForUser: async () => null } as never,
    );
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  it('conserve T3, T1 et la donnée historique dans trois documents distincts', async () => {
    await model.create({
      ecoleId,
      eleveId,
      competence: 'Lecture',
      periode: '2026-S1',
      niveau: NiveauMaitrise.ACQUIS,
      saisiPar: 'historique',
    });
    for (const periode of ['2025-2026-T3', '2026-2027-T1']) {
      await service.upsert(
        {
          ecoleId,
          eleveId,
          competence: 'Lecture',
          periode,
          niveau: NiveauMaitrise.EN_COURS,
        },
        user,
      );
    }
    expect(model.schema.path('eleveId').instance).toBe('ObjectId');
    expect(model.schema.path('ecoleId').instance).toBe('ObjectId');
    const rows = await model.find({ eleveId, competence: 'Lecture' }).lean();
    expect(rows.map((row) => row.periode).sort()).toEqual(
      ['2025-2026-T3', '2026-2027-T1', '2026-S1'].sort(),
    );
    const legacy = await service.findByEleve(eleveId, ecoleId, user, 'legacy');
    expect(legacy).toHaveLength(1);
    expect(legacy[0].saisiPar).toBe('historique');
    await expect(
      service.upsert(
        {
          ecoleId,
          eleveId,
          competence: 'Lecture',
          periode: '2026-S1',
          niveau: NiveauMaitrise.EN_COURS,
        },
        user,
      ),
    ).rejects.toThrow('anciennes périodes');
    const previous = await service.findByEleve(
      eleveId,
      ecoleId,
      user,
      '2026-S1',
    );
    expect(previous[0].niveau).toBe(NiveauMaitrise.ACQUIS);
  });
});
