import {
  Body,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
  INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FileInterceptor } from '@nestjs/platform-express';
import request from 'supertest';
import {
  OfflineOperationsInterceptor,
  OfflineMultipartOperationsInterceptor,
} from './offline-operations.interceptor';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Connection, createConnection, Types } from 'mongoose';
import { Acquis, AcquisSchema } from '../acquis/acquis.schema';
import {
  applyAcquisMigration,
  planLegacyAcquis,
} from '../acquis/legacy-acquis-migration';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { assignStudentToSection } from '../inscriptions/assign-student-to-section';
import {
  OfflineOperation,
  OfflineOperationSchema,
} from './offline-operation.schema';
import { OfflineOperationsService } from './offline-operations.service';

let uploads = 0;
@Controller('api/v1/presences')
class MultipartTestController {
  @Post('justifications')
  @UseInterceptors(
    FileInterceptor('piece'),
    OfflineMultipartOperationsInterceptor,
  )
  submit(
    @Body() body: Record<string, unknown>,
    @UploadedFile() file: Express.Multer.File,
  ) {
    uploads++;
    return { note: body.note, filename: file.originalname };
  }
}

describe('Intégrité — MongoDB temporaire local uniquement', () => {
  jest.setTimeout(120_000);
  let mongo: MongoMemoryReplSet | undefined;
  let connection: Connection;
  let operations: OfflineOperationsService;
  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({
      replSet: { count: 1 },
      instanceOpts: [{ ip: '127.0.0.1', launchTimeout: 60_000 }],
    });
    const uri = mongo.getUri('offline_regression');
    if (!uri.startsWith('mongodb://127.0.0.1:'))
      throw new Error('Base non locale');
    connection = await createConnection(uri).asPromise();
    const receipts = connection.model(
      OfflineOperation.name,
      OfflineOperationSchema,
    );
    await receipts.init();
    operations = new OfflineOperationsService(receipts);
    connection.model(Section.name, SectionSchema);
    connection.model(Eleve.name, EleveSchema);
    await connection.model(Acquis.name, AcquisSchema).init();
  });
  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  it('n’attribue qu’une place à deux transferts simultanés, puis conserve 25 élèves', async () => {
    const students = connection.model(Eleve.name),
      sections = connection.model(Section.name);
    const ecoleId = new Types.ObjectId();
    const section = await sections.create({
      ecoleId,
      nom: 'CP concurrence',
      niveau: 'CP',
      capacite: 25,
      anneeScol: '2026-2027',
      active: true,
    });
    const base = {
      ecoleId,
      prenom: 'Test',
      nom: 'Local',
      dateNaissance: new Date('2020-01-01'),
      genre: 'Fille',
      actif: true,
    };
    await students.create(
      Array.from({ length: 24 }, () => ({ ...base, sectionId: section._id })),
    );
    const [a, b] = await students.create([{ ...base }, { ...base }]);
    const results = await Promise.allSettled(
      [a, b].map((student) =>
        assignStudentToSection(students as never, sections as never, {
          studentId: String(student._id),
          sectionId: String(section._id),
          schoolId: String(ecoleId),
          activate: true,
        }),
      ),
    );
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);
    expect(
      await students.countDocuments({ sectionId: section._id, actif: true }),
    ).toBe(25);
  });

  it('une réaffectation du même élève dans sa classe complète reste possible', async () => {
    const students = connection.model(Eleve.name),
      sections = connection.model(Section.name);
    const ecoleId = new Types.ObjectId();
    const section = await sections.create({
      ecoleId,
      nom: 'PS',
      niveau: 'PS',
      capacite: 1,
      anneeScol: '2026-2027',
      active: true,
    });
    const student = await students.create({
      ecoleId,
      sectionId: section._id,
      prenom: 'Test',
      nom: 'Local',
      dateNaissance: new Date('2020-01-01'),
      genre: 'Fille',
      actif: true,
    });
    await assignStudentToSection(students as never, sections as never, {
      studentId: String(student._id),
      sectionId: String(section._id),
      schoolId: String(ecoleId),
    });
    expect(await students.countDocuments({ sectionId: section._id })).toBe(1);
  });

  it('une réponse perdue puis rejouée ne réexécute pas la mutation', async () => {
    const run = jest.fn(async () => ({
      status: 201,
      body: { id: 'création-unique' },
    }));
    await operations.execute(
      'scope-A',
      'response-lost-0001',
      'empreinte-A',
      run,
    );
    const replay = await operations.execute(
      'scope-A',
      'response-lost-0001',
      'empreinte-A',
      run,
    );
    expect(run).toHaveBeenCalledTimes(1);
    expect(replay).toEqual({ status: 201, body: { id: 'création-unique' } });
    await expect(
      operations.execute('scope-A', 'response-lost-0001', 'autre-contenu', run),
    ).rejects.toThrow('autre requête');
  });

  it('deux envois concurrents ne déclenchent qu’une mutation', async () => {
    const run = jest.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      return { status: 200, body: {} };
    });
    const results = await Promise.allSettled(
      [1, 2].map(() =>
        operations.execute('scope-A', 'concurrent-00001', 'empreinte-B', run),
      ),
    );
    expect(run).toHaveBeenCalledTimes(1);
    expect(
      results.filter((result) => result.status === 'fulfilled').length,
    ).toBeGreaterThanOrEqual(1);
    await operations.execute('scope-A', 'concurrent-00001', 'empreinte-B', run);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('un résultat incertain bloque le rejeu sans perdre le reçu', async () => {
    const run = jest.fn(async () => {
      throw new Error('écriture partielle simulée');
    });
    await expect(
      operations.execute('scope-A', 'uncertain-000001', 'empreinte-C', run),
    ).rejects.toThrow();
    await expect(
      operations.execute('scope-A', 'uncertain-000001', 'empreinte-C', run),
    ).rejects.toThrow('doit être vérifié');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('le même identifiant reste cloisonné entre les auteurs', async () => {
    const run = jest.fn(async () => ({ status: 200, body: {} }));
    await operations.execute('scope-A', 'isolated-00000001', 'empreinte', run);
    await operations.execute('scope-B', 'isolated-00000001', 'empreinte', run);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('migre une période vérifiée puis refuse toute collision sans modifier les sources', async () => {
    const model = connection.model<Acquis>(Acquis.name);
    const ecoleId = new Types.ObjectId(),
      eleveId = new Types.ObjectId();
    const base = { ecoleId, eleveId, niveau: 'en_cours', saisiPar: 'test' };
    const first = await model.create({
      ...base,
      competence: 'Lecture',
      periode: '2025-S2',
    });
    const row = {
      _id: String(first._id),
      ecoleId: String(ecoleId),
      eleveId: String(eleveId),
      competence: first.competence,
      periode: first.periode,
    };
    expect(
      await applyAcquisMigration(model, planLegacyAcquis([row]).ready),
    ).toBe(1);
    const legacy = await model.create({
      ...base,
      competence: 'Lecture',
      periode: '2025-S2',
    });
    const secondRow = { ...row, _id: String(legacy._id) };
    const safe = await model.create({
      ...base,
      competence: 'Écriture',
      periode: '2025-S2',
    });
    const safeRow = { ...row, _id: String(safe._id), competence: 'Écriture' };
    await expect(
      applyAcquisMigration(model, planLegacyAcquis([safeRow, secondRow]).ready),
    ).rejects.toThrow('déjà présente');
    expect((await model.findById(safe._id).lean())?.periode).toBe('2025-S2');
    expect((await model.findById(legacy._id).lean())?.periode).toBe('2025-S2');
  });
  it('la reprise normalise aussi les identifiants historiques stockés en chaînes', async () => {
    const model = connection.model<Acquis>(Acquis.name);
    const id = new Types.ObjectId(),
      school = new Types.ObjectId(),
      student = new Types.ObjectId();
    const row = {
      _id: String(id),
      ecoleId: String(school),
      eleveId: String(student),
      competence: 'Ancien BSON',
      periode: '2025-S2',
    };
    await model.collection.insertOne({
      ...row,
      _id: id,
      niveau: 'en_cours',
      saisiPar: 'historique',
    } as never);
    await applyAcquisMigration(model, planLegacyAcquis([row]).ready);
    const migrated = await model.findById(id).lean();
    expect(migrated?.ecoleId).toBeInstanceOf(Types.ObjectId);
    expect(migrated?.eleveId).toBeInstanceOf(Types.ObjectId);
    expect(migrated?.periode).toBe('2025-2026-T2');
  });

  it('le pipeline HTTP multipart déduplique avant le contrôleur et garde le statut 201', async () => {
    const module = await Test.createTestingModule({
      controllers: [MultipartTestController],
      providers: [
        { provide: OfflineOperationsService, useValue: operations },
        {
          provide: OfflineMultipartOperationsInterceptor,
          useValue: new OfflineMultipartOperationsInterceptor(operations),
        },
      ],
    }).compile();
    const app = module.createNestApplication();
    app.use((req: any, _res: unknown, next: () => void) => {
      req.user = { userId: 'parent-A', ecoleId: 'school-A' };
      next();
    });
    app.useGlobalInterceptors(new OfflineOperationsInterceptor(operations));
    await app.init();
    try {
      for (let i = 0; i < 2; i++) {
        const result = await request(app.getHttpServer())
          .post('/api/v1/presences/justifications')
          .set('Idempotency-Key', 'multipart-unique-001')
          .field('note', 'Malade')
          .attach('piece', Buffer.from('certificat'), 'certificat.pdf')
          .expect(201);
        expect(result.body.filename).toBe('certificat.pdf');
      }
      expect(uploads).toBe(1);
      await request(app.getHttpServer())
        .post('/api/v1/presences/justifications')
        .set('Idempotency-Key', 'multipart-unique-001')
        .field('note', 'Autre contenu')
        .attach('piece', Buffer.from('certificat'), 'certificat.pdf')
        .expect(409);
      expect(uploads).toBe(1);
    } finally {
      await app.close();
    }
  });
});
