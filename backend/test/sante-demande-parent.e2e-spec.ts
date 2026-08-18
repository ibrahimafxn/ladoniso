/**
 * Régression — POST /eleves/:id/sante/proposition-parent doit notifier la
 * direction (DIRECTEUR/ADMIN) de l'école, sinon la demande du parent reste
 * invisible pour quiconque doit la traiter.
 *
 * Spec autonome : mongodb-memory-server, ne dépend d'aucun Mongo externe
 * (jamais le MONGO_URI Atlas du poste). Démarre l'application Nest complète
 * et tape via supertest, comme cross-tenant-matrix.e2e-spec.ts.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const JWT_SECRET = 'ci-test-secret-256-bits-minimum-length-here';
let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env['MONGO_URI'] = mongoServer.getUri();
  process.env['JWT_SECRET'] = JWT_SECRET;
  process.env['KEYCLOAK_AUTH_SERVER_URL'] = 'http://localhost:8080';
  process.env['KEYCLOAK_REALM'] = 'doniso';
  process.env['KEYCLOAK_CLIENT_ID'] = 'doniso-backend';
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
});

afterAll(async () => {
  await mongoServer?.stop();
});

describe('Santé/PAI — proposition-parent notifie la direction', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;

  function tokenFor(
    roles: string[],
    opts: { userId?: string; ecoleId?: string } = {},
  ): string {
    return jwt.sign(
      {
        sub: opts.userId ?? new Types.ObjectId().toHexString(),
        email: 'test@doniso.ci',
        // La JwtStrategy n'accepte QUE les jetons émis pour l'accès API.
        token_use: 'access',
        realm_access: { roles },
        mfa_verified: true,
        ecole_id: opts.ecoleId,
      },
      { secret: JWT_SECRET },
    );
  }

  beforeAll(async () => {
    const { AppModule } = require('./../src/app.module');
    const { UploadService } = require('./../src/upload/upload.service');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(UploadService)
      .useValue({
        onModuleInit: async () => {},
        uploadPhoto: jest.fn().mockResolvedValue('photo.jpg'),
        getSignedUrl: jest
          .fn()
          .mockResolvedValue('https://minio.test/photo.jpg'),
        deletePhoto: jest.fn().mockResolvedValue(undefined),
        uploadFile: jest.fn().mockResolvedValue('portfolio/file.jpg'),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    await app.init();

    jwt = moduleFixture.get<JwtService>(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('crée une notification VALIDATION_REQUISE pour le DIRECTEUR quand un parent propose une correction santé', async () => {
    const { Eleve } = require('./../src/eleves/eleve.schema');
    const { User } = require('./../src/auth/user.schema');
    const {
      Notification,
    } = require('./../src/notifications/notification.schema');

    const eleveModel = app.get<Model<any>>(getModelToken(Eleve.name));
    const userModel = app.get<Model<any>>(getModelToken(User.name));
    const notifModel = app.get<Model<any>>(getModelToken(Notification.name));

    const ecoleId = new Types.ObjectId();
    const parentId = new Types.ObjectId();

    const directeur = await userModel.create({
      email: 'directrice.demande-sante@e2e.test',
      passwordHash: 'x',
      roles: ['DIRECTEUR'],
      ecoleId: ecoleId.toHexString(),
    });

    const eleve = await eleveModel.create({
      ecoleId,
      prenom: 'Magatte',
      nom: 'Coulibaly',
      dateNaissance: new Date('2021-04-01'),
      genre: 'Garçon',
      parentIds: [parentId],
      actif: true,
    });

    const parentToken = tokenFor(['PARENT'], {
      userId: parentId.toHexString(),
      ecoleId: ecoleId.toHexString(),
    });

    // ── Soumission de la demande parent ────────────────────────────────
    const res = await request(app.getHttpServer())
      .post(`/api/v1/eleves/${eleve._id.toString()}/sante/proposition-parent`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ allergies: 'Arachides', traitements: 'Ventoline' })
      .expect(200);

    expect(res.body.statut).toBe('en_attente');
    expect(res.body.allergies).toBe('Arachides');

    // ── La direction doit avoir reçu la notification à traiter ─────────
    const notif = await notifModel
      .findOne({
        ecoleId,
        destinataireId: directeur._id,
        type: 'VALIDATION_REQUISE',
      })
      .lean()
      .exec();

    expect(notif).not.toBeNull();
    expect(notif?.corps).toContain('Magatte Coulibaly');
    expect(notif?.ressourceId?.toString()).toBe(eleve._id.toString());
    expect(notif?.lue).toBe(false);

    // ── Et la direction peut la voir via son propre flux de notifs ─────
    const directeurToken = tokenFor(['DIRECTEUR'], {
      userId: directeur._id.toString(),
      ecoleId: ecoleId.toHexString(),
    });
    const listRes = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${directeurToken}`)
      .expect(200);

    const items = listRes.body.items as Array<{ titre: string; type: string }>;
    expect(items.some((n) => n.type === 'VALIDATION_REQUISE')).toBe(true);

    // ── La direction accepte la demande : elle devient la fiche officielle ─
    const acceptRes = await request(app.getHttpServer())
      .post(
        `/api/v1/eleves/${eleve._id.toString()}/sante/demande-parent/accepter`,
      )
      .set('Authorization', `Bearer ${directeurToken}`)
      .expect(200);

    expect(acceptRes.body.allergies).toBe('Arachides');
    expect(acceptRes.body.traitements).toBe('Ventoline');
    expect(acceptRes.body.demandeParent).toBeNull();

    const getRes = await request(app.getHttpServer())
      .get(`/api/v1/eleves/${eleve._id.toString()}/sante`)
      .set('Authorization', `Bearer ${directeurToken}`)
      .expect(200);
    expect(getRes.body.allergies).toBe('Arachides');
    expect(getRes.body.demandeParent).toBeNull();

    // ── Accepter une seconde fois échoue : plus rien en attente ─────────
    await request(app.getHttpServer())
      .post(
        `/api/v1/eleves/${eleve._id.toString()}/sante/demande-parent/accepter`,
      )
      .set('Authorization', `Bearer ${directeurToken}`)
      .expect(404);
  });

  it('le rejet efface la demande sans toucher à la fiche officielle', async () => {
    const { Eleve } = require('./../src/eleves/eleve.schema');
    const { User } = require('./../src/auth/user.schema');

    const eleveModel = app.get<Model<any>>(getModelToken(Eleve.name));
    const userModel = app.get<Model<any>>(getModelToken(User.name));

    const ecoleId = new Types.ObjectId();
    const parentId = new Types.ObjectId();

    await userModel.create({
      email: 'directrice.rejet-sante@e2e.test',
      passwordHash: 'x',
      roles: ['DIRECTEUR'],
      ecoleId: ecoleId.toHexString(),
    });

    const eleve = await eleveModel.create({
      ecoleId,
      prenom: 'Awa',
      nom: 'Diallo',
      dateNaissance: new Date('2021-04-01'),
      genre: 'Fille',
      parentIds: [parentId],
      actif: true,
    });

    const parentToken = tokenFor(['PARENT'], {
      userId: parentId.toHexString(),
      ecoleId: ecoleId.toHexString(),
    });
    await request(app.getHttpServer())
      .post(`/api/v1/eleves/${eleve._id.toString()}/sante/proposition-parent`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ allergies: 'Pollen' })
      .expect(200);

    const directeurToken = tokenFor(['DIRECTEUR'], {
      ecoleId: ecoleId.toHexString(),
    });
    const rejectRes = await request(app.getHttpServer())
      .post(
        `/api/v1/eleves/${eleve._id.toString()}/sante/demande-parent/rejeter`,
      )
      .set('Authorization', `Bearer ${directeurToken}`)
      .expect(200);

    expect(rejectRes.body.allergies).toBeNull();
    expect(rejectRes.body.demandeParent).toBeNull();

    const getRes = await request(app.getHttpServer())
      .get(`/api/v1/eleves/${eleve._id.toString()}/sante`)
      .set('Authorization', `Bearer ${directeurToken}`)
      .expect(200);
    // NestJS sérialise `null` en corps vide ({}).
    expect(
      getRes.body === null || Object.keys(getRes.body as object).length === 0,
    ).toBe(true);
  });
});
