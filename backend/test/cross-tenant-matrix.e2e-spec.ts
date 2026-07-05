/**
 * SEC-07 — Matrice E2E d'isolation cross-tenant.
 *
 * Pour chaque module sensible, on vérifie qu'un utilisateur authentifié
 * dans l'école A ne peut JAMAIS lire ou modifier une ressource appartenant
 * à l'école B — quelle que soit la voie d'attaque (query param, route
 * paramétrée, body POST avec un eleveId d'une autre école, etc.).
 *
 * Spec autonome : utilise `mongodb-memory-server`, ne dépend d'aucun
 * Mongo externe. Démarre l'application Nest complète et tape via supertest.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Variables d'env à fournir AVANT l'import du AppModule
const JWT_SECRET = 'ci-test-secret-256-bits-minimum-length-here';
let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  process.env['MONGO_URI'] = mongo.getUri();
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
  if (mongo) await mongo.stop();
});

// Les imports doivent venir APRÈS le set des process.env mais Node hoist les
// imports en haut. On utilise donc des `require` paresseux dans le describe.

describe('SEC-07 — Isolation cross-tenant (matrice E2E)', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;

  const ecoleA = new Types.ObjectId();
  const ecoleB = new Types.ObjectId();
  const parentA = new Types.ObjectId();
  const parentB = new Types.ObjectId();

  const eleveA = new Types.ObjectId();
  const eleveB = new Types.ObjectId();

  const sectionA = new Types.ObjectId();
  const sectionB = new Types.ObjectId();

  const fraisA = new Types.ObjectId();
  const fraisB = new Types.ObjectId();

  // Pilotage territorial : superviseurs cloisonnés par circonscription.
  const supIeppA = new Types.ObjectId();
  const supDrenaA = new Types.ObjectId();
  const ecoleIeppA = new Types.ObjectId();
  const IEPP_A = 'IEPP-ABJ-1';
  const IEPP_B = 'IEPP-ABJ-2';
  const REGION_A = 'Abidjan';
  const REGION_B = 'Bélier';

  function tokenFor(
    roles: string[],
    opts: { userId?: string; ecoleId?: string } = {},
  ): string {
    return jwt.sign(
      {
        sub: opts.userId ?? new Types.ObjectId().toHexString(),
        email: 'test@doniso.ci',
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
    const { Eleve } = require('./../src/eleves/eleve.schema');
    const {
      Section,
      NiveauSection,
    } = require('./../src/sections/section.schema');
    const { Frais } = require('./../src/frais/frais.schema');
    const {
      Observation,
    } = require('./../src/carnet-numerique/observation.schema');
    const { CryptoService } = require('./../src/crypto/crypto.service');
    const { School } = require('./../src/schools/school.schema');
    const { User } = require('./../src/auth/user.schema');
    const { Role } = require('./../src/common/enums/roles.enum');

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
    const eleveModel = moduleFixture.get<Model<unknown>>(
      getModelToken(Eleve.name),
    );
    const sectionModel = moduleFixture.get<Model<unknown>>(
      getModelToken(Section.name),
    );
    const fraisModel = moduleFixture.get<Model<unknown>>(
      getModelToken(Frais.name),
    );
    const observationModel = moduleFixture.get<Model<unknown>>(
      getModelToken(Observation.name),
    );
    const crypto = moduleFixture.get(CryptoService);
    const schoolModel = moduleFixture.get<Model<unknown>>(
      getModelToken(School.name),
    );
    const userModel = moduleFixture.get<Model<unknown>>(
      getModelToken(User.name),
    );

    // ── Seed deux écoles ─────────────────────────────────────────────────
    await sectionModel.create([
      {
        _id: sectionA,
        nom: 'CP1-A',
        niveau: NiveauSection.CP1,
        ecoleId: ecoleA,
        anneeScol: '2025-2026',
        capacite: 30,
      },
      {
        _id: sectionB,
        nom: 'CP1-B',
        niveau: NiveauSection.CP1,
        ecoleId: ecoleB,
        anneeScol: '2025-2026',
        capacite: 30,
      },
    ]);

    await eleveModel.create([
      {
        _id: eleveA,
        nom: 'KOUAME',
        prenom: 'Aya',
        ecoleId: ecoleA,
        sectionId: sectionA,
        parentIds: [parentA],
        dateNaissance: new Date('2014-06-15'),
        genre: 'Fille',
        actif: true,
        responsablesLegaux: [],
        consentementImage: { accord: false },
      },
      {
        _id: eleveB,
        nom: 'TRAORE',
        prenom: 'Mamadou',
        ecoleId: ecoleB,
        sectionId: sectionB,
        parentIds: [parentB],
        dateNaissance: new Date('2014-08-01'),
        genre: 'Garçon',
        actif: true,
        responsablesLegaux: [],
        consentementImage: { accord: false },
      },
    ]);

    await fraisModel.create([
      {
        _id: fraisA,
        ecoleId: ecoleA,
        eleveId: eleveA,
        libelle: 'Mens. octobre',
        type: 'MENSUALITE',
        montantDu: 25000,
        anneeScol: '2025-2026',
      },
      {
        _id: fraisB,
        ecoleId: ecoleB,
        eleveId: eleveB,
        libelle: 'Mens. octobre',
        type: 'MENSUALITE',
        montantDu: 25000,
        anneeScol: '2025-2026',
      },
    ]);

    // ── Carnet numérique : 2 observations sur l'élève A ──────────────────
    //  L'une validée (visible parent), l'autre brouillon (jamais exposée au parent).
    //  Texte chiffré via le VRAI CryptoService pour valider la chaîne complète.
    await observationModel.create([
      {
        ecoleId: ecoleA,
        eleveId: eleveA,
        auteurId: 'ens-A',
        auteurNom: 'Awa Koné',
        cycle: 'primaire',
        periode: '2025-S1',
        texteChiffre: crypto.encrypt('Très impliquée en classe.'),
        visibleParent: true,
        valideePar: 'dir-A',
        valideeAt: new Date(),
      },
      {
        ecoleId: ecoleA,
        eleveId: eleveA,
        auteurId: 'ens-A',
        auteurNom: 'Awa Koné',
        cycle: 'primaire',
        periode: '2025-S1',
        texteChiffre: crypto.encrypt('Brouillon non validé — interne.'),
        visibleParent: false,
        valideePar: null,
        valideeAt: null,
      },
    ]);

    // ── Pilotage territorial : 1 école IEPP-A + superviseurs cloisonnés ──
    await schoolModel.create([
      {
        _id: ecoleIeppA,
        nom: 'EPP Cocody Centre',
        ville: 'Abidjan',
        typeEtablissement: 'primaire',
        adminEmail: 'epp-cocody@doniso.ci',
        statut: 'active',
        codeIepp: IEPP_A,
        regionDrena: REGION_A,
      },
    ]);
    await userModel.create([
      {
        _id: supIeppA,
        email: 'sup-iepp-a@doniso.ci',
        passwordHash: 'x',
        roles: [Role.SUPERVISEUR_IEPP],
        scopeIepp: IEPP_A,
      },
      {
        _id: supDrenaA,
        email: 'sup-drena-a@doniso.ci',
        passwordHash: 'x',
        roles: [Role.SUPERVISEUR_DRENA],
        scopeRegion: REGION_A,
      },
    ]);
  }, 60_000);

  afterAll(async () => {
    if (app) await app.close();
  });

  // ─────────────────────────────────────────────────────────────────────────
  //  ÉLÈVES
  // ─────────────────────────────────────────────────────────────────────────
  describe('Module Élèves', () => {
    it("DIRECTEUR(A) ne peut PAS lire un élève de l'école B (403)", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });

    it("PARENT(A) ne peut PAS lire l'élève de l'école B (403)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  //  PARENT SUMMARY
  // ─────────────────────────────────────────────────────────────────────────
  describe('Module Parent Summary', () => {
    it('PARENT(A) peut charger le résumé de son enfant', async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`/api/v1/parent/summary/${eleveA.toHexString()}?annee=2026&mois=5`)
        .set('Authorization', `Bearer ${t}`)
        .expect(200)
        .expect((res) => {
          expect(res.body.eleve._id).toBe(eleveA.toHexString());
          expect(res.body).toHaveProperty('todayPresence');
          expect(res.body).toHaveProperty('notificationCount');
        });
    });

    it('PARENT(A) ne peut PAS charger le résumé de l enfant B (403)', async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`/api/v1/parent/summary/${eleveB.toHexString()}?annee=2026&mois=5`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  //  ÉVALUATIONS / BULLETIN
  // ─────────────────────────────────────────────────────────────────────────
  describe('Module Évaluations', () => {
    it('ENSEIGNANT(A) ne peut PAS créer une évaluation pour un élève de B (403)', async () => {
      const t = tokenFor(['ENSEIGNANT'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .post('/api/v1/evaluations')
        .set('Authorization', `Bearer ${t}`)
        .send({
          eleveId: eleveB.toHexString(),
          sectionId: sectionB.toHexString(),
          matiere: 'Mathématiques',
          type: 'devoir',
          note: 15,
          bareme: 20,
          coefficient: 4,
          trimestre: 'T1',
          anneeScol: '2025-2026',
        })
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });

    it("PARENT(A) ne peut PAS lire le bulletin d'un élève de B (403)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`/api/v1/evaluations/bulletin/${eleveB.toHexString()}`)
        .query({ anneeScol: '2025-2026', trimestre: 'T1' })
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });

    it("PARENT(A) ne peut PAS télécharger le PDF du bulletin d'un élève de B (403)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`/api/v1/evaluations/bulletin/${eleveB.toHexString()}/pdf`)
        .query({ anneeScol: '2025-2026', trimestre: 'T1' })
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  //  FRAIS
  // ─────────────────────────────────────────────────────────────────────────
  describe('Module Frais', () => {
    it("PARENT(A) ne peut PAS lister les frais d'un élève de B (403)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`/api/v1/frais/eleve/${eleveB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  //  PAIEMENTS MOBILE (CinetPay)
  // ─────────────────────────────────────────────────────────────────────────
  describe('Module Paiements Mobile', () => {
    it('PARENT(A) ne peut PAS initier un paiement Mobile Money pour un élève de B (403)', async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .post('/api/v1/paiements-mobile/initier')
        .set('Authorization', `Bearer ${t}`)
        .send({
          eleveId: eleveB.toHexString(),
          fraisIds: [fraisB.toHexString()],
          telephone: '0707070707',
        })
        .expect((res) => {
          // 400 si CinetPay non configuré côté env de test (acceptable)
          // mais JAMAIS un 200 — l'accès à l'élève B doit être bloqué
          expect([400, 403, 404]).toContain(res.status);
          expect(res.status).not.toBe(200);
        });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  //  SANTÉ (données chiffrées)
  // ─────────────────────────────────────────────────────────────────────────
  describe('Module Santé', () => {
    it("DIRECTEUR(A) ne peut PAS lire les données santé d'un élève de B (403)", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .get(`/api/v1/sante/${eleveB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  //  ACQUIS
  // ─────────────────────────────────────────────────────────────────────────
  describe('Module Acquis', () => {
    it("ENSEIGNANT(A) ne peut PAS lister les acquis d'un élève de B (403)", async () => {
      const t = tokenFor(['ENSEIGNANT'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .get(`/api/v1/acquis/eleve/${eleveB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  //  SECTIONS — POST cross-tenant via body
  // ─────────────────────────────────────────────────────────────────────────
  describe('Module Sections', () => {
    it("DIRECTEUR(A) ne peut PAS créer une section dans l'école B via body.ecoleId (403)", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .post('/api/v1/sections')
        .set('Authorization', `Bearer ${t}`)
        .send({
          ecoleId: ecoleB.toHexString(), // tentative d'évasion via body
          nom: 'Pirate-CP1',
          niveau: 'CP1',
          anneeScol: '2025-2026',
          capacite: 25,
        })
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  //  CARNET NUMÉRIQUE (V2-22) — routes v2-only
  // ─────────────────────────────────────────────────────────────────────────
  describe('Module Carnet numérique', () => {
    const base = '/api/v2/carnet-numerique';

    it('PARENT(A) lit le dossier de son enfant et ne voit QUE les observations validées', async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`${base}/eleve/${eleveA.toHexString()}/dossier`)
        .set('Authorization', `Bearer ${t}`)
        .expect(200)
        .expect((res) => {
          expect(res.body.eleve.id).toBe(eleveA.toHexString());
          // Le brouillon non validé ne doit JAMAIS fuiter vers le parent.
          expect(res.body.observations).toHaveLength(1);
          expect(res.body.observations[0].visibleParent).toBe(true);
          expect(res.body.observations[0].texte).toBe(
            'Très impliquée en classe.',
          );
          const textes = res.body.observations.map(
            (o: { texte: string }) => o.texte,
          );
          expect(textes).not.toContain('Brouillon non validé — interne.');
        });
    });

    it("PARENT(A) ne peut PAS lire le dossier carnet d'un élève de B (403)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`${base}/eleve/${eleveB.toHexString()}/dossier`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });

    it("PARENT(A) ne peut PAS télécharger le PDF du carnet d'un élève de B (403)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`${base}/eleve/${eleveB.toHexString()}/dossier/pdf`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });

    it("PARENT(A) ne peut PAS lister les observations d'un élève de B (403)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`${base}/observations/${eleveB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });

    it('ENSEIGNANT(A) ne peut PAS créer une observation pour un élève de B via body.eleveId (403)', async () => {
      const t = tokenFor(['ENSEIGNANT'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .post(`${base}/observations`)
        .set('Authorization', `Bearer ${t}`)
        .send({
          eleveId: eleveB.toHexString(),
          periode: '2025-S1',
          texte: 'tentative cross-tenant',
        })
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });

    it('PARENT(A) ne peut PAS valider une observation (mutation réservée à la direction, 403)', async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .patch(
          `${base}/observations/${new Types.ObjectId().toHexString()}/validation`,
        )
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  //  PILOTAGE TERRITORIAL (V2-S6) — cloisonnement IEPP / DRENA par circonscription
  //
  //  Un superviseur IEPP/DRENA ne consolide QUE sa propre circonscription. Le
  //  périmètre est dérivé du `scope` stocké en base (pas du param de chemin) :
  //  passer le code d'une autre circonscription est rejeté (403). Préalable à
  //  l'ouverture de la « vue DREN » (cf. docs/CADRAGE_CARTOGRAPHIE_*).
  // ─────────────────────────────────────────────────────────────────────────
  describe('Module Pilotage territorial', () => {
    const base = '/api/v2/pilotage-territorial';

    it('SUPERVISEUR_IEPP consolide SA circonscription (200)', async () => {
      const t = tokenFor(['SUPERVISEUR_IEPP'], {
        userId: supIeppA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`${base}/iepp/${IEPP_A}`)
        .set('Authorization', `Bearer ${t}`)
        .expect(200)
        .expect((res) => {
          expect(res.body.scope).toEqual({ type: 'iepp', value: IEPP_A });
        });
    });

    it('SUPERVISEUR_IEPP(A) ne peut PAS consolider un AUTRE IEPP via le param (403)', async () => {
      const t = tokenFor(['SUPERVISEUR_IEPP'], {
        userId: supIeppA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`${base}/iepp/${IEPP_B}`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
          expect(res.status).not.toBe(200);
        });
    });

    it('SUPERVISEUR_DRENA(A) ne peut PAS consolider une AUTRE région via le param (403)', async () => {
      const t = tokenFor(['SUPERVISEUR_DRENA'], {
        userId: supDrenaA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`${base}/drena/${encodeURIComponent(REGION_B)}`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
          expect(res.status).not.toBe(200);
        });
    });

    it('un PARENT ne peut PAS accéder à la consolidation territoriale (403)', async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`${base}/iepp/${IEPP_A}`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          expect([403, 404]).toContain(res.status);
        });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  //  ADMIN — désormais cloisonné à son tenant
  //
  //  Le bypass cross-tenant du TenantGuard n'est plus accordé au rôle ADMIN
  //  (administrateur d'UNE école) mais au seul SUPER_ADMIN (concepteur SaaS).
  //  Un ADMIN qui tente de lire les élèves d'une autre école est donc rejeté.
  // ─────────────────────────────────────────────────────────────────────────
  describe('ADMIN — cloisonné à son établissement', () => {
    it("ADMIN(A) ne peut PAS lire les élèves de l'école B (403)", async () => {
      const t = tokenFor(['ADMIN'], { ecoleId: ecoleA.toHexString() });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves?ecoleId=${ecoleB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`);
      expect(res.status).toBe(403);
    });
  });
});
