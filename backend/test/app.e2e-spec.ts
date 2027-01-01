import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { AppModule } from './../src/app.module';
import { AuthService } from './../src/auth/auth.service';
import { UploadService } from './../src/upload/upload.service';
import { Eleve, EleveDocument } from './../src/eleves/eleve.schema';
import { JournalAcces } from './../src/logs/journal-acces.schema';
import { Presence } from './../src/presences/presence.schema';
import { PortfolioItem } from './../src/portfolio/portfolio-item.schema';
import { Acquis } from './../src/acquis/acquis.schema';
import { StatutPresence } from './../src/presences/presence.schema';
import { NiveauMaitrise } from './../src/acquis/acquis.schema';
import { TypeFichier } from './../src/portfolio/portfolio-item.schema';
import { Message } from './../src/messages/message.schema';
import { Notification } from './../src/notifications/notification.schema';
import { NotificationSettings } from './../src/notifications/notification-settings.schema';
import { Section } from './../src/sections/section.schema';
import { Evenement } from './../src/agenda/evenement.schema';
import { NiveauSection } from './../src/sections/section.schema';
import { TypeEvenement } from './../src/agenda/evenement.schema';
import { User } from './../src/auth/user.schema';
import { School } from './../src/schools/school.schema';
import { TOKEN_USE_ACCESS } from './../src/auth/strategies/jwt.strategy';

jest.mock('otplib', () => ({
  verifySync: jest.fn(() => ({ valid: true, delta: 0 })),
  generateSecret: jest.fn(() => 'mfa-secret-e2e'),
}));

// ── Variables d'environnement pour les tests ──────────────────────────────
const JWT_SECRET = 'ci-test-secret-256-bits-minimum-length-here';
process.env['JWT_SECRET'] = JWT_SECRET;
process.env['KEYCLOAK_AUTH_SERVER_URL'] = 'http://localhost:8080';
process.env['KEYCLOAK_REALM'] = 'ent-maternelle';
process.env['KEYCLOAK_CLIENT_ID'] = 'ent-backend';
process.env['KEYCLOAK_CLIENT_SECRET'] = 'ci-test-secret';
process.env['REDIS_URL'] = 'redis://localhost:6379';
process.env['VAULT_ADDR'] = 'http://localhost:8200';
process.env['VAULT_TOKEN'] = 'ci-test-token';
process.env['MINIO_ENDPOINT'] = 'localhost';
process.env['MINIO_PORT'] = '9000';
process.env['MINIO_USE_SSL'] = 'false';
process.env['MINIO_ACCESS_KEY'] = 'minioadmin';
process.env['MINIO_SECRET_KEY'] = 'ci-test-secret';
process.env['MINIO_BUCKET_PHOTOS'] = 'ent-photos-test';
process.env['ENCRYPTION_KEY'] = 'a'.repeat(64);

const TEST_ECOLE_ID = new Types.ObjectId();

// Base strictement éphémère : cette suite exécute des deleteMany globaux.
// Ne jamais réutiliser MONGO_URI du poste, qui peut viser Atlas.
let mongoServer: MongoMemoryReplSet;
beforeAll(async () => {
  mongoServer = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    instanceOpts: [{ ip: '127.0.0.1', launchTimeout: 60_000 }],
  });
  process.env['MONGO_URI'] = mongoServer.getUri();
});
afterAll(async () => {
  await mongoServer?.stop();
});

// ── Helpers ───────────────────────────────────────────────────────────────
function makeToken(
  jwtService: JwtService,
  roles: string[],
  opts: { userId?: string; mfaVerified?: boolean; ecoleId?: string } = {},
) {
  const ecoleId = Object.prototype.hasOwnProperty.call(opts, 'ecoleId')
    ? opts.ecoleId
    : TEST_ECOLE_ID.toHexString();

  return jwtService.sign(
    {
      sub: opts.userId ?? new Types.ObjectId().toHexString(),
      email: 'test@ent.ci',
      token_use: TOKEN_USE_ACCESS,
      realm_access: { roles },
      mfa_verified: opts.mfaVerified ?? true,
      ecole_id: ecoleId,
    },
    { secret: JWT_SECRET },
  );
}

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;
  let eleveModel: Model<EleveDocument>;
  let journalModel: Model<InstanceType<typeof JournalAcces>>;
  let presenceModel: Model<InstanceType<typeof Presence>>;
  let portfolioModel: Model<InstanceType<typeof PortfolioItem>>;
  let acquisModel: Model<InstanceType<typeof Acquis>>;
  let messageModel: Model<InstanceType<typeof Message>>;
  let notifModel: Model<InstanceType<typeof Notification>>;
  let notifSettingsModel: Model<InstanceType<typeof NotificationSettings>>;
  let sectionModel: Model<InstanceType<typeof Section>>;
  let evenementModel: Model<InstanceType<typeof Evenement>>;
  let userModel: Model<InstanceType<typeof User>>;
  let schoolModel: Model<InstanceType<typeof School>>;
  let localDatabaseVerified = false;

  const ecoleId = TEST_ECOLE_ID;

  beforeAll(async () => {
    // Un échec du beforeAll parent ne doit JAMAIS laisser l'application
    // retomber sur la base externe du .env, surtout avant les deleteMany.
    if (mongoServer?.state !== 'running')
      throw new Error('MongoDB temporaire non démarré');
    const localUri = mongoServer.getUri();
    const localUrl = new URL(localUri);
    if (localUrl.hostname !== '127.0.0.1')
      throw new Error('Base E2E non locale');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ConfigService)
      .useValue(new ConfigService({ ...process.env, MONGO_URI: localUri }))
      .overrideProvider(UploadService)
      .useValue({
        onModuleInit: async () => {},
        uploadPhoto: jest.fn().mockResolvedValue('ecole/eleve/photo.jpg'),
        getSignedUrl: jest
          .fn()
          .mockResolvedValue('https://minio.test/photo.jpg'),
        deletePhoto: jest.fn().mockResolvedValue(undefined),
        uploadFile: jest.fn().mockResolvedValue('portfolio/test-file.jpg'),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    await app.init();

    jwtService = moduleFixture.get<JwtService>(JwtService);
    eleveModel = moduleFixture.get<Model<EleveDocument>>(
      getModelToken(Eleve.name),
    );
    journalModel = moduleFixture.get<Model<InstanceType<typeof JournalAcces>>>(
      getModelToken(JournalAcces.name),
    );
    presenceModel = moduleFixture.get<Model<InstanceType<typeof Presence>>>(
      getModelToken(Presence.name),
    );
    portfolioModel = moduleFixture.get<
      Model<InstanceType<typeof PortfolioItem>>
    >(getModelToken(PortfolioItem.name));
    acquisModel = moduleFixture.get<Model<InstanceType<typeof Acquis>>>(
      getModelToken(Acquis.name),
    );
    messageModel = moduleFixture.get<Model<InstanceType<typeof Message>>>(
      getModelToken(Message.name),
    );
    notifModel = moduleFixture.get<Model<InstanceType<typeof Notification>>>(
      getModelToken(Notification.name),
    );
    notifSettingsModel = moduleFixture.get<
      Model<InstanceType<typeof NotificationSettings>>
    >(getModelToken(NotificationSettings.name));
    sectionModel = moduleFixture.get<Model<InstanceType<typeof Section>>>(
      getModelToken(Section.name),
    );
    evenementModel = moduleFixture.get<Model<InstanceType<typeof Evenement>>>(
      getModelToken(Evenement.name),
    );
    userModel = moduleFixture.get<Model<InstanceType<typeof User>>>(
      getModelToken(User.name),
    );
    schoolModel = moduleFixture.get<Model<InstanceType<typeof School>>>(
      getModelToken(School.name),
    );
    const connection = moduleFixture.get<Connection>(getConnectionToken());
    if (
      connection.host !== '127.0.0.1' ||
      connection.port !== Number(localUrl.port)
    ) {
      await app.close();
      throw new Error(
        'Nettoyage E2E interdit : connexion hors MongoDB temporaire',
      );
    }
    localDatabaseVerified = true;
    await eleveModel.deleteMany({});
    await journalModel.deleteMany({});
    await presenceModel.deleteMany({});
    await portfolioModel.deleteMany({});
    await acquisModel.deleteMany({});
    await messageModel.deleteMany({});
    await notifModel.deleteMany({});
    await notifSettingsModel.deleteMany({});
    await userModel.deleteMany({ email: /@e2e\.test$/ });
    await schoolModel.deleteMany({ nom: /E2E/ });
  });

  afterAll(async () => {
    if (!localDatabaseVerified) {
      await app?.close();
      return;
    }
    await eleveModel.deleteMany({});
    await journalModel.deleteMany({});
    await presenceModel.deleteMany({});
    await portfolioModel.deleteMany({});
    await acquisModel.deleteMany({});
    await messageModel.deleteMany({});
    await notifModel.deleteMany({});
    await notifSettingsModel.deleteMany({});
    await sectionModel.deleteMany({});
    await evenementModel.deleteMany({});
    await userModel.deleteMany({ email: /@e2e\.test$/ });
    await schoolModel.deleteMany({ nom: /E2E/ });
    await app.close();
  });

  // ── Route racine ─────────────────────────────────────────────────────────
  describe('GET /', () => {
    it('retourne 200 Hello World!', () => {
      return request(app.getHttpServer())
        .get('/')
        .expect(200)
        .expect('Hello World!');
    });
  });

  // ── Auth ─────────────────────────────────────────────────────────────────
  describe('POST /api/v1/auth/login', () => {
    it('retourne 401 si les identifiants Keycloak sont invalides', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'bad@test.ci', password: 'wrong' })
        .expect(401);
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    it('retourne 401 avec un refresh token invalide', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refresh_token: 'invalid-token' })
        .expect(401);
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('retourne 401 sans token JWT', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .send({ refresh_token: 'dummy' })
        .expect(401);
    });

    it('retourne 204 avec un token JWT valide', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${token}`)
        .send({ refresh_token: 'dummy-token' })
        .expect(204);
    });
  });

  describe('POST /api/v1/auth/mfa/verify', () => {
    it('retourne 401 sans token', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/mfa/verify')
        .send({ totp_code: '123456' })
        .expect(401);
    });

    it('retourne 200 avec un token DIRECTEUR + MFA vérifié', async () => {
      const userId = new Types.ObjectId().toHexString();
      await userModel.create({
        _id: userId,
        email: 'mfa-directeur@e2e.test',
        passwordHash: 'hash',
        roles: ['DIRECTEUR'],
        ecoleId: ecoleId.toHexString(),
        mfaSecret: 'mfa-secret-e2e',
        mfaEnabled: true,
      });
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        userId,
        mfaVerified: true,
      });
      return request(app.getHttpServer())
        .post('/api/v1/auth/mfa/verify')
        .set('Authorization', `Bearer ${token}`)
        .send({ totp_code: '123456', user_id: userId })
        .expect(200);
    });
  });

  // ── Élèves ────────────────────────────────────────────────────────────────
  describe('GET /api/v1/eleves', () => {
    it('retourne 401 sans authentification', () => {
      return request(app.getHttpServer())
        .get(`/api/v1/eleves?ecoleId=${ecoleId}`)
        .expect(401);
    });

    it('retourne 403 si MFA non vérifié pour DIRECTEUR', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: false,
      });
      return request(app.getHttpServer())
        .get(`/api/v1/eleves?ecoleId=${ecoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('retourne 200 avec liste vide pour DIRECTEUR + MFA', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves?ecoleId=${ecoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  describe('POST /api/v1/eleves', () => {
    it('retourne 201 et crée un élève (DIRECTEUR)', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .post('/api/v1/eleves')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: ecoleId.toHexString(),
          prenom: 'Awa',
          nom: 'Diallo',
          dateNaissance: '2020-05-01',
          genre: 'Fille',
        })
        .expect(201);

      expect(res.body.prenom).toBe('Awa');
      expect(res.body.actif).toBe(true);
    });

    it('retourne 403 si PARENT tente de créer', () => {
      const token = makeToken(jwtService, ['PARENT'], { mfaVerified: true });
      return request(app.getHttpServer())
        .post('/api/v1/eleves')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: ecoleId.toHexString(),
          prenom: 'Test',
          nom: 'Test',
          dateNaissance: '2021-01-01',
          genre: 'Garçon',
        })
        .expect(403);
    });
  });

  describe('GET /api/v1/eleves/:id', () => {
    it("retourne 404 si l'élève n'existe pas", () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .get(`/api/v1/eleves/${new Types.ObjectId()}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(404);
    });

    it("retourne 200 et l'élève pour DIRECTEUR", async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const createRes = await request(app.getHttpServer())
        .post('/api/v1/eleves')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: ecoleId.toHexString(),
          prenom: 'Moussa',
          nom: 'Keita',
          dateNaissance: '2021-03-15',
          genre: 'Garçon',
        })
        .expect(201);

      const id = createRes.body._id as string;
      const getRes = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${id}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(getRes.body.prenom).toBe('Moussa');
    });

    it('retourne 403 si PARENT accède à un élève non lié', async () => {
      const dirToken = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
      });
      const parentId = new Types.ObjectId().toHexString();
      const parentToken = makeToken(jwtService, ['PARENT'], {
        userId: parentId,
        mfaVerified: true,
      });

      const createRes = await request(app.getHttpServer())
        .post('/api/v1/eleves')
        .set('Authorization', `Bearer ${dirToken}`)
        .send({
          ecoleId: ecoleId.toHexString(),
          prenom: 'Fatou',
          nom: 'Traore',
          dateNaissance: '2020-08-20',
          genre: 'Fille',
        })
        .expect(201);

      return request(app.getHttpServer())
        .get(`/api/v1/eleves/${createRes.body._id as string}`)
        .set('Authorization', `Bearer ${parentToken}`)
        .expect(403);
    });
  });

  describe('PUT /api/v1/eleves/:id', () => {
    it("retourne 200 et met à jour l'élève (DIRECTEUR)", async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
      });
      const createRes = await request(app.getHttpServer())
        .post('/api/v1/eleves')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: ecoleId.toHexString(),
          prenom: 'Ibrahim',
          nom: 'Coulibaly',
          dateNaissance: '2019-11-10',
          genre: 'Garçon',
        })
        .expect(201);

      const id = createRes.body._id as string;
      const putRes = await request(app.getHttpServer())
        .put(`/api/v1/eleves/${id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ prenom: 'Ibou' })
        .expect(200);

      expect(putRes.body.prenom).toBe('Ibou');
    });

    it("retourne 404 si l'élève n'existe pas", () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .put(`/api/v1/eleves/${new Types.ObjectId()}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ prenom: 'Test' })
        .expect(404);
    });
  });

  describe('DELETE /api/v1/eleves/:id', () => {
    it("retourne 204 et archive l'élève (DIRECTEUR)", async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const createRes = await request(app.getHttpServer())
        .post('/api/v1/eleves')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: ecoleId.toHexString(),
          prenom: 'Salif',
          nom: 'Dembele',
          dateNaissance: '2020-02-28',
          genre: 'Garçon',
        })
        .expect(201);

      const id = createRes.body._id as string;
      await request(app.getHttpServer())
        .delete(`/api/v1/eleves/${id}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(204);

      // L'élève archivé ne doit pas apparaître dans la liste (actif=false)
      const listRes = await request(app.getHttpServer())
        .get(`/api/v1/eleves?ecoleId=${ecoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      const archived = (listRes.body as Array<{ _id: string }>).find(
        (e) => e._id === id,
      );
      expect(archived).toBeUndefined();
    });

    it("retourne 404 si l'élève n'existe pas", () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .delete(`/api/v1/eleves/${new Types.ObjectId()}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(404);
    });

    it("retourne 403 si PARENT tente d'archiver", () => {
      const token = makeToken(jwtService, ['PARENT'], { mfaVerified: true });
      return request(app.getHttpServer())
        .delete(`/api/v1/eleves/${new Types.ObjectId()}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });
  });

  // ── PARENT : filtre par parentIds ─────────────────────────────────────────
  describe('Filtre PARENT', () => {
    it('PARENT ne voit que ses propres enfants', async () => {
      const parentId = new Types.ObjectId();
      const ecole2 = new Types.ObjectId();
      const parentToken = makeToken(jwtService, ['PARENT'], {
        userId: parentId.toHexString(),
        mfaVerified: true,
        ecoleId: ecole2.toHexString(),
      });

      await eleveModel.create({
        ecoleId: ecole2,
        prenom: 'Enfant1',
        nom: 'Test',
        dateNaissance: new Date('2021-01-01'),
        genre: 'Fille',
        parentIds: [parentId],
        actif: true,
      });
      await eleveModel.create({
        ecoleId: ecole2,
        prenom: 'Enfant2',
        nom: 'Test',
        dateNaissance: new Date('2021-06-01'),
        genre: 'Garçon',
        parentIds: [],
        actif: true,
      });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves?ecoleId=${ecole2}`)
        .set('Authorization', `Bearer ${parentToken}`)
        .expect(200);

      const list = res.body as Array<{ prenom: string }>;
      expect(list.length).toBe(1);
      expect(list[0].prenom).toBe('Enfant1');

      await eleveModel.deleteMany({ ecoleId: ecole2 });
    });
  });

  // ── Photo upload ──────────────────────────────────────────────────────────
  describe('POST /api/v1/eleves/:id/photo', () => {
    it('retourne 401 sans authentification', () => {
      return request(app.getHttpServer())
        .post(`/api/v1/eleves/${new Types.ObjectId()}/photo`)
        .attach('photo', Buffer.from('fake-image'), {
          filename: 'test.jpg',
          contentType: 'image/jpeg',
        })
        .expect(401);
    });

    it('retourne 400 si aucun fichier fourni', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .post(`/api/v1/eleves/${new Types.ObjectId()}/photo`)
        .set('Authorization', `Bearer ${token}`)
        .expect(400);
    });

    it('retourne 400 si le format de fichier est invalide (PDF)', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .post(`/api/v1/eleves/${new Types.ObjectId()}/photo`)
        .set('Authorization', `Bearer ${token}`)
        .attach('photo', Buffer.from('fake-pdf'), {
          filename: 'test.pdf',
          contentType: 'application/pdf',
        })
        .expect(400);
    });

    it("retourne 404 si l'élève n'existe pas", async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .post(`/api/v1/eleves/${new Types.ObjectId()}/photo`)
        .set('Authorization', `Bearer ${token}`)
        .attach('photo', Buffer.from('fake-image'), {
          filename: 'photo.jpg',
          contentType: 'image/jpeg',
        })
        .expect(404);
    });

    it("retourne 200 et l'URL de la photo pour un élève existant (DIRECTEUR)", async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const createRes = await request(app.getHttpServer())
        .post('/api/v1/eleves')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: ecoleId.toHexString(),
          prenom: 'Photo',
          nom: 'Test',
          dateNaissance: '2020-01-01',
          genre: 'Fille',
        })
        .expect(201);

      const id = createRes.body._id as string;
      await request(app.getHttpServer())
        .post('/api/v1/consentements')
        .set('Authorization', `Bearer ${token}`)
        .send({ eleveId: id, accord: true })
        .expect(201);

      const uploadRes = await request(app.getHttpServer())
        .post(`/api/v1/eleves/${id}/photo`)
        .set('Authorization', `Bearer ${token}`)
        .attach('photo', Buffer.from('fake-image-data'), {
          filename: 'photo.jpg',
          contentType: 'image/jpeg',
        })
        .expect(201);

      expect(uploadRes.body.photoUrl).toBeTruthy();
    });

    it("retourne 403 si PARENT tente d'uploader", () => {
      const token = makeToken(jwtService, ['PARENT'], { mfaVerified: true });
      return request(app.getHttpServer())
        .post(`/api/v1/eleves/${new Types.ObjectId()}/photo`)
        .set('Authorization', `Bearer ${token}`)
        .attach('photo', Buffer.from('fake'), {
          filename: 'photo.jpg',
          contentType: 'image/jpeg',
        })
        .expect(403);
    });
  });

  // ── Élève avec photoMinioPath ─────────────────────────────────────────────
  describe('GET /api/v1/eleves/:id — avec photo', () => {
    it("retourne l'URL signée quand l'élève a une photo", async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });

      // Créer un élève avec photoMinioPath directement en base
      const eleveDoc = await eleveModel.create({
        ecoleId,
        prenom: 'AvecPhoto',
        nom: 'Test',
        dateNaissance: new Date('2020-06-15'),
        genre: 'Garçon',
        photoMinioPath: 'ecole1/eleve1/photo.jpg',
        consentementImage: { accord: true, dateSignature: new Date(), dateRetrait: null },
        actif: true,
      });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveDoc._id.toString()}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.photoUrl).toBe('https://minio.test/photo.jpg');
    });
  });

  // ── MFA invalide ──────────────────────────────────────────────────────────
  describe('POST /api/v1/auth/mfa/verify — code mocké', () => {
    it('retourne 200 quand le mock TOTP accepte le code', async () => {
      const userId = new Types.ObjectId().toHexString();
      await userModel.create({
        _id: userId,
        email: 'mfa-mock@e2e.test',
        passwordHash: 'hash',
        roles: ['DIRECTEUR'],
        ecoleId: ecoleId.toHexString(),
        mfaSecret: 'mfa-secret-e2e',
        mfaEnabled: true,
      });
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        userId,
        mfaVerified: true,
      });

      const otplibMock = require('otplib');

      otplibMock.verifySync.mockReturnValueOnce({ valid: true, delta: 0 });

      return request(app.getHttpServer())
        .post('/api/v1/auth/mfa/verify')
        .set('Authorization', `Bearer ${token}`)
        .send({ totp_code: '000000', user_id: userId })
        .expect(200);
    });
  });

  // ── Auth logout sans refresh token ────────────────────────────────────────
  describe('POST /api/v1/auth/logout — sans refresh token', () => {
    it('retourne 204 même sans refresh_token (déconnexion locale)', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${token}`)
        .send({})
        .expect(204);
    });
  });

  // ── JwtStrategy — branches spéciales ─────────────────────────────────────
  describe('JwtStrategy — branches', () => {
    it("retourne 401 si le JWT n'a pas de sub (payload invalide)", async () => {
      // Signer un token sans le champ sub
      const tokenWithoutSub = jwtService.sign(
        {
          email: 'test@test.ci',
          realm_access: { roles: ['DIRECTEUR'] },
          mfa_verified: true,
        },
        { secret: JWT_SECRET },
      );
      return request(app.getHttpServer())
        .get(`/api/v1/eleves?ecoleId=${ecoleId}`)
        .set('Authorization', `Bearer ${tokenWithoutSub}`)
        .expect(401);
    });

    it("retourne 200 si le JWT n'a pas realm_access (rôles vides → 403)", async () => {
      const tokenNoRoles = jwtService.sign(
        {
          sub: new Types.ObjectId().toHexString(),
          email: 'test@test.ci',
          token_use: TOKEN_USE_ACCESS,
          mfa_verified: true,
        },
        { secret: JWT_SECRET },
      );
      // Pas de roles → MfaGuard passe (pas de rôle sensible) → RolesGuard : pas de rôle requis manquant
      // Mais DIRECTEUR role est requis pour /eleves → 403
      return request(app.getHttpServer())
        .get(`/api/v1/eleves?ecoleId=${ecoleId}`)
        .set('Authorization', `Bearer ${tokenNoRoles}`)
        .expect(403);
    });

    it("retourne 200 si le JWT n'a pas mfa_verified (mfa_verified = false → 403 si rôle sensible)", async () => {
      const tokenNoMfa = jwtService.sign(
        {
          sub: new Types.ObjectId().toHexString(),
          email: 'test@test.ci',
          token_use: TOKEN_USE_ACCESS,
          realm_access: { roles: ['DIRECTEUR'] },
          // pas de mfa_verified → false par défaut
        },
        { secret: JWT_SECRET },
      );
      return request(app.getHttpServer())
        .get(`/api/v1/eleves?ecoleId=${ecoleId}`)
        .set('Authorization', `Bearer ${tokenNoMfa}`)
        .expect(403);
    });
  });

  // ── ElevesService — branches ──────────────────────────────────────────────
  describe('ElevesService — branches', () => {
    it('crée un élève avec sectionId (branche ternaire sectionId)', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const section = await sectionModel.create({
        ecoleId,
        nom: 'MS E2E Section',
        niveau: NiveauSection.MS,
        anneeScol: '2025-2026',
      });
      const sectionId = section._id.toString();
      const res = await request(app.getHttpServer())
        .post('/api/v1/eleves')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: ecoleId.toHexString(),
          prenom: 'AvecSection',
          nom: 'Test',
          dateNaissance: '2021-02-14',
          genre: 'Fille',
          sectionId,
        })
        .expect(201);
      expect(res.body.sectionId).toBeTruthy();
    });

    it('GET /eleves retourne les élèves sans photo (photoUrl null)', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves?ecoleId=${ecoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      // Des élèves sans photo doivent avoir photoUrl null
      const sansPhoto = (res.body as Array<{ photoUrl: string | null }>).filter(
        (e) => e.photoUrl === null,
      );
      expect(sansPhoto.length).toBeGreaterThan(0);
    });
  });

  // ── RolesGuard — branches ─────────────────────────────────────────────────
  describe('RolesGuard — branches', () => {
    it('retourne 200 sur une route sans @Roles (GET /)', () => {
      return request(app.getHttpServer()).get('/').expect(200);
    });
  });

  // ── AuthService méthodes directes ─────────────────────────────────────────
  describe('AuthService', () => {
    it('generateTotpSecret retourne un secret et une URL otpauth', () => {
      const authService = app.get<AuthService>(AuthService);
      const result = authService.generateTotpSecret();
      expect(result.secret).toBeTruthy();
      expect(result.otpauthUrl).toContain('otpauth://totp/');
    });
  });

  // ── Santé / PAI ──────────────────────────────────────────────────────────
  describe('Santé/PAI', () => {
    let eleveId: string;

    beforeEach(async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .post('/api/v1/eleves')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: ecoleId.toHexString(),
          prenom: 'Santé',
          nom: 'Test',
          dateNaissance: '2020-01-01',
          genre: 'Garçon',
        })
        .expect(201);
      eleveId = res.body._id as string;
    });

    it('GET 403 — PARENT ne peut pas accéder à la santé', () => {
      const token = makeToken(jwtService, ['PARENT'], { mfaVerified: true });
      return request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveId}/sante`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('GET 403 — ATSEM ne peut pas accéder à la santé', () => {
      const token = makeToken(jwtService, ['ATSEM'], { mfaVerified: true });
      return request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveId}/sante`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('GET 200 — DIRECTEUR peut lire la santé (vide si non renseigné)', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveId}/sante`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      // NestJS sérialise null en body vide ({})
      expect(
        res.body === null || Object.keys(res.body as object).length === 0,
      ).toBe(true);
    });

    it('GET 200 — DIRECTEUR peut lire la santé', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveId}/sante`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    });

    it('PUT 403 — ENSEIGNANT ne peut pas modifier la santé', () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
      });
      return request(app.getHttpServer())
        .put(`/api/v1/eleves/${eleveId}/sante`)
        .set('Authorization', `Bearer ${token}`)
        .send({ allergies: 'arachides' })
        .expect(403);
    });

    it('PUT 200 — DIRECTEUR peut modifier la santé', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .put(`/api/v1/eleves/${eleveId}/sante`)
        .set('Authorization', `Bearer ${token}`)
        .send({ allergies: 'arachides', traitements: 'ventoline' })
        .expect(200);
      expect(res.body.allergies).toBe('arachides');
      expect(res.body.traitements).toBe('ventoline');
    });

    it('GET après PUT — DIRECTEUR lit les données déchiffrées', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      await request(app.getHttpServer())
        .put(`/api/v1/eleves/${eleveId}/sante`)
        .set('Authorization', `Bearer ${token}`)
        .send({ allergies: 'noix', medecinContact: 'Dr Koné' })
        .expect(200);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveId}/sante`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.allergies).toBe('noix');
      expect(res.body.medecinContact).toBe('Dr Koné');
      expect(res.body.pathologies).toBeNull();
    });

    it('PUT 404 — élève inexistant', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .put(`/api/v1/eleves/${new Types.ObjectId()}/sante`)
        .set('Authorization', `Bearer ${token}`)
        .send({ allergies: 'test' })
        .expect(404);
    });

    it('GET 401 — sans token', () => {
      return request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveId}/sante`)
        .expect(401);
    });
  });

  // ── Famille / Responsables légaux ─────────────────────────────────────────
  describe('Famille', () => {
    let eleveId: string;
    let parentId: Types.ObjectId;

    beforeEach(async () => {
      parentId = new Types.ObjectId();
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .post('/api/v1/eleves')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: ecoleId.toHexString(),
          prenom: 'Famille',
          nom: 'Test',
          dateNaissance: '2020-01-01',
          genre: 'Fille',
        })
        .expect(201);
      eleveId = res.body._id as string;
      await eleveModel.updateOne(
        { _id: eleveId },
        { $set: { parentIds: [parentId] } },
      );
    });

    it('GET 403 — ENSEIGNANT ne lit pas les responsables légaux complets', () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
      });
      return request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveId}/famille`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('GET 200 — PARENT peut lire la famille', () => {
      const token = makeToken(jwtService, ['PARENT'], {
        userId: parentId.toHexString(),
        mfaVerified: true,
      });
      return request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveId}/famille`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    });

    it('GET 200 — DIRECTEUR lit la liste vide', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveId}/famille`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body).toHaveLength(0);
    });

    it('PUT 200 — DIRECTEUR enregistre des responsables', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .put(`/api/v1/eleves/${eleveId}/famille`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          responsablesLegaux: [
            {
              type: 'mere',
              prenom: 'Fatoumata',
              nom: 'Diallo',
              autoriteParentale: true,
            },
          ],
        })
        .expect(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].prenom).toBe('Fatoumata');
    });

    it('GET après PUT — situationFamiliale est déchiffrée', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      await request(app.getHttpServer())
        .put(`/api/v1/eleves/${eleveId}/famille`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          responsablesLegaux: [
            {
              type: 'pere',
              prenom: 'Ibrahima',
              nom: 'Coulibaly',
              situationFamiliale: 'marié',
              autoriteParentale: true,
            },
          ],
        })
        .expect(200);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveId}/famille`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body[0].situationFamiliale).toBe('marié');
      expect(res.body[0].prenom).toBe('Ibrahima');
    });

    it('PUT 400 — type de responsable invalide', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .put(`/api/v1/eleves/${eleveId}/famille`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          responsablesLegaux: [
            {
              type: 'inconnu',
              prenom: 'Test',
              nom: 'Test',
            },
          ],
        })
        .expect(400);
    });

    it('PUT 404 — élève inexistant', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .put(`/api/v1/eleves/${new Types.ObjectId()}/famille`)
        .set('Authorization', `Bearer ${token}`)
        .send({ responsablesLegaux: [] })
        .expect(404);
    });
  });

  // ── Consentements image ───────────────────────────────────────────────────
  describe('Consentements', () => {
    let eleveId: string;
    const consentParentId = new Types.ObjectId();

    beforeEach(async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .post('/api/v1/eleves')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: ecoleId.toHexString(),
          prenom: 'Consent',
          nom: 'Test',
          dateNaissance: '2020-01-01',
          genre: 'Garçon',
        })
        .expect(201);
      eleveId = res.body._id as string;
      await eleveModel.findByIdAndUpdate(eleveId, {
        parentIds: [consentParentId],
      });
    });

    it('GET 401 — sans token', () => {
      return request(app.getHttpServer())
        .get(`/api/v1/consentements/${eleveId}`)
        .expect(401);
    });

    it('GET 403 — ATSEM sans section ne peut pas lire le consentement', async () => {
      // La résolution du périmètre pédagogique exige une école existante.
      await schoolModel.create({
        _id: ecoleId, nom: 'E2E Consentements', slug: 'e2e-consentements',
        ville: 'Abidjan', adminEmail: 'consentements@e2e.test', anneeScolaireActive: '2026-2027',
      });
      const token = makeToken(jwtService, ['ATSEM'], { mfaVerified: true });
      return request(app.getHttpServer())
        .get(`/api/v1/consentements/${eleveId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('GET 200 — DIRECTEUR peut lire le consentement (vide si absent)', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/consentements/${eleveId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(
        res.body === null || Object.keys(res.body as object).length === 0,
      ).toBe(true);
    });

    it('POST 201 — DIRECTEUR crée un consentement', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .post('/api/v1/consentements')
        .set('Authorization', `Bearer ${token}`)
        .send({ eleveId, accord: true })
        .expect(201);
      expect(res.body.actif).toBe(true);
      expect(res.body.dateRetrait).toBeNull();
    });

    it("POST 201 — un nouvel accord droit à l'image actualise le registre", async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      await request(app.getHttpServer())
        .post('/api/v1/consentements')
        .set('Authorization', `Bearer ${token}`)
        .send({ eleveId, accord: true })
        .expect(201);

      return request(app.getHttpServer())
        .post('/api/v1/consentements')
        .set('Authorization', `Bearer ${token}`)
        .send({ eleveId, accord: true })
        .expect(201);
    });

    it('POST 403 — PARENT ne peut pas créer un consentement', () => {
      const token = makeToken(jwtService, ['PARENT'], {
        mfaVerified: true,
        userId: consentParentId.toHexString(),
      });
      return request(app.getHttpServer())
        .post('/api/v1/consentements')
        .set('Authorization', `Bearer ${token}`)
        .send({ eleveId, accord: true })
        .expect(403);
    });

    it('DELETE 200 — DIRECTEUR révoque le consentement et supprime la photo', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      await request(app.getHttpServer())
        .post('/api/v1/consentements')
        .set('Authorization', `Bearer ${token}`)
        .send({ eleveId, accord: true })
        .expect(201);

      const res = await request(app.getHttpServer())
        .delete(`/api/v1/consentements/${eleveId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.dateRetrait).toBeTruthy();
    });

    it('DELETE 400 — pas de consentement actif à révoquer', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .delete(`/api/v1/consentements/${eleveId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(400);
    });

    it('DELETE 403 — ENSEIGNANT ne peut pas révoquer', () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
      });
      return request(app.getHttpServer())
        .delete(`/api/v1/consentements/${eleveId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('DELETE 404 — élève inexistant', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .delete(`/api/v1/consentements/${new Types.ObjectId()}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(404);
    });
  });

  // ── Logs d'accès ──────────────────────────────────────────────────────────
  describe("Logs d'accès", () => {
    it('GET 401 — sans token', () => {
      return request(app.getHttpServer())
        .get(`/api/v1/logs/${ecoleId}`)
        .expect(401);
    });

    it('GET 403 — ENSEIGNANT ne peut pas lire les logs', () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
      });
      return request(app.getHttpServer())
        .get(`/api/v1/logs/${ecoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('GET 403 — PARENT ne peut pas lire les logs', () => {
      const token = makeToken(jwtService, ['PARENT'], { mfaVerified: true });
      return request(app.getHttpServer())
        .get(`/api/v1/logs/${ecoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('GET 200 — DIRECTEUR peut lire les logs', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/logs/${ecoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('items');
      expect(res.body).toHaveProperty('total');
      expect(res.body).toHaveProperty('page');
      expect(Array.isArray(res.body.items)).toBe(true);
    });

    it('GET 200 — ADMIN peut lire les logs', async () => {
      const token = makeToken(jwtService, ['ADMIN'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/logs/${ecoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('total');
    });

    it('GET 200 — DIRECTEUR peut accéder aux logs par user', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .get(`/api/v1/logs/${ecoleId}/user/some-user-id`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    });

    it('GET 200 — ADMIN peut lire les logs par user', async () => {
      const token = makeToken(jwtService, ['ADMIN'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/logs/${ecoleId}/user/some-user-id`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body.items)).toBe(true);
    });

    it('les accès aux données sensibles génèrent un log', async () => {
      const logEcoleId = new Types.ObjectId();
      const dirToken = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: logEcoleId.toHexString(),
      });
      const adminToken = makeToken(jwtService, ['ADMIN'], {
        mfaVerified: true,
        ecoleId: logEcoleId.toHexString(),
      });

      // Créer un élève
      const eleveRes = await request(app.getHttpServer())
        .post('/api/v1/eleves')
        .set('Authorization', `Bearer ${dirToken}`)
        .send({
          ecoleId: logEcoleId.toHexString(),
          prenom: 'LogTest',
          nom: 'Test',
          dateNaissance: '2020-01-01',
          genre: 'Fille',
        })
        .expect(201);
      const logEleveId = eleveRes.body._id as string;

      // Accéder à la santé (génère un log)
      await request(app.getHttpServer())
        .get(`/api/v1/eleves/${logEleveId}/sante`)
        .set('Authorization', `Bearer ${dirToken}`)
        .expect(200);

      // Attendre que le log soit persisté (fire-and-forget)
      await new Promise((r) => setTimeout(r, 200));

      const logsRes = await request(app.getHttpServer())
        .get(`/api/v1/logs/${logEcoleId.toHexString()}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const actions = (logsRes.body.items as Array<{ action: string }>).map(
        (l) => l.action,
      );
      expect(actions).toContain('ACCESS_SANTE');

      await eleveModel.deleteMany({ ecoleId: logEcoleId });
    });
  });

  // ── Isolation multi-tenant ────────────────────────────────────────────────
  describe('Isolation multi-tenant', () => {
    it("un DIRECTEUR d'une école ne voit pas les élèves d'une autre école", async () => {
      const ecoleA = new Types.ObjectId();
      const ecoleB = new Types.ObjectId();
      const tokenA = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: ecoleA.toHexString(),
      });

      // Créer un élève dans ecoleB directement en base
      await eleveModel.create({
        ecoleId: ecoleB,
        prenom: 'EcoleB',
        nom: 'Exclusif',
        dateNaissance: new Date('2020-01-01'),
        genre: 'Garçon',
        actif: true,
      });

      // Le DIRECTEUR de ecoleA ne doit pas voir les élèves de ecoleB
      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves?ecoleId=${ecoleA}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      const prenoms = (res.body as Array<{ prenom: string }>).map(
        (e) => e.prenom,
      );
      expect(prenoms).not.toContain('EcoleB');

      await eleveModel.deleteMany({ ecoleId: ecoleB });
    });

    it("la santé d'un élève sans données santé retourne un corps vide", async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });

      const e = await eleveModel.create({
        ecoleId,
        prenom: 'Autre',
        nom: 'Ecole',
        dateNaissance: new Date('2020-01-01'),
        genre: 'Garçon',
        actif: true,
      });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${e._id.toString()}/sante`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(
        res.body === null || Object.keys(res.body as object).length === 0,
      ).toBe(true);
      await eleveModel.deleteOne({ _id: e._id });
    });
  });

  // ── Présences ─────────────────────────────────────────────────────────────
  describe('Présences', () => {
    const presEcoleId = new Types.ObjectId();
    const presEleveId = new Types.ObjectId();
    const presEleveId2 = new Types.ObjectId();

    beforeAll(async () => {
      await eleveModel.create([
        {
          _id: presEleveId,
          ecoleId: presEcoleId,
          prenom: 'Presence',
          nom: 'Un',
          dateNaissance: new Date('2020-01-01'),
          genre: 'Fille',
          actif: true,
        },
        {
          _id: presEleveId2,
          ecoleId: presEcoleId,
          prenom: 'Presence',
          nom: 'Deux',
          dateNaissance: new Date('2020-02-01'),
          genre: 'Garçon',
          actif: true,
        },
      ]);
    });

    afterEach(async () => {
      await presenceModel.deleteMany({ ecoleId: presEcoleId });
    });

    it('GET /api/v1/presences retourne 401 sans token', () => {
      return request(app.getHttpServer())
        .get(`/api/v1/presences?ecoleId=${presEcoleId}&date=2026-01-15`)
        .expect(401);
    });

    it('GET /api/v1/presences retourne 403 pour PARENT', () => {
      const token = makeToken(jwtService, ['PARENT'], { mfaVerified: true });
      return request(app.getHttpServer())
        .get(`/api/v1/presences?ecoleId=${presEcoleId}&date=2026-01-15`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('GET /api/v1/presences retourne 200 et liste vide', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: presEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/presences?ecoleId=${presEcoleId}&date=2026-01-15`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /api/v1/presences/bulk crée des présences', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: presEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .post('/api/v1/presences/bulk')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: presEcoleId.toHexString(),
          date: '2026-01-15',
          presences: [
            {
              eleveId: presEleveId.toHexString(),
              statut: StatutPresence.PRESENT,
            },
            {
              eleveId: presEleveId2.toHexString(),
              statut: StatutPresence.ABSENT,
            },
          ],
        })
        .expect(200);
      expect(res.body).toHaveProperty('total', 2);
      expect(typeof res.body.upserted).toBe('number');
    });

    it('POST /api/v1/presences/bulk retourne 400 si date invalide', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: presEcoleId.toHexString(),
      });
      return request(app.getHttpServer())
        .post('/api/v1/presences/bulk')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: presEcoleId.toHexString(),
          date: 'pas-une-date',
          presences: [],
        })
        .expect(400);
    });

    it('GET /api/v1/presences/stats retourne 403 pour ENSEIGNANT', () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
      });
      return request(app.getHttpServer())
        .get(
          `/api/v1/presences/stats?ecoleId=${presEcoleId}&dateDebut=2026-01-01&dateFin=2026-01-31`,
        )
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('GET /api/v1/presences/stats retourne 200 pour DIRECTEUR', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: presEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(
          `/api/v1/presences/stats?ecoleId=${presEcoleId}&dateDebut=2026-01-01&dateFin=2026-01-31`,
        )
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('total');
      expect(res.body).toHaveProperty('dateDebut');
      expect(typeof res.body[StatutPresence.PRESENT]).toBe('number');
    });

    it('PUT /api/v1/presences/:id retourne 404 si présence inexistante', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: presEcoleId.toHexString(),
      });
      return request(app.getHttpServer())
        .put(`/api/v1/presences/${new Types.ObjectId().toHexString()}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ statut: StatutPresence.JUSTIFIE })
        .expect(404);
    });
  });

  // ── Acquis ────────────────────────────────────────────────────────────────
  describe('Acquis', () => {
    const acqEcoleId = new Types.ObjectId();
    const acqEleveId = new Types.ObjectId();

    beforeAll(async () => {
      await eleveModel.create({
        _id: acqEleveId,
        ecoleId: acqEcoleId,
        prenom: 'Acquis',
        nom: 'Test',
        dateNaissance: new Date('2020-03-01'),
        genre: 'Fille',
        actif: true,
      });
    });

    afterEach(async () => {
      await acquisModel.deleteMany({ ecoleId: acqEcoleId });
    });

    it('GET /api/v1/acquis/:eleveId retourne 401 sans token', () => {
      return request(app.getHttpServer())
        .get(`/api/v1/acquis/${acqEleveId}`)
        .expect(401);
    });

    it('GET /api/v1/acquis/:eleveId retourne 403 pour ATSEM', () => {
      const token = makeToken(jwtService, ['ATSEM'], { mfaVerified: true });
      return request(app.getHttpServer())
        .get(`/api/v1/acquis/${acqEleveId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('GET /api/v1/acquis/:eleveId retourne 200 et liste vide', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: acqEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/acquis/${acqEleveId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /api/v1/acquis crée un acquis', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: acqEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .post('/api/v1/acquis')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: acqEcoleId.toHexString(),
          eleveId: acqEleveId.toHexString(),
          competence: 'Reconnaître les lettres',
          domaine: 'Langage',
          niveau: NiveauMaitrise.EN_COURS,
          periode: '2026-2027-T1',
        })
        .expect(200);
      expect(res.body).toHaveProperty('niveau', NiveauMaitrise.EN_COURS);
    });

    it('POST /api/v1/acquis met à jour si même compétence + période', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: acqEcoleId.toHexString(),
      });
      const body = {
        ecoleId: acqEcoleId.toHexString(),
        eleveId: acqEleveId.toHexString(),
        competence: "Compter jusqu'à 10",
        niveau: NiveauMaitrise.NON_EVALUE,
        periode: '2026-2027-T1',
      };
      await request(app.getHttpServer())
        .post('/api/v1/acquis')
        .set('Authorization', `Bearer ${token}`)
        .send(body)
        .expect(200);
      const res2 = await request(app.getHttpServer())
        .post('/api/v1/acquis')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...body, niveau: NiveauMaitrise.ACQUIS })
        .expect(200);
      expect(res2.body.niveau).toBe(NiveauMaitrise.ACQUIS);
    });

    it('conserve séparément T3 et T1 à la rentrée, sans modifier la période historique', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        ecoleId: acqEcoleId.toHexString(),
      });
      const body = {
        ecoleId: acqEcoleId.toHexString(),
        eleveId: acqEleveId.toHexString(),
        competence: 'Lecture sans collision',
        niveau: NiveauMaitrise.EN_COURS,
      };
      await acquisModel.create({
        ...body,
        periode: '2026-S1',
        saisiPar: 'historique',
      });
      for (const periode of ['2025-2026-T3', '2026-2027-T1']) {
        await request(app.getHttpServer())
          .post('/api/v1/acquis')
          .set('Authorization', `Bearer ${token}`)
          .send({ ...body, periode })
          .expect(200);
      }
      const periodes = await acquisModel
        .find({ eleveId: acqEleveId, competence: body.competence })
        .distinct('periode');
      expect(periodes.sort()).toEqual(
        ['2025-2026-T3', '2026-2027-T1', '2026-S1'].sort(),
      );
      await request(app.getHttpServer())
        .post('/api/v1/acquis')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...body, periode: '2026-S1' })
        .expect(400);
      const historique = await request(app.getHttpServer())
        .get(`/api/v1/acquis/${acqEleveId}?periode=legacy`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(historique.body).toHaveLength(1);
      expect(historique.body[0].saisiPar).toBe('historique');
    });

    it('GET /api/v1/acquis/:eleveId/synthese retourne les totaux', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: acqEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/acquis/${acqEleveId}/synthese?periode=2026-2027-T1`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('total');
      expect(res.body).toHaveProperty('parDomaine');
    });
  });

  // ── Portfolio ─────────────────────────────────────────────────────────────
  describe('Portfolio', () => {
    const portEcoleId = new Types.ObjectId();
    const portEleveId = new Types.ObjectId();

    beforeAll(async () => {
      await eleveModel.create({
        _id: portEleveId,
        ecoleId: portEcoleId,
        prenom: 'Portfolio',
        nom: 'Test',
        dateNaissance: new Date('2020-04-01'),
        genre: 'Garçon',
        actif: true,
      });
    });

    afterEach(async () => {
      await portfolioModel.deleteMany({ ecoleId: portEcoleId });
    });

    it('GET /api/v1/portfolio/:eleveId retourne 401 sans token', () => {
      return request(app.getHttpServer())
        .get(`/api/v1/portfolio/${portEleveId}`)
        .expect(401);
    });

    it('GET /api/v1/portfolio/:eleveId retourne 200 et liste vide', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: portEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/portfolio/${portEleveId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /api/v1/portfolio crée un item avec un fichier image', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: portEcoleId.toHexString(),
      });
      await request(app.getHttpServer())
        .post('/api/v1/consentements')
        .set('Authorization', `Bearer ${token}`)
        .send({ eleveId: portEleveId.toHexString(), accord: true })
        .expect(201);

      const res = await request(app.getHttpServer())
        .post('/api/v1/portfolio')
        .set('Authorization', `Bearer ${token}`)
        .field('eleveId', portEleveId.toHexString())
        .field('ecoleId', portEcoleId.toHexString())
        .field('titre', 'Dessin du printemps')
        .field('typeFichier', TypeFichier.IMAGE)
        .attach('fichier', Buffer.from('fake-image-data'), {
          filename: 'dessin.jpg',
          contentType: 'image/jpeg',
        })
        .expect(201);
      expect(res.body).toHaveProperty('titre', 'Dessin du printemps');
    });

    it('POST /api/v1/portfolio retourne 400 pour un MIME non autorisé', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: portEcoleId.toHexString(),
      });
      return request(app.getHttpServer())
        .post('/api/v1/portfolio')
        .set('Authorization', `Bearer ${token}`)
        .field('eleveId', portEleveId.toHexString())
        .field('ecoleId', portEcoleId.toHexString())
        .field('titre', 'Fichier malveillant')
        .field('typeFichier', TypeFichier.DOCUMENT)
        .attach('fichier', Buffer.from('fake'), {
          filename: 'virus.exe',
          contentType: 'application/exe',
        })
        .expect(400);
    });

    it('DELETE /api/v1/portfolio/:id retourne 404 si item inexistant', () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
      });
      return request(app.getHttpServer())
        .delete(`/api/v1/portfolio/${new Types.ObjectId().toHexString()}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(404);
    });
  });

  // ── Export PDF ────────────────────────────────────────────────────────────
  describe('Export PDF', () => {
    it('GET /api/v1/eleves/:id/export retourne 401 sans token', async () => {
      const eleve = await eleveModel.create({
        ecoleId,
        prenom: 'Export',
        nom: 'Test',
        dateNaissance: new Date('2021-03-10'),
        genre: 'Fille',
        actif: true,
      });
      await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleve._id.toString()}/export`)
        .expect(401);
      await eleveModel.deleteOne({ _id: eleve._id });
    });

    it('GET /api/v1/eleves/:id/export retourne 403 pour ENSEIGNANT', async () => {
      const eleve = await eleveModel.create({
        ecoleId: new Types.ObjectId(),
        prenom: 'Export',
        nom: 'Test2',
        dateNaissance: new Date('2021-03-10'),
        genre: 'Garçon',
        actif: true,
      });
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
      });
      await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleve._id.toString()}/export`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      await eleveModel.deleteOne({ _id: eleve._id });
    });

    it('GET /api/v1/eleves/:id/export retourne 404 si élève inexistant', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .get(`/api/v1/eleves/${new Types.ObjectId().toHexString()}/export`)
        .set('Authorization', `Bearer ${token}`)
        .expect(404);
    });

    it('GET /api/v1/eleves/:id/export retourne un PDF valide pour DIRECTEUR', async () => {
      const eleve = await eleveModel.create({
        ecoleId,
        prenom: 'Aminata',
        nom: 'Diallo',
        dateNaissance: new Date('2021-01-15'),
        genre: 'Fille',
        actif: true,
      });
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleve._id.toString()}/export`)
        .set('Authorization', `Bearer ${token}`)
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(res.headers['content-type']).toContain('application/pdf');
      expect(res.body.toString('ascii', 0, 4)).toBe('%PDF');
      await eleveModel.deleteOne({ _id: eleve._id });
    });

    it('GET /api/v1/eleves/:id/export retourne un PDF valide pour PARENT', async () => {
      const parentId = new Types.ObjectId();
      const eleve = await eleveModel.create({
        ecoleId,
        prenom: 'Kofi',
        nom: 'Mensah',
        dateNaissance: new Date('2020-05-20'),
        genre: 'Garçon',
        actif: true,
        parentIds: [parentId],
      });
      const token = makeToken(jwtService, ['PARENT'], {
        userId: parentId.toHexString(),
        mfaVerified: true,
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleve._id.toString()}/export`)
        .set('Authorization', `Bearer ${token}`)
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(res.body.length).toBeGreaterThan(500);
      await eleveModel.deleteOne({ _id: eleve._id });
    });
  });

  // ── Messages ──────────────────────────────────────────────────────────────
  describe('Messages', () => {
    const msgEcoleId = new Types.ObjectId();
    const userA = new Types.ObjectId();
    const userB = new Types.ObjectId();

    beforeAll(async () => {
      await userModel.create([
        {
          _id: userA,
          email: 'user-a@e2e.test',
          passwordHash: 'hash',
          roles: ['ENSEIGNANT'],
          ecoleId: msgEcoleId.toHexString(),
          nom: 'User',
          prenom: 'A',
        },
        {
          _id: userB,
          email: 'user-b@e2e.test',
          passwordHash: 'hash',
          roles: ['PARENT'],
          ecoleId: msgEcoleId.toHexString(),
          nom: 'User',
          prenom: 'B',
        },
      ]);
    });

    afterEach(async () => {
      await messageModel.deleteMany({ ecoleId: msgEcoleId });
    });

    it('GET /api/v1/messages/inbox retourne 401 sans token', () => {
      return request(app.getHttpServer())
        .get(`/api/v1/messages/inbox?ecoleId=${msgEcoleId}`)
        .expect(401);
    });

    it('GET /api/v1/messages/inbox retourne 403 pour ADMIN', () => {
      const token = makeToken(jwtService, ['ADMIN'], { mfaVerified: true });
      return request(app.getHttpServer())
        .get(`/api/v1/messages/inbox?ecoleId=${msgEcoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('GET /api/v1/messages/inbox retourne une boîte vide', async () => {
      const token = makeToken(jwtService, ['PARENT'], {
        mfaVerified: true,
        userId: userA.toHexString(),
        ecoleId: msgEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/messages/inbox?ecoleId=${msgEcoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('items');
      expect(Array.isArray(res.body.items)).toBe(true);
    });

    it('POST /api/v1/messages envoie un message', async () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
        userId: userA.toHexString(),
        ecoleId: msgEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: msgEcoleId.toHexString(),
          destinataireId: userB.toHexString(),
          sujet: 'Réunion parents',
          corps: 'Bonjour, réunion vendredi à 17h.',
        })
        .expect(201);
      expect(res.body).toHaveProperty('sujet', 'Réunion parents');
      // corps déchiffré dans la réponse
      expect(res.body.corps).toBe('Bonjour, réunion vendredi à 17h.');
    });

    it('POST /api/v1/messages retourne 400 si corps manquant', () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
        userId: userA.toHexString(),
        ecoleId: msgEcoleId.toHexString(),
      });
      return request(app.getHttpServer())
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: msgEcoleId.toHexString(),
          destinataireId: userB.toHexString(),
          sujet: 'Test',
        })
        .expect(400);
    });

    it('GET /api/v1/messages/:id retourne 403 si tiers', async () => {
      const tokenA = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
        userId: userA.toHexString(),
        ecoleId: msgEcoleId.toHexString(),
      });
      const tokenC = makeToken(jwtService, ['PARENT'], {
        mfaVerified: true,
        userId: new Types.ObjectId().toHexString(),
        ecoleId: msgEcoleId.toHexString(),
      });
      // Envoyer un message
      const sent = await request(app.getHttpServer())
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          ecoleId: msgEcoleId.toHexString(),
          destinataireId: userB.toHexString(),
          sujet: 'Test',
          corps: 'contenu',
        })
        .expect(201);
      // Un tiers ne peut pas le lire
      await request(app.getHttpServer())
        .get(`/api/v1/messages/${sent.body._id as string}`)
        .set('Authorization', `Bearer ${tokenC}`)
        .expect(403);
    });

    it('PATCH /:id/lu marque le message comme lu', async () => {
      const tokenA = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
        userId: userA.toHexString(),
        ecoleId: msgEcoleId.toHexString(),
      });
      const tokenB = makeToken(jwtService, ['PARENT'], {
        mfaVerified: true,
        userId: userB.toHexString(),
        ecoleId: msgEcoleId.toHexString(),
      });
      const sent = await request(app.getHttpServer())
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          ecoleId: msgEcoleId.toHexString(),
          destinataireId: userB.toHexString(),
          sujet: 'Lu',
          corps: 'contenu',
        })
        .expect(201);
      await request(app.getHttpServer())
        .patch(`/api/v1/messages/${sent.body._id as string}/lu`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);
    });

    it('DELETE /:id supprime le message', async () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
        userId: userA.toHexString(),
        ecoleId: msgEcoleId.toHexString(),
      });
      const sent = await request(app.getHttpServer())
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: msgEcoleId.toHexString(),
          destinataireId: userB.toHexString(),
          sujet: 'Del',
          corps: 'contenu',
        })
        .expect(201);
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/messages/${sent.body._id as string}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.message).toBe('Message supprimé');
    });

    it('GET /non-lus retourne le compteur', async () => {
      const token = makeToken(jwtService, ['PARENT'], {
        mfaVerified: true,
        userId: userA.toHexString(),
        ecoleId: msgEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/messages/non-lus?ecoleId=${msgEcoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('nonLus');
      expect(typeof (res.body as { nonLus: number }).nonLus).toBe('number');
    });
  });

  // ── Notifications ─────────────────────────────────────────────────────────
  describe('Notifications', () => {
    const notifEcoleId = new Types.ObjectId();

    afterEach(async () => {
      await notifModel.deleteMany({ ecoleId: notifEcoleId });
      await notifSettingsModel.deleteMany({ ecoleId: notifEcoleId });
    });

    it('GET /api/v1/notifications retourne 401 sans token', () => {
      return request(app.getHttpServer())
        .get(`/api/v1/notifications?ecoleId=${notifEcoleId}`)
        .expect(401);
    });

    it('GET /api/v1/notifications retourne 200 avec liste vide', async () => {
      const token = makeToken(jwtService, ['PARENT'], {
        mfaVerified: true,
        ecoleId: notifEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/notifications?ecoleId=${notifEcoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('items');
      expect(Array.isArray(res.body.items)).toBe(true);
    });

    it('GET /non-lues retourne un nombre', async () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
        ecoleId: notifEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/notifications/non-lues?ecoleId=${notifEcoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('nonLues');
      expect(typeof (res.body as { nonLues: number }).nonLues).toBe('number');
    });

    it('PATCH /lue-tout retourne updated', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: notifEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/notifications/lue-tout?ecoleId=${notifEcoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('updated');
    });

    it('GET /settings retourne les préférences par défaut', async () => {
      const token = makeToken(jwtService, ['PARENT'], {
        mfaVerified: true,
        ecoleId: notifEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/notifications/settings?ecoleId=${notifEcoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toMatchObject({
        presence: true,
        absence: true,
        photo: true,
        message: true,
        evenement: true,
        devoir: true,
      });
    });

    it('PATCH /settings applique immédiatement une préférence', async () => {
      const token = makeToken(jwtService, ['PARENT'], {
        mfaVerified: true,
        ecoleId: notifEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/notifications/settings?ecoleId=${notifEcoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ photo: false })
        .expect(200);
      expect(res.body.photo).toBe(false);
    });
  });

  // ── RGPD ──────────────────────────────────────────────────────────────────
  describe('RGPD', () => {
    it('GET /api/v1/rgpd/registre retourne 403 pour DIRECTEUR', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      return request(app.getHttpServer())
        .get('/api/v1/rgpd/registre')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('GET /api/v1/rgpd/registre retourne le registre Art.30 pour ADMIN', async () => {
      const token = makeToken(jwtService, ['ADMIN'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .get('/api/v1/rgpd/registre')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('traitements');
      expect(Array.isArray(res.body.traitements)).toBe(true);
      expect(res.body.traitements.length).toBeGreaterThan(0);
    });

    it('GET /api/v1/rgpd/export/:id retourne 401 sans token', async () => {
      const eleve = await eleveModel.create({
        ecoleId: new Types.ObjectId(),
        prenom: 'RGPD',
        nom: 'Test',
        dateNaissance: new Date('2021-01-01'),
        genre: 'Fille',
        actif: true,
      });
      await request(app.getHttpServer())
        .get(`/api/v1/rgpd/export/${eleve._id.toString()}`)
        .expect(401);
      await eleveModel.deleteOne({ _id: eleve._id });
    });

    it('GET /api/v1/rgpd/export/:id retourne 403 pour ENSEIGNANT', async () => {
      const eleve = await eleveModel.create({
        ecoleId: new Types.ObjectId(),
        prenom: 'RGPD',
        nom: 'Test2',
        dateNaissance: new Date('2021-01-01'),
        genre: 'Garçon',
        actif: true,
      });
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
      });
      await request(app.getHttpServer())
        .get(`/api/v1/rgpd/export/${eleve._id.toString()}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      await eleveModel.deleteOne({ _id: eleve._id });
    });

    it('GET /api/v1/rgpd/export/:id retourne le dossier complet pour DIRECTEUR', async () => {
      const eleve = await eleveModel.create({
        ecoleId,
        prenom: 'Export',
        nom: 'Complet',
        dateNaissance: new Date('2021-06-01'),
        genre: 'Fille',
        actif: true,
      });
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/rgpd/export/${eleve._id.toString()}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('eleve');
      expect(res.body).toHaveProperty('presences');
      expect(res.body).toHaveProperty('acquis');
      expect(res.body).toHaveProperty('exportDate');
      await eleveModel.deleteOne({ _id: eleve._id });
    });

    it("DELETE /api/v1/rgpd/effacement/:id anonymise l'élève", async () => {
      const eleve = await eleveModel.create({
        ecoleId,
        prenom: 'AEffacer',
        nom: 'Dossier',
        dateNaissance: new Date('2020-01-01'),
        genre: 'Garçon',
        actif: false,
      });
      const token = makeToken(jwtService, ['DIRECTEUR'], { mfaVerified: true });
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/rgpd/effacement/${eleve._id.toString()}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.message).toContain('Art. 17 RGPD');
      // Vérifier que l'élève est anonymisé
      const updated = await eleveModel.findById(eleve._id).lean().exec();
      expect(updated?.prenom).toBe('ANONYMISÉ');
      await eleveModel.deleteOne({ _id: eleve._id });
    });

    it("POST /api/v1/rgpd/opposition enregistre l'opposition pour PARENT", async () => {
      const parentId = new Types.ObjectId();
      const eleve = await eleveModel.create({
        ecoleId,
        prenom: 'Opposition',
        nom: 'Test',
        dateNaissance: new Date('2021-01-01'),
        genre: 'Fille',
        parentIds: [parentId],
        actif: true,
      });
      const token = makeToken(jwtService, ['PARENT'], {
        mfaVerified: true,
        userId: parentId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .post('/api/v1/rgpd/opposition')
        .set('Authorization', `Bearer ${token}`)
        .send({
          eleveId: eleve._id.toString(),
          module: 'sante',
          motif: 'Vie privée',
        })
        .expect(200);
      expect(res.body.module).toBe('sante');
      await eleveModel.deleteOne({ _id: eleve._id });
    });
  });

  // ── Sections ──────────────────────────────────────────────────────────────
  describe('Sections', () => {
    const secEcoleId = new Types.ObjectId();

    beforeAll(async () => {
      await schoolModel.create({
        _id: secEcoleId,
        nom: 'E2E Sections',
        ville: 'Abidjan',
        pays: 'CI',
        typeEtablissement: 'prescolaire',
        adminEmail: 'sections@e2e.test',
        statut: 'active',
        anneeScolaireActive: '2025-2026',
        anneesScolaires: [
          {
            code: '2025-2026',
            statut: 'active',
            dateDebut: '2025-09-01',
            dateFin: '2026-07-31',
            verrouillee: false,
            periodes: [],
          },
        ],
      });
    });

    afterEach(async () => {
      await sectionModel.deleteMany({ ecoleId: secEcoleId });
    });

    it('GET /api/v1/sections retourne 401 sans token', () => {
      return request(app.getHttpServer())
        .get(`/api/v1/sections?ecoleId=${secEcoleId}`)
        .expect(401);
    });

    it('GET /api/v1/sections retourne 403 pour PARENT', () => {
      const token = makeToken(jwtService, ['PARENT'], { mfaVerified: true });
      return request(app.getHttpServer())
        .get(`/api/v1/sections?ecoleId=${secEcoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('GET /api/v1/sections retourne 200 et liste vide', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: secEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/sections?ecoleId=${secEcoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('limite la création à l’année active même avec une grille publiée pour la suivante', async () => {
      const auth = 'Bearer ' + makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true, ecoleId: secEcoleId.toHexString(),
      });
      const client = request(app.getHttpServer());
      for (const anneeScol of ['2025-2026', '2026-2027']) {
        await client.post('/api/v1/frais/grilles/ladoniso-maj-juin-2026')
          .set('Authorization', auth).send({ anneeScol, publier: true }).expect(201);
      }
      const { body } = await client.get('/api/v1/sections/preparation').set('Authorization',auth).expect(200);
      expect(body.active).toBe('2025-2026');
      expect(body.tarifs.find((t: {niveau: string}) => t.niveau === 'TPS')).toMatchObject({ version: 1, inscription: 120000 });
      const classe = { nom: 'TPS A', niveau: 'TPS', capacite: 25 };
      await client.post('/api/v1/sections').set('Authorization',auth)
        .send({ ...classe, anneeScol: '2026-2027' }).expect(400);
      await client.post('/api/v1/sections').set('Authorization',auth)
        .send({ ...classe, anneeScol: body.active }).expect(201);
      const liste = await client.get('/api/v1/sections').set('Authorization',auth).expect(200);
      expect(liste.body).toMatchObject([{ ...classe, anneeScol: body.active }]);
    });

    it('POST /api/v1/sections crée une section', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: secEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .post('/api/v1/sections')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: secEcoleId.toHexString(),
          nom: 'PS Baobab',
          niveau: NiveauSection.PS,
          anneeScol: '2025-2026',
        })
        .expect(201);
      expect(res.body).toHaveProperty('nom', 'PS Baobab');
    });

    it('POST /api/v1/sections retourne 409 si doublon', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: secEcoleId.toHexString(),
      });
      const body = {
        ecoleId: secEcoleId.toHexString(),
        nom: 'MS A',
        niveau: NiveauSection.MS,
        anneeScol: '2025-2026',
      };
      await request(app.getHttpServer())
        .post('/api/v1/sections')
        .set('Authorization', `Bearer ${token}`)
        .send(body)
        .expect(201);
      await request(app.getHttpServer())
        .post('/api/v1/sections')
        .set('Authorization', `Bearer ${token}`)
        .send(body)
        .expect(409);
    });

    it('GET /api/v1/sections/:id/eleves retourne les élèves de la section', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: secEcoleId.toHexString(),
      });
      const sec = await sectionModel.create({
        ecoleId: secEcoleId,
        nom: 'GS C',
        niveau: NiveauSection.GS,
        capacite: 25,
        anneeScol: '2025-2026',
        active: true,
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/sections/${sec._id.toString()}/eleves`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  // ── Agenda ────────────────────────────────────────────────────────────────
  describe('Agenda', () => {
    const agEcoleId = new Types.ObjectId();
    const agUserId = new Types.ObjectId();

    afterEach(async () => {
      await evenementModel.deleteMany({ ecoleId: agEcoleId });
    });

    it('GET /api/v1/agenda retourne 401 sans token', () => {
      return request(app.getHttpServer())
        .get(`/api/v1/agenda?ecoleId=${agEcoleId}`)
        .expect(401);
    });

    it('GET /api/v1/agenda retourne 200 et liste vide pour PARENT', async () => {
      const token = makeToken(jwtService, ['PARENT'], {
        mfaVerified: true,
        ecoleId: agEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/agenda?ecoleId=${agEcoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /api/v1/agenda crée un événement', async () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
        userId: agUserId.toHexString(),
        ecoleId: agEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .post('/api/v1/agenda')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: agEcoleId.toHexString(),
          titre: 'Réunion parents',
          dateDebut: '2026-05-01T17:00:00Z',
          dateFin: '2026-05-01T19:00:00Z',
          type: TypeEvenement.REUNION,
        })
        .expect(201);
      expect(res.body).toHaveProperty('titre', 'Réunion parents');
    });

    it('POST /api/v1/agenda retourne 403 pour PARENT', () => {
      const token = makeToken(jwtService, ['PARENT'], { mfaVerified: true });
      return request(app.getHttpServer())
        .post('/api/v1/agenda')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ecoleId: agEcoleId.toHexString(),
          titre: 'Test',
          dateDebut: '2026-05-01T17:00:00Z',
          dateFin: '2026-05-01T19:00:00Z',
          type: TypeEvenement.AUTRE,
        })
        .expect(403);
    });

    it('DELETE /api/v1/agenda/:id retourne 404 si inexistant', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: agEcoleId.toHexString(),
      });
      return request(app.getHttpServer())
        .delete(`/api/v1/agenda/${new Types.ObjectId().toHexString()}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(404);
    });
  });

  // ── Dashboard ─────────────────────────────────────────────────────────────
  describe('Dashboard', () => {
    const dashEcoleId = new Types.ObjectId();

    it('GET /api/v1/dashboard/compteurs retourne 401 sans token', () => {
      return request(app.getHttpServer())
        .get(`/api/v1/dashboard/compteurs?ecoleId=${dashEcoleId}`)
        .expect(401);
    });

    it('GET /api/v1/dashboard/compteurs retourne 403 pour ENSEIGNANT', () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
        ecoleId: dashEcoleId.toHexString(),
      });
      return request(app.getHttpServer())
        .get(`/api/v1/dashboard/compteurs?ecoleId=${dashEcoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('GET /api/v1/dashboard/compteurs retourne les compteurs pour DIRECTEUR', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: dashEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/dashboard/compteurs?ecoleId=${dashEcoleId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('elevesActifs');
      expect(res.body).toHaveProperty('messagesNonLus');
    });

    it('GET /api/v1/dashboard/presences retourne le taux du jour', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: dashEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(
          `/api/v1/dashboard/presences?ecoleId=${dashEcoleId}&date=2026-04-01`,
        )
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('tauxPresence');
      expect(res.body).toHaveProperty('total');
    });

    it('GET /api/v1/dashboard/acquis retourne la synthèse', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: dashEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(
          `/api/v1/dashboard/acquis?ecoleId=${dashEcoleId}&periode=2026-2027-T1`,
        )
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('tauxAcquis');
      expect(res.body).toHaveProperty('parNiveau');
    });

    it('borne les dossiers ouverts à l’école et à l’année du trimestre demandé', async () => {
      const dossiers = app.get<Model<unknown>>(getModelToken('DossierScolarite')).collection;
      const anneeScol = '2026-2027';
      const rows = [
        { statut: 'EN_INSTRUCTION' },
        { statut: 'PIECES_MANQUANTES' },
        { statut: 'LISTE_ATTENTE', typeDemande: 'REINSCRIPTION' },
        { statut: 'SOUMIS', ecoleId: new Types.ObjectId() },
        { statut: 'SOUMIS', anneeScol: '2027-2028' },
        { statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT' },
      ].map((row, i) => ({
        _id: new Types.ObjectId(), ecoleId: dashEcoleId, anneeScol,
        typeDemande: 'INSCRIPTION', numeroDossier: 'TEST-D02-' + i, ...row,
      }));
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true, ecoleId: dashEcoleId.toHexString(),
      });
      try {
        await dossiers.insertMany(rows);
        const res = await request(app.getHttpServer())
          .get('/api/v1/dashboard/vue-ensemble?periode=2026-2027-T2')
          .set('Authorization', 'Bearer ' + token)
          .expect(200);
        expect(res.body.dossiers).toEqual({ anneeScol, ouverts: 3, aTraiter: 2, enAttentePlace: 1 });
        expect(res.body.acquis.periode).toBe('2026-2027-T2');
      } finally {
        await dossiers.deleteMany({ _id: { $in: rows.map((row) => row._id) } });
      }
    });

    it('GET /api/v1/dashboard/vue-ensemble retourne les trois sections', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: dashEcoleId.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(
          `/api/v1/dashboard/vue-ensemble?ecoleId=${dashEcoleId}&periode=2026-2027-T1`,
        )
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveProperty('compteurs');
      expect(res.body).toHaveProperty('presencesAujourdhui');
      expect(res.body).toHaveProperty('acquis');
    });
  });

  // ── Inscriptions ──────────────────────────────────────────────────────────
  describe('Inscriptions', () => {
    const insEcoleId = new Types.ObjectId();

    afterEach(async () => {
      await sectionModel.deleteMany({ ecoleId: insEcoleId });
      await schoolModel.deleteOne({ _id: insEcoleId });
    });

    it('POST /api/v1/inscriptions retourne 401 sans token', () => {
      return request(app.getHttpServer())
        .post('/api/v1/inscriptions')
        .send({
          eleveId: new Types.ObjectId(),
          sectionId: new Types.ObjectId(),
          anneeScol: '2025-2026',
        })
        .expect(401);
    });

    it('POST /api/v1/inscriptions retourne 403 pour ENSEIGNANT', () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        mfaVerified: true,
        ecoleId: insEcoleId.toHexString(),
      });
      return request(app.getHttpServer())
        .post('/api/v1/inscriptions')
        .set('Authorization', `Bearer ${token}`)
        .send({
          eleveId: new Types.ObjectId(),
          sectionId: new Types.ObjectId(),
          anneeScol: '2025-2026',
        })
        .expect(403);
    });

    it('POST /api/v1/inscriptions retourne 404 si élève inexistant', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: insEcoleId.toHexString(),
      });
      return request(app.getHttpServer())
        .post('/api/v1/inscriptions')
        .set('Authorization', `Bearer ${token}`)
        .send({
          eleveId: new Types.ObjectId().toHexString(),
          sectionId: new Types.ObjectId().toHexString(),
          anneeScol: '2025-2026',
        })
        .expect(404);
    });

    it('une seule inscription concurrente prend la dernière place', async () => {
      await schoolModel.create({
        _id: insEcoleId, slug: 'inscriptions-e2e', nom: 'Inscriptions', ville: 'Abidjan', adminEmail: 'inscriptions@e2e.test',
        anneeScolaireActive: '2025-2026',
      });
      const section = await sectionModel.create({
        ecoleId: insEcoleId,
        nom: 'PS concurrence',
        niveau: NiveauSection.PS,
        capacite: 1,
        anneeScol: '2025-2026',
        active: true,
      });
      const students = await eleveModel.create(
        [0, 1].map(() => ({
          ecoleId: insEcoleId,
          prenom: 'Test',
          nom: 'Concurrence',
          dateNaissance: new Date('2020-01-01'),
          genre: 'Fille',
          actif: true,
        })),
      );
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        ecoleId: insEcoleId.toHexString(),
      });
      const responses = await Promise.all(
        students.map((student) =>
          request(app.getHttpServer())
            .post('/api/v1/inscriptions')
            .set('Authorization', `Bearer ${token}`)
            .send({
              eleveId: String(student._id),
              sectionId: String(section._id),
              anneeScol: '2025-2026',
            }),
        ),
      );
      expect(responses.map((response) => response.status).sort()).toEqual([
        200, 400,
      ]);
      expect(
        await eleveModel.countDocuments({
          sectionId: section._id,
          actif: true,
        }),
      ).toBe(1);
    });

    it('POST /api/v1/inscriptions/cloture-annee retourne 404 si route absente', () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        mfaVerified: true,
        ecoleId: insEcoleId.toHexString(),
      });
      return request(app.getHttpServer())
        .post('/api/v1/inscriptions/cloture-annee')
        .set('Authorization', `Bearer ${token}`)
        .send({ ecoleId: insEcoleId.toHexString(), anneeScol: '2025-2026' })
        .expect(404);
    });
  });

  // ── Health checks ─────────────────────────────────────────────────────────
  describe('Health', () => {
    it('GET /api/health/liveness retourne 200 sans token', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/health/liveness')
        .expect(200);
      expect(res.body).toHaveProperty('status', 'ok');
      expect(res.body).toHaveProperty('timestamp');
    });

    it('GET /api/health/readiness retourne 200 (MongoDB ok)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/health/readiness')
        .expect(200);
      expect(res.body).toHaveProperty('status', 'ok');
    });

    it('GET /api/health retourne le détail des composants', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/health')
        .expect((response) => {
          expect([200, 503]).toContain(response.status);
        });
      expect(res.body).toHaveProperty('status');
      expect(res.body.info ?? res.body.details).toHaveProperty('mongodb');
    });

    it('GET /metrics/status retourne { status: "ok" }', async () => {
      const res = await request(app.getHttpServer())
        .get('/metrics/status')
        .expect(200);
      expect(res.body).toHaveProperty('status', 'ok');
      expect(res.body).toHaveProperty('collector', 'prometheus');
    });
  });
});
