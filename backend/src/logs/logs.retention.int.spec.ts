/**
 * Test d'intégration — politique de rétention du journal d'audit.
 *
 * Les tests unitaires mockent le modèle Mongoose : ils ne peuvent donc PAS
 * prouver que les index se construisent réellement. Or la rétention repose
 * ici sur DEUX index d'expiration aux durées différentes :
 *   - `standard`     → 12 mois, index TTL partiel sur `timestamp`
 *   - `consultation` → 90 jours, index TTL sur le champ dédié `expiresAt`
 *
 * MongoDB refuse deux index de même clé ne différant que par leurs options :
 * c'est précisément pourquoi la seconde échéance est portée par un champ
 * distinct plutôt que par un second TTL sur `timestamp`. Si cette hypothèse
 * était fausse, la collection refuserait ses index au démarrage EN PRODUCTION
 * et la purge ne s'appliquerait jamais. Ce test l'exerce sur une vraie base.
 */
import mongoose, { Model, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  JournalAccesSchema,
  AuditCategorie,
  ActionLog,
  CONSULTATION_TTL_DAYS,
} from './journal-acces.schema';
import { LogsService } from './logs.service';

describe('Journal d’audit — rétention (intégration)', () => {
  let mongo: MongoMemoryServer;
  let journalModel: Model<Record<string, unknown>>;
  let service: LogsService;

  const ecoleId = new Types.ObjectId();

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create({
      instance: { launchTimeout: 60_000 },
    });
    await mongoose.connect(mongo.getUri());
    journalModel = mongoose.model(
      'JournalAcces',
      JournalAccesSchema,
    ) as unknown as Model<Record<string, unknown>>;
    // Construction effective des index déclarés par le schéma.
    await journalModel.createIndexes();
    service = new LogsService(
      journalModel as never,
      {} as never,
      { rollupsPour: async () => [], calculerPlage: async () => null } as never,
    );
  }, 120_000);

  it('filtre les anciennes et nouvelles actions avant pagination et isole les écoles', async () => {
    const school = new Types.ObjectId();
    const base = {
      ecoleId: school,
      timestamp: new Date(),
      action: 'MUTATION',
      method: 'PATCH',
      ressource: '/api/v1/users/42',
      categorie: 'disi',
      success: true,
      userId: 'u1',
    };
    await journalModel.collection.insertMany([
      base,
      {
        ...base,
        ressource: base.ressource + '/reset-password?x=1',
        success: false,
      },
      { ...base, action: 'UPDATE_UTILISATEUR', userId: 'u2' },
      { ...base, ecoleId: new Types.ObjectId() },
      { ...base, ressource: '/api/v1/autre' },
    ]);
    const action = 'UPDATE_UTILISATEUR';
    const result = await service.findAll(String(school), { action, limit: 2 });
    expect(result).toMatchObject({ total: 3, pages: 2 });
    const old = await service.findAll(String(school), {
      action,
      userId: 'u1',
      categorie: 'disi',
      success: false,
      from: base.timestamp,
      to: base.timestamp,
    });
    expect(old).toMatchObject({
      total: 1,
      items: [{ action: 'MUTATION', resolvedAction: action }],
    });
    expect(
      (await service.findAll(String(school), { action: 'MUTATION' })).total,
    ).toBe(1);
    expect(
      await journalModel.countDocuments({
        ecoleId: school,
        action: 'MUTATION',
      }),
    ).toBe(3);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongo) await mongo.stop();
  });

  it('construit les deux index d’expiration côté MongoDB', async () => {
    const index = await journalModel.collection.indexes();
    const ttl = index.filter((i) => i.expireAfterSeconds !== undefined);

    const surTimestamp = ttl.find((i) => i.key?.['timestamp'] === 1);
    const surExpiresAt = ttl.find((i) => i.key?.['expiresAt'] === 1);

    expect(surTimestamp).toBeDefined();
    expect(surTimestamp!.expireAfterSeconds).toBe(31_536_000);
    // TTL partiel : les entrées DISI et les consultations y échappent.
    expect(surTimestamp!.partialFilterExpression).toEqual({
      categorie: AuditCategorie.STANDARD,
    });

    expect(surExpiresAt).toBeDefined();
    expect(surExpiresAt!.expireAfterSeconds).toBe(0);
    expect(surExpiresAt!.partialFilterExpression).toBeUndefined();
  });

  it('date la purge des consultations à 90 jours, sans les chaîner', async () => {
    service.logConsultation({
      userId: 'u1',
      userEmail: 'parent@doniso.ci',
      roles: ['PARENT'],
      ecoleId: ecoleId.toString(),
      ressource: '/api/v1/bulletins',
      module: 'bulletins',
      statusCode: 200,
    });
    await service.flushConsultations();

    const doc = await journalModel
      .findOne({ action: ActionLog.READ })
      .lean<Record<string, unknown>>()
      .exec();

    expect(doc).toBeTruthy();
    expect(doc!['categorie']).toBe(AuditCategorie.CONSULTATION);
    expect(doc!['prevHash']).toBeNull();
    expect(doc!['currentHash']).toBeNull();

    const expiresAt = doc!['expiresAt'] as Date;
    const timestamp = doc!['timestamp'] as Date;
    expect(
      Math.round((expiresAt.getTime() - timestamp.getTime()) / 86_400_000),
    ).toBe(CONSULTATION_TTL_DAYS);
  });

  it('laisse les entrées chaînées hors du TTL des consultations', async () => {
    await service.logAudit(ActionLog.DELETE_ELEVE, '/api/v1/eleves/x', {
      userId: 'u2',
      ecoleId: ecoleId.toString(),
    });

    const doc = await journalModel
      .findOne({ action: ActionLog.DELETE_ELEVE })
      .lean<Record<string, unknown>>()
      .exec();

    // Catégorie DISI : ni le TTL 12 mois (partiel sur `standard`) ni celui
    // des consultations (`expiresAt` nul) ne peuvent la purger.
    expect(doc!['categorie']).toBe(AuditCategorie.DISI);
    expect(doc!['expiresAt']).toBeNull();
    expect(doc!['currentHash']).toEqual(expect.any(String));
  });

  it('accepte une consultation sans ecoleId (acteur institutionnel)', async () => {
    service.logConsultation({
      userId: 'disi-1',
      ecoleId: null,
      ressource: '/api/v2/pilotage-national',
    });
    await service.flushConsultations();

    const doc = await journalModel
      .findOne({ userId: 'disi-1' })
      .lean<Record<string, unknown>>()
      .exec();

    // `ecoleId` n'est plus `required` : sans ce relâchement, l'écriture
    // échouerait en validation et l'acteur resterait invisible.
    expect(doc).toBeTruthy();
    expect(doc!['ecoleId']).toBeNull();
  });

  it('vérifie la chaîne sans être perturbée par les consultations', async () => {
    const rapport = await service.verifyChain({ ecoleId: ecoleId.toString() });
    expect(rapport.ok).toBe(true);
    // Seule l'entrée chaînée entre dans le périmètre vérifié.
    expect(rapport.totalEntries).toBe(1);
    expect(rapport.legacyEntries).toBe(0);
  });
});
