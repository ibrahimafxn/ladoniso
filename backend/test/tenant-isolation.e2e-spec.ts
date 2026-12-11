import { hash } from 'bcryptjs';
import { User, UserDocument } from '../src/auth/user.schema';
/**
 * Tests d'isolation multi-tenant.
 * Valide que le TenantGuard rejette systématiquement les accès cross-tenant
 * et que chaque école ne voit que ses propres données.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { AppModule } from './../src/app.module';
import { UploadService } from './../src/upload/upload.service';
import { Eleve, EleveDocument } from './../src/eleves/eleve.schema';
import { Section, SectionDocument } from './../src/sections/section.schema';
import { NiveauSection } from './../src/sections/section.schema';
import { School, SchoolDocument } from './../src/schools/school.schema';
import { TOKEN_USE_ACCESS } from './../src/auth/strategies/jwt.strategy';

// ── Env ──────────────────────────────────────────────────────────────────────
const JWT_SECRET = 'ci-test-secret-256-bits-minimum-length-here';
process.env['MONGO_URI'] =
  process.env['MONGO_URI'] ?? 'mongodb://localhost:27017/ent_e2e_tenant_test';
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

// ── Helper JWT ───────────────────────────────────────────────────────────────
function makeToken(
  jwtService: JwtService,
  roles: string[],
  opts: { userId?: string; ecoleId?: string } = {},
) {
  return jwtService.sign(
    {
      sub: opts.userId ?? new Types.ObjectId().toHexString(),
      email: 'test@test.ci',
      // Sans cette revendication, JwtStrategy rejette le jeton en 401 (liste
      // blanche fail-closed contre la confusion de type de jeton) et les
      // assertions 403 du TenantGuard ne sont jamais atteintes.
      token_use: TOKEN_USE_ACCESS,
      realm_access: { roles },
      mfa_verified: true,
      ecole_id: opts.ecoleId,
    },
    { secret: JWT_SECRET },
  );
}

// Base MongoDB éphémère en mémoire — spec autonome, aucune dépendance externe.
let mongoServer: MongoMemoryServer;
beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env['MONGO_URI'] = mongoServer.getUri();
});
afterAll(async () => {
  await mongoServer?.stop();
});

describe('Isolation multi-tenant (e2e)', () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;
  let eleveModel: Model<EleveDocument>;
  let sectionModel: Model<SectionDocument>;
  let schoolModel: Model<SchoolDocument>;

  // Deux écoles distinctes
  const ecoleA = new Types.ObjectId();
  const ecoleB = new Types.ObjectId();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(UploadService)
      .useValue({
        onModuleInit: async () => {},
        uploadPhoto: jest.fn().mockResolvedValue('path/photo.jpg'),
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

    jwtService = moduleFixture.get<JwtService>(JwtService);
    eleveModel = moduleFixture.get<Model<EleveDocument>>(
      getModelToken(Eleve.name),
    );
    sectionModel = moduleFixture.get<Model<SectionDocument>>(
      getModelToken(Section.name),
    );
    schoolModel = moduleFixture.get<Model<SchoolDocument>>(
      getModelToken(School.name),
    );

    // Seed : 1 élève dans ecoleA, 1 dans ecoleB
    await eleveModel.deleteMany({});
    await sectionModel.deleteMany({});
    await schoolModel.deleteMany({ adminEmail: /@tenant-e2e\.test$/ });

    await schoolModel.create([
      {
        _id: ecoleA,
        nom: 'Tenant E2E A',
        // Slug explicite et distinct : `slug` porte un index unique que
        // `default: null` ne neutralise pas (un index sparse n'ignore que les
        // champs ABSENTS, pas ceux valués à null). Deux écoles sans slug
        // entrent donc en collision E11000 dès que l'index est construit.
        slug: 'tenant-e2e-a',
        ville: 'Abidjan',
        pays: 'CI',
        typeEtablissement: 'prescolaire',
        adminEmail: 'a@tenant-e2e.test',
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
      },
      {
        _id: ecoleB,
        nom: 'Tenant E2E B',
        slug: 'tenant-e2e-b',
        ville: 'Bouake',
        pays: 'CI',
        typeEtablissement: 'prescolaire',
        adminEmail: 'b@tenant-e2e.test',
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
      },
    ]);

    await eleveModel.create({
      nom: 'Diallo',
      prenom: 'Awa',
      ecoleId: ecoleA,
      genre: 'Fille',
      dateNaissance: new Date('2021-03-01'),
      actif: true,
    });
    await eleveModel.create({
      nom: 'Koné',
      prenom: 'Ibrahim',
      ecoleId: ecoleB,
      genre: 'Garçon',
      dateNaissance: new Date('2021-06-15'),
      actif: true,
    });

    await sectionModel.create({
      nom: 'PS A',
      niveau: NiveauSection.PS,
      ecoleId: ecoleA,
      anneeScol: '2025-2026',
    });
  });

  afterAll(async () => {
    await eleveModel.deleteMany({});
    await sectionModel.deleteMany({});
    await schoolModel.deleteMany({ adminEmail: /@tenant-e2e\.test$/ });
    await app.close();
  });

  // ── 1. Attaque cross-tenant via query param ──────────────────────────────
  describe('Attaque via ?ecoleId en query param', () => {
    it('ENSEIGNANT de ecoleA ne peut pas lire les élèves de ecoleB (403)', async () => {
      const token = makeToken(jwtService, ['ENSEIGNANT'], {
        ecoleId: ecoleA.toHexString(),
      });

      await request(app.getHttpServer())
        .get(`/api/v1/eleves?ecoleId=${ecoleB.toHexString()}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('DIRECTEUR de ecoleA ne peut pas lire les sections de ecoleB (403)', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        ecoleId: ecoleA.toHexString(),
      });

      await request(app.getHttpServer())
        .get(`/api/v1/sections?ecoleId=${ecoleB.toHexString()}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('PARENT de ecoleA ne peut pas lire les présences de ecoleB (403)', async () => {
      const token = makeToken(jwtService, ['PARENT'], {
        ecoleId: ecoleA.toHexString(),
      });

      await request(app.getHttpServer())
        .get(
          `/api/v1/presences?ecoleId=${ecoleB.toHexString()}&date=2025-09-02`,
        )
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });
  });

  // ── 2. Isolation des données — chaque école voit uniquement ses données ──
  describe('Isolation des données par école', () => {
    it('DIRECTEUR de ecoleA voit uniquement les élèves de ecoleA', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        ecoleId: ecoleA.toHexString(),
      });

      const res = await request(app.getHttpServer())
        .get('/api/v1/eleves')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      // Tous les élèves retournés appartiennent à ecoleA
      res.body.forEach((eleve: { ecoleId: string }) => {
        expect(eleve.ecoleId.toString()).toBe(ecoleA.toHexString());
      });
    });

    it('DIRECTEUR de ecoleA voit uniquement ses sections', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        ecoleId: ecoleA.toHexString(),
      });

      const res = await request(app.getHttpServer())
        .get('/api/v1/sections')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      res.body.forEach((section: { ecoleId: string }) => {
        expect(section.ecoleId.toString()).toBe(ecoleA.toHexString());
      });
    });
  });

  // ── 3. ADMIN cloisonné — ne traverse plus les tenants ────────────────────
  // Le bypass cross-tenant du TenantGuard est désormais réservé au seul
  // SUPER_ADMIN (concepteur SaaS). Un ADMIN reste contraint à son école.
  describe('ADMIN cloisonné à son établissement', () => {
    it('ADMIN ne peut pas interroger les élèves de ecoleB via query param (403)', async () => {
      const token = makeToken(jwtService, ['ADMIN'], {
        ecoleId: ecoleA.toHexString(),
      });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves?ecoleId=${ecoleB.toHexString()}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(403);
    });

    it('SUPER_ADMIN traverse les tenants — jamais 403 au TenantGuard', async () => {
      const token = makeToken(jwtService, ['SUPER_ADMIN'], {
        ecoleId: ecoleA.toHexString(),
      });

      // SUPER_ADMIN n'est pas un rôle autorisé sur /eleves : le RolesGuard
      // renvoie 403 « rôle insuffisant ». On vérifie ici le contrat du
      // TenantGuard sur un endpoint qui l'admet — /schools/:id.
      const res = await request(app.getHttpServer())
        .get(`/api/v1/schools/${ecoleB.toHexString()}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).not.toBe(403);
    });
  });

  // ── 4. Compte sans ecoleId (orphelin) ────────────────────────────────────
  describe('Compte orphelin sans ecoleId', () => {
    it('Utilisateur sans ecoleId dans le JWT reçoit 403', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        ecoleId: undefined,
      });

      await request(app.getHttpServer())
        .get('/api/v1/sections')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });
  });

  // ── 5. Requête sans paramètre ecoleId — écoleId pris du JWT ──────────────
  describe('Extraction automatique de ecoleId depuis JWT', () => {
    it('GET /sections sans ?ecoleId utilise automatiquement ecoleId du JWT', async () => {
      const token = makeToken(jwtService, ['DIRECTEUR'], {
        ecoleId: ecoleA.toHexString(),
      });

      const res = await request(app.getHttpServer())
        .get('/api/v1/sections')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
    });
  });
  describe('Même email dans plusieurs écoles et en supervision', () => {
    const email = 'shared@tenant-e2e.test';
    const passwords = [
      'MotDePasseEcoleA123!',
      'MotDePasseEcoleB456!',
      'MotDePassePlateforme789!',
    ];
    let accounts: UserDocument[];
    beforeAll(async () => {
      const users = app.get<Model<UserDocument>>(getModelToken(User.name));
      accounts = await users.create([
        {
          email,
          ecoleId: ecoleA.toString(),
          roles: ['PARENT'],
          passwordHash: await hash(passwords[0], 4),
        },
        {
          email,
          ecoleId: ecoleB.toString(),
          roles: ['PARENT'],
          passwordHash: await hash(passwords[1], 4),
        },
        {
          email,
          ecoleId: null,
          roles: ['SUPER_ADMIN'],
          passwordHash: await hash(passwords[2], 4),
        },
      ]);
    });
    it('authentifie chaque compte dans son portail avec son propre identifiant et ses rôles', async () => {
      for (let i = 0; i < accounts.length; i++) {
        const account = accounts[i];
        const response = await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({
            email,
            password: passwords[i],
            portal: i === 2 ? 'ministere' : 'ecole',
            ...(i === 2
              ? {}
              : { schoolId: account.ecoleId, audience: 'family' }),
          })
          .expect(200);
        const claims = jwtService.verify(response.body.access_token);
        expect(claims.sub).toBe(account.id);
        expect(claims.ecole_id).toBe(account.ecoleId);
        expect(claims.realm_access.roles).toEqual(account.roles);
      }
    });
    it('refuse le mot de passe d’une autre école', async () => {
      for (const password of [passwords[1]]) {
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({
            email,
            password,
            portal: 'ecole',
            schoolId: ecoleA.toString(),
            audience: 'family',
          })
          .expect(401);
      }
    });
    it('refuse une connexion ambiguë sans portail', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: passwords[0] })
        .expect(401);
    });
  });
});
