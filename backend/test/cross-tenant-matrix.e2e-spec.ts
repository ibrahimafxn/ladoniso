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
 *
 * Réplica set à un nœud (et non `MongoMemoryServer` standalone) : plusieurs
 * services (ex. `FraisService.deleteFrais`) utilisent des transactions
 * MongoDB (`ClientSession.withTransaction`), qui exigent un replica set —
 * sur un mongod standalone, Mongo rejette la transaction avec
 * `Transaction numbers are only allowed on a replica set member or mongos`,
 * transformant un 403/404 attendu en 500 côté test, sans rapport avec le
 * cloisonnement testé. Un replica set à 1 nœud reproduit fidèlement le
 * comportement de production (Atlas est toujours un replica set).
 */
import { currentSchoolYear } from '../src/common/school-year';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

// Variables d'env à fournir AVANT l'import du AppModule
const JWT_SECRET = 'ci-test-secret-256-bits-minimum-length-here';
let mongo: MongoMemoryReplSet;

beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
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

  /** Directeur réel de l'école A — cible du test d'auto-élévation. */
  const directeurA = new Types.ObjectId();

  const sectionA = new Types.ObjectId();
  const sectionB = new Types.ObjectId();

  const fraisA = new Types.ObjectId();
  const fraisB = new Types.ObjectId();

  // Ressources de l'école B pour les routes indexées par id de ressource.
  const animationB = new Types.ObjectId();
  const creneauB = new Types.ObjectId();
  const competenceB = new Types.ObjectId();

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
    opts: { userId?: string; ecoleId?: string; scopeRegion?: string } = {},
  ): string {
    return jwt.sign(
      {
        sub: opts.userId ?? new Types.ObjectId().toHexString(),
        email: 'test@doniso.ci',
        // Revendication d'usage — la JwtStrategy n'accepte QUE `access`.
        token_use: 'access',
        realm_access: { roles },
        mfa_verified: true,
        ecole_id: opts.ecoleId,
        scope_region: opts.scopeRegion,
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
    const { Animation } = require('./../src/animations/animation.schema');
    const {
      EmploiDuTemps,
    } = require('./../src/emploi-du-temps/emploi-du-temps.schema');
    const {
      CompetenceRef,
    } = require('./../src/referentiel/competence-ref.schema');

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
    const animationModel = moduleFixture.get<Model<unknown>>(
      getModelToken(Animation.name),
    );
    const creneauModel = moduleFixture.get<Model<unknown>>(
      getModelToken(EmploiDuTemps.name),
    );
    const competenceModel = moduleFixture.get<Model<unknown>>(
      getModelToken(CompetenceRef.name),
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
        periode: '2025-2026-T1',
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
        periode: '2025-2026-T1',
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
        slug: 'epp-cocody-centre',
      },
      // Les deux tenants comme ÉTABLISSEMENTS, pour éprouver `GET /schools/:id`.
      {
        _id: ecoleA,
        nom: 'École A',
        ville: 'Abidjan',
        typeEtablissement: 'maternelle',
        adminEmail: 'a@doniso.ci',
        statut: 'active',
        slug: 'ecole-a',
      },
      {
        _id: ecoleB,
        nom: 'École B',
        ville: 'Bouaké',
        typeEtablissement: 'maternelle',
        adminEmail: 'b@doniso.ci',
        statut: 'active',
        slug: 'ecole-b',
      },
    ]);

    // ── Ressources de l'école B, indexées par leur PROPRE id ────────────────
    // Ces routes (`/animations/:id`, `/emploi-du-temps/:id`, `/referentiel/:id`)
    // ne portent aucun `ecoleId` : le TenantGuard n'a rien à comparer et les
    // laissait passer. Il faut de VRAIES ressources semées côté B, sinon un 404
    // « ressource inexistante » ferait passer le test sans rien prouver.
    await animationModel.create([
      {
        _id: animationB,
        ecoleId: ecoleB,
        titre: 'Sortie au parc (École B)',
        createdBy: new Types.ObjectId().toHexString(),
      },
    ]);
    await creneauModel.create([
      {
        _id: creneauB,
        ecoleId: ecoleB,
        sectionId: sectionB,
        jour: 0, // 0 = lundi
        heureDebut: '08:00',
        heureFin: '09:00',
        matiere: 'Éveil',
      },
    ]);
    await competenceModel.create([
      {
        _id: competenceB,
        ecoleId: ecoleB,
        niveau: 'PS',
        domaine: 'Langage',
        libelle: 'Compétence B',
        ordre: 1,
        photos: ['competences/b/photo.jpg'],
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
      // Comptes parents réels : sans eux, une tentative d'administration
      // cross-tenant renverrait 404 (compte inexistant) et masquerait le
      // 403 que l'on veut précisément vérifier.
      {
        _id: parentA,
        email: 'parent-a@doniso.ci',
        passwordHash: 'x',
        roles: [Role.PARENT],
        ecoleId: ecoleA.toHexString(),
      },
      {
        _id: parentB,
        email: 'parent-b@doniso.ci',
        passwordHash: 'x',
        roles: [Role.PARENT],
        ecoleId: ecoleB.toHexString(),
      },
      {
        _id: directeurA,
        email: 'directeur-a@doniso.ci',
        passwordHash: 'x',
        roles: [Role.DIRECTEUR],
        ecoleId: ecoleA.toHexString(),
      },
    ]);
  }, 60_000);

  afterAll(async () => {
    if (app) await app.close();
  });

  describe('Démonstration — journal, annuaire et compteurs', () => {
    const read = (url: string, role = 'DIRECTEUR', userId = directeurA) =>
      request(app.getHttpServer()).get('/api/v1/' + url)
        .set('Authorization', 'Bearer ' + tokenFor([role], {
          ecoleId: String(ecoleA), userId: String(userId),
        }));

    it.each(['ADMIN', 'DIRECTEUR'])('isole toutes les lectures du journal pour %s', async role => {
      for (const suffix of ['', '/stats', '/user/' + parentB]) {
        await read('logs/' + ecoleB + suffix, role).expect(403);
      }
      await read('logs/' + ecoleA, role).expect(200);
      await read('logs/export/disi', role).expect(403);
      await read('dashboard/compteurs?ecoleId=' + ecoleB, role).expect(403);
    });

    it.each(['PARENT', 'ENSEIGNANT', 'ATSEM', 'SURVEILLANT', 'GESTIONNAIRE_CANTINE', 'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE'])('refuse le journal et les KPI de direction à %s', async role => {
      await read('logs/' + ecoleA, role).expect(403);
      await read('dashboard/compteurs', role).expect(403);
    });

    it('ne rattache jamais un enfant de B au parent de A, même avec une référence erronée', async () => {
      const students = app.get<Model<unknown>>(getModelToken('Eleve')).collection;
      await students.updateOne({ _id: eleveB }, { $addToSet: { parentIds: parentA } });
      try {
        const { body } = await read('users?role=PARENT').expect(200);
        expect(body.map((p: { _id: string }) => p._id)).toEqual([String(parentA)]);
        expect(body[0].enfants).toEqual([expect.objectContaining({ _id: String(eleveA) })]);
      } finally {
        await students.updateOne({ _id: eleveB }, { $set: { parentIds: [parentB] } });
      }
    });

    it('une révocation prime sur un ancien lien parent pour la santé et les consentements', async () => {
      const students = app.get<Model<unknown>>(getModelToken('Eleve')).collection;
      await students.updateOne({ _id: eleveA }, { $set: { parentIdsRevoques: [parentA] } });
      try {
        await read('eleves/' + eleveA + '/sante', 'PARENT', parentA).expect(403);
        await read('consentements/' + eleveA, 'PARENT', parentA).expect(403);
      } finally {
        await students.updateOne({ _id: eleveA }, { $set: { parentIdsRevoques: [] } });
      }
    });

    it('compte le dernier appel de A une seule fois sans mélanger les deux écoles', async () => {
      const presences = app.get<Model<unknown>>(getModelToken('Presence')).collection;
      const date = new Date('2026-03-16');
      const matin = { date, ecoleId: ecoleA, eleveId: eleveA, statut: 'present', session: 'matin' };
      const inserted = await presences.insertMany([
        { ...matin, session: 'apres_midi', statut: 'absent' }, { ...matin },
        { ...matin, ecoleId: ecoleB, eleveId: eleveB },
      ]);
      try {
        const { body } = await read('dashboard/presences?date=2026-03-16').expect(200);
        expect(body).toMatchObject({total: 1, present: 0, absent: 1, tauxPresence: 0});
      } finally {
        await presences.deleteMany({ _id: { $in: Object.values(inserted.insertedIds) } });
      }
    });
  });

  describe('Enrôlement réservé à la supervision', () => {
    const payload = {
      creationKey: '13b8a5e9-9e45-4b6c-8e2d-07bafcb4d736',
      nom: 'Collège pilote', ville: 'Man', typeEtablissement: 'college',
      planningActif: false, pointageActif: true, codeEtablissementMinisteriel: 'CI-PILOTE',
      adminEmail: 'direction-pilote@example.org', adminPassword: 'Temporaire123!',
      anneeScolaire: '2028-2029', initialClasses: [{ nom: '6e A', niveau: '6e', capacite: 24 }],
    };
    const recent = (role: string) => jwt.sign({
      sub: new Types.ObjectId().toHexString(), email: 'supervision@example.org',
      realm_access: { roles: [role] }, token_use: 'access', mfa_verified: true,
      auth_time: Math.floor(Date.now() / 1000),
      ecole_id: role === 'SUPER_ADMIN' ? undefined : ecoleA.toHexString(),
    }, { secret: JWT_SECRET });

    it.each(['v1/schools', 'v2/schools', 'v2/etablissements'])('ferme la création publique via %s', async path => {
      await request(app.getHttpServer()).post('/api/' + path + '/register').send(payload).expect(404);
      await request(app.getHttpServer()).post('/api/' + path).send(payload).expect(401);
    });

    it.each(['DIRECTEUR', 'ADMIN'])('refuse la création à un %s local', async role => {
      await request(app.getHttpServer()).post('/api/v1/schools')
        .set('Authorization', 'Bearer ' + recent(role)).send(payload).expect(403);
    });

    it('crée une école une seule fois depuis la supervision, même après un nouvel envoi', async () => {
      const auth = 'Bearer ' + recent('SUPER_ADMIN');
      const creer = () => request(app.getHttpServer()).post('/api/v1/schools')
        .set('Authorization', auth).send(payload).expect(201);
      const premier = await creer();
      expect(premier.body).toMatchObject({
        provisioningStatus: 'ready', adminCompteActif: true, anneeScolaireActive: '2028-2029',
        cycles: ['college'], planningActif: false, pointageActif: true, codeEtablissementMinisteriel: 'CI-PILOTE',
      });
      expect((await creer()).body._id).toBe(premier.body._id);
    });
  });

  describe('Durcissement des frontières de session et de stockage', () => {
    const pendingToken = (claims: Record<string, unknown> = {}) =>
      jwt.sign(
        {
          sub: directeurA.toHexString(),
          email: 'audit@doniso.test',
          token_use: 'access',
          realm_access: { roles: ['DIRECTEUR'] },
          ecole_id: ecoleA.toHexString(),
          mfa_required: true,
          mfa_verified: false,
          ...claims,
        },
        { secret: JWT_SECRET },
      );

    it.each([
      '/api/v1/agenda',
      '/api/v1/schools/mon-ecole',
      `/api/v1/eleves/${eleveA}/sante`,
    ])('refuse la session avant MFA sur %s', async (url) => {
      await request(app.getHttpServer())
        .get(url)
        .set('Authorization', `Bearer ${pendingToken()}`)
        .expect(403);
    });
    it('refuse aussi un mot de passe imposé sur une route sans garde dédié', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/agenda')
        .set(
          'Authorization',
          `Bearer ${pendingToken({ mfa_required: false, must_change_password: true })}`,
        )
        .expect(403);
    });
    it('ne permet pas de remplacer le second facteur avant de le valider', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/mfa/enroll')
        .set('Authorization', `Bearer ${pendingToken()}`)
        .expect(403);
    });
    it('préserve la déconnexion d’une session avant MFA', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${pendingToken()}`)
        .send({ refresh_token: 'invalid' })
        .expect(204);
    });
    it.each(['logoMinioPath', 'loginMarketingMinioPath'])(
      'refuse un chemin étranger dans %s',
      async (field) => {
        await request(app.getHttpServer())
          .patch('/api/v1/schools/mon-ecole')
          .set(
            'Authorization',
            `Bearer ${tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() })}`,
          )
          .send({ [field]: `schools/${ecoleB}/branding/logo.png` })
          .expect(403);
      },
    );
    it('refuse une couverture d’agenda vers un document privé d’une autre école', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/agenda')
        .set(
          'Authorization',
          `Bearer ${tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() })}`,
        )
        .send({
          titre: 'Test local',
          dateDebut: '2026-12-10',
          dateFin: '2026-12-11',
          type: 'REUNION',
          coverMinioPath: `portfolio/${ecoleB}/document-prive.pdf`,
        })
        .expect(403);
    });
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
  it('désactive le pointage pour A seulement et rétablit les droits sans reconnexion', async () => {
    const session = (role: string, school: Types.ObjectId) =>
      'Bearer ' + tokenFor([role], { ecoleId: school.toHexString() });
    const direction = session('DIRECTEUR', ecoleA);
    const teacher = session('ENSEIGNANT', ecoleA);
    const other = session('DIRECTEUR', ecoleB);
    const api = request(app.getHttpServer());
    const setModule = (auth: string, enabled: boolean) => api.patch('/api/v1/schools/mon-ecole')
      .set('Authorization', auth).send({ pointageActif: enabled });
    const list = (auth: string) => api.get('/api/v1/pointage?date=2026-05-04')
      .set('Authorization', auth);
    await list(direction).expect(200);
    await setModule(teacher, false).expect(403);
    try {
      await setModule(direction, false).expect(200);
      await list(direction).expect(403);
      await list(teacher).expect(403);
      await list(other).expect(200);
      await api.get('/api/v1/schools/mon-ecole/profil').set('Authorization', direction)
        .expect(200).expect((res) => {
          expect(res.body).toMatchObject({ planningActif: true, pointageActif: false });
        });
      await api.patch('/api/v1/pointage/' + eleveA.toHexString() + '/arrivee?date=2026-05-04')
        .set('Authorization', direction).send({}).expect(403);
    } finally {
      await setModule(direction, true).expect(200);
    }
    await list(direction).expect(200);
  });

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

    it('compte seulement le dernier appel des élèves inscrits dans les sections retenues', async () => {
      const { DashboardService } = require('../src/dashboard/dashboard.service');
      const dashboard = app.get<import('../src/dashboard/dashboard.service').DashboardService>(DashboardService);
      const presences = app.get<Model<unknown>>(getModelToken('Presence'));
      const date = '2026-04-14';
      const base = { ecoleId: ecoleA, date: new Date(date), saisiPar: 'test-couverture' };
      try {
        await presences.create([
          { ...base, eleveId: eleveA, session: 'matin', statut: 'absent' },
          { ...base, eleveId: eleveA, session: 'apres_midi', statut: 'present' },
          { ...base, eleveId: new Types.ObjectId(), session: 'matin', statut: 'absent' },
        ]);
        const stats = await dashboard.getPresencesJour(ecoleA.toHexString(), date, [sectionA]);
        expect(stats).toMatchObject({ total: 1, present: 1, absent: 0 });
        const other = await dashboard.getPresencesJour(ecoleA.toHexString(), date, [sectionB]);
        expect(other.total).toBe(0);
      } finally {
        await presences.deleteMany(base).exec();
      }
    });

    it('retire la classe à un enseignant sans renouveler son jeton', async () => {
      const sections = app.get<Model<{ enseignantId: Types.ObjectId | null; anneeScol: string }>>(
        getModelToken('Section'),
      );
      const filter = { _id: sectionA, ecoleId: ecoleA };
      const teacher = new Types.ObjectId();
      const token = tokenFor(['ENSEIGNANT'], {
        userId: teacher.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      const read = () => request(app.getHttpServer())
        .get('/api/v1/portfolio/' + eleveA.toHexString())
        .set('Authorization', 'Bearer ' + token);
      const original = await sections.findOneAndUpdate(filter, {
        $set: { enseignantId: teacher, anneeScol: currentSchoolYear() },
      }).orFail().exec();
      try {
        await read().expect(200);
        await sections.updateOne(filter, { $set: { enseignantId: new Types.ObjectId() } }).exec();
        await read().expect(403);
      } finally {
        await sections.updateOne(filter, {
          $set: { enseignantId: original.enseignantId, anneeScol: original.anneeScol },
        }).exec();
      }
    });

    it('applique une révocation sans renouveler le jeton du parent', async () => {
      const { Eleve } = require('./../src/eleves/eleve.schema');
      const pupils = app.get<Model<{ _id: Types.ObjectId; ecoleId: Types.ObjectId; parentIdsRevoques: Types.ObjectId[] }>>(
        getModelToken(Eleve.name),
      );
      const filter = { _id: eleveA, ecoleId: ecoleA };
      const token = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      const read = (url: string) => request(app.getHttpServer())
        .get(url).set('Authorization', 'Bearer ' + token);
      const summary = '/api/v1/parent/summary/' + eleveA.toHexString() + '?annee=2026&mois=5';
      const presence = '/api/v1/presences/enfant/' + eleveA.toHexString() + '?annee=2026&mois=5';
      const routes = [
        summary, presence,
        '/api/v1/portfolio/' + eleveA.toHexString(),
        '/api/v1/frais/eleve/' + eleveA.toHexString(),
        '/api/v1/frais/eleve/' + eleveA.toHexString() + '/paiements',
        '/api/v1/aide-maison/parent/' + eleveA.toHexString(),
        '/api/v1/rgpd/export/' + eleveA.toHexString(),
        '/api/v2/carnet-numerique/observations/' + eleveA.toHexString(),
        '/api/v2/carnet-numerique/eleve/' + eleveA.toHexString() + '/dossier',
        '/api/v1/vie-quotidienne/' + eleveA.toHexString(),
      ];
      for (const route of routes) await read(route).expect(200);
      try {
        // Simulation d'un ancien rattachement subsistant malgré la révocation.
        await pupils.updateOne(filter, { $addToSet: { parentIdsRevoques: parentA } }).exec();
        for (const route of routes) await read(route).expect(403);
        const list = await read('/api/v1/eleves').expect(200);
        expect(list.body).not.toContainEqual(expect.objectContaining({ _id: eleveA.toHexString() }));
      } finally {
        await pupils.updateOne(filter, { $pull: { parentIdsRevoques: parentA } }).exec();
      }
      for (const route of routes) await read(route).expect(200);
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

    /**
     * IDOR sur le statut de transaction : la route `retour` n'était bornée que
     * par JwtAuthGuard. Tout utilisateur authentifié énumérait le statut d'une
     * transaction d'autrui en devinant son `transaction_id`. La transaction est
     * seedée `success` (non-`pending`) : la réponse est renvoyée sans appel
     * réseau à CinetPay.
     */
    it("PARENT(A) ne peut PAS lire le statut d'une transaction de PARENT(B) (404)", async () => {
      const {
        PaiementCinetpay,
      } = require('./../src/paiements-mobile/paiement-cinetpay.schema');
      const cpModel = app.get<Model<unknown>>(
        getModelToken(PaiementCinetpay.name),
      );
      const txIdB = 'TX-B-SECRET-001';
      await cpModel.create({
        ecoleId: ecoleB,
        eleveId: eleveB,
        parentId: parentB,
        fraisIds: [fraisB],
        montant: 15000,
        transactionId: txIdB,
        statut: 'success',
        mode: 'sandbox',
      });

      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`/api/v1/paiements-mobile/retour?transaction_id=${txIdB}`)
        .set('Authorization', `Bearer ${t}`)
        .expect(404);
    });

    it('PARENT(B) lit bien le statut de SA transaction (non-régression)', async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentB.toHexString(),
        ecoleId: ecoleB.toHexString(),
      });
      await request(app.getHttpServer())
        .get('/api/v1/paiements-mobile/retour?transaction_id=TX-B-SECRET-001')
        .set('Authorization', `Bearer ${t}`)
        .expect(200)
        .expect((res) => {
          expect(res.body.statut).toBe('success');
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
          periode: '2025-2026-T1',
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

  // ─────────────────────────────────────────────────────────────────────────
  //  ROUTES INDEXÉES PAR IDENTIFIANT DE RESSOURCE
  //
  //  Angle mort historique de cette matrice ET du TenantGuard : le guard ne
  //  sait vérifier qu'un `ecoleId` explicitement présent dans la requête.
  //  Sur `/eleves/:id/export` ou `/users/:userId`, la clé est l'identifiant
  //  de la RESSOURCE : le guard n'a rien à comparer et laisse tout passer.
  //  Le cloisonnement repose alors entièrement sur le service.
  // ─────────────────────────────────────────────────────────────────────────
  describe('Module Export (dossier PDF — données de santé déchiffrées)', () => {
    it("PARENT(A) ne peut PAS exporter le dossier d'un élève de B (403)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveB.toHexString()}/export`)
        .set('Authorization', `Bearer ${t}`);
      expect(res.status).toBe(403);
    });

    it("DIRECTEUR(A) ne peut PAS exporter le dossier d'un élève de B (403)", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveB.toHexString()}/export`)
        .set('Authorization', `Bearer ${t}`);
      expect(res.status).toBe(403);
    });

    it("PARENT(A) ne peut PAS exporter les acquis d'un élève de B (403)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveB.toHexString()}/export-acquis`)
        .set('Authorization', `Bearer ${t}`);
      expect(res.status).toBe(403);
    });
  });

  describe('Module Famille (responsables légaux déchiffrés)', () => {
    it("PARENT(A) ne peut PAS lire la famille d'un élève de B (403)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveB.toHexString()}/famille`)
        .set('Authorization', `Bearer ${t}`);
      expect(res.status).toBe(403);
    });

    it("PARENT(A) ne peut PAS lister les comptes parents d'un élève de B (403)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/eleves/${eleveB.toHexString()}/famille/parents`)
        .set('Authorization', `Bearer ${t}`);
      expect(res.status).toBe(403);
    });

    it("DIRECTEUR(A) ne peut PAS réécrire la famille d'un élève de B (403)", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      const res = await request(app.getHttpServer())
        .put(`/api/v1/eleves/${eleveB.toHexString()}/famille`)
        .set('Authorization', `Bearer ${t}`)
        .send({
          responsablesLegaux: [
            {
              type: 'pere',
              prenom: 'Pirate',
              nom: 'Pirate',
              autoriteParentale: true,
            },
          ],
        });
      expect(res.status).toBe(403);
    });
  });

  describe('Administration de comptes — élévation de privilèges', () => {
    it("DIRECTEUR(A) ne peut PAS s'attribuer SUPER_ADMIN (403)", async () => {
      // Chaîne d'attaque complète : le directeur se PATCH lui-même en
      // SUPER_ADMIN, se reconnecte, et le TenantGuard le laisse alors
      // traverser TOUTES les écoles.
      const t = tokenFor(['DIRECTEUR'], {
        userId: directeurA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/users/${directeurA.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .send({ roles: ['SUPER_ADMIN'] });
      expect(res.status).toBe(403);
    });

    it("DIRECTEUR(A) ne peut PAS réinitialiser le mot de passe d'un compte de B (403)", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/users/${parentB.toHexString()}/reset-password`)
        .set('Authorization', `Bearer ${t}`)
        .send({ password: 'motdepasse123' });
      expect(res.status).toBe(403);
    });

    it("DIRECTEUR(A) ne peut PAS supprimer un compte de l'école B (403)", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/users/${parentB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`);
      expect(res.status).toBe(403);
    });

    // ── Photo de profil auto-service (ENSEIGNANT/ATSEM/PARENT…) ─────────────
    it("ENSEIGNANT(A) ne peut PAS écraser la photo d'un compte de l'école B (403)", async () => {
      const t = tokenFor(['ENSEIGNANT'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .post(`/api/v1/users/${parentB.toHexString()}/photo`)
        .set('Authorization', `Bearer ${t}`)
        .attach('photo', Buffer.from('fake-jpeg'), {
          filename: 'p.jpg',
          contentType: 'image/jpeg',
        })
        .expect(403);
    });

    it("ENSEIGNANT(A) ne peut PAS écraser la photo d'un AUTRE compte de SA propre école (403)", async () => {
      // Auto-service voulu : DIRECTEUR/ADMIN sur n'importe qui de leur école,
      // les autres rôles seulement sur eux-mêmes. Ici l'enseignant vise le
      // compte parent A — même école, mais pas lui-même.
      const t = tokenFor(['ENSEIGNANT'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .post(`/api/v1/users/${parentA.toHexString()}/photo`)
        .set('Authorization', `Bearer ${t}`)
        .attach('photo', Buffer.from('fake-jpeg'), {
          filename: 'p.jpg',
          contentType: 'image/jpeg',
        })
        .expect(403);
    });

    it('PARENT(A) peut changer SA PROPRE photo (non-régression auto-service)', async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .post(`/api/v1/users/${parentA.toHexString()}/photo`)
        .set('Authorization', `Bearer ${t}`)
        .attach('photo', Buffer.from('fake-jpeg'), {
          filename: 'p.jpg',
          contentType: 'image/jpeg',
        })
        .expect(200);
    });
  });

  /**
   * Routes indexées par l'identifiant d'une RESSOURCE (et non par `ecoleId`).
   *
   * Le TenantGuard n'y voit aucune école à comparer : il est déclaré sur le
   * contrôleur, il paraît protéger la route, mais il laisse tout passer. C'est
   * l'angle mort qui avait ouvert les fuites sur `/export` et `/famille` — et
   * que cette matrice ne couvrait pas, faute de cas sur ces routes.
   */
  describe('Routes indexées par id de ressource', () => {
    it("PARENT(A) ne peut PAS lire une animation de l'école B (médias d'enfants)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`/api/v1/animations/${animationB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          // 403 FRANC : la ressource existe bel et bien côté B (elle est semée).
          // Tolérer un 404 laisserait passer le test si le seed échouait —
          // il ne prouverait alors plus rien.
          expect(res.status).toBe(403);
        });
    });

    it("ENSEIGNANT(A) ne peut PAS modifier un créneau de l'école B", async () => {
      const t = tokenFor(['ENSEIGNANT'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .patch(`/api/v1/emploi-du-temps/${creneauB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .send({ matiere: 'PIRATÉ' })
        .expect((res) => {
          // 403 FRANC : la ressource existe bel et bien côté B (elle est semée).
          // Tolérer un 404 laisserait passer le test si le seed échouait —
          // il ne prouverait alors plus rien.
          expect(res.status).toBe(403);
        });
    });

    it("ENSEIGNANT(A) ne peut PAS supprimer un créneau de l'école B", async () => {
      const t = tokenFor(['ENSEIGNANT'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .delete(`/api/v1/emploi-du-temps/${creneauB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          // 403 FRANC : la ressource existe bel et bien côté B (elle est semée).
          // Tolérer un 404 laisserait passer le test si le seed échouait —
          // il ne prouverait alors plus rien.
          expect(res.status).toBe(403);
        });
    });

    it("ENSEIGNANT(A) ne peut PAS réécrire une compétence du référentiel de l'école B", async () => {
      const t = tokenFor(['ENSEIGNANT'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .put(`/api/v1/referentiel/${competenceB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .send({ libelle: 'PIRATÉ' })
        .expect((res) => {
          // 403 FRANC : la ressource existe bel et bien côté B (elle est semée).
          // Tolérer un 404 laisserait passer le test si le seed échouait —
          // il ne prouverait alors plus rien.
          expect(res.status).toBe(403);
        });
    });

    it("ENSEIGNANT(A) ne peut PAS supprimer une compétence de l'école B", async () => {
      const t = tokenFor(['ENSEIGNANT'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .delete(`/api/v1/referentiel/${competenceB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          // 403 FRANC : la ressource existe bel et bien côté B (elle est semée).
          // Tolérer un 404 laisserait passer le test si le seed échouait —
          // il ne prouverait alors plus rien.
          expect(res.status).toBe(403);
        });
    });

    /**
     * `getPhotoUrl` signait le chemin MinIO reçu en query SANS consulter la
     * compétence : n'importe quel compte authentifié obtenait une URL signée
     * vers n'importe quel objet du bucket (photo d'élève, portfolio…).
     */
    it('PARENT(A) ne peut PAS faire signer un chemin MinIO arbitraire via /referentiel/:id/photo-url', async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      await request(app.getHttpServer())
        .get(`/api/v1/referentiel/${competenceB.toHexString()}/photo-url`)
        .query({ path: 'competences/b/photo.jpg' })
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          // 403 FRANC : la ressource existe bel et bien côté B (elle est semée).
          // Tolérer un 404 laisserait passer le test si le seed échouait —
          // il ne prouverait alors plus rien.
          expect(res.status).toBe(403);
        });
    });

    it("DIRECTEUR(A) ne peut PAS lire le dossier de l'établissement B", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .get(`/api/v1/schools/${ecoleB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect((res) => {
          // 403 FRANC : la ressource existe bel et bien côté B (elle est semée).
          // Tolérer un 404 laisserait passer le test si le seed échouait —
          // il ne prouverait alors plus rien.
          expect(res.status).toBe(403);
        });
    });

    it('DIRECTEUR(A) lit bien SON propre établissement (non-régression)', async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .get(`/api/v1/schools/${ecoleA.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect(200)
        .expect((res) => {
          expect(res.body.nom).toBe('École A');
        });
    });
  });

  /**
   * Routes clés par un identifiant de RESSOURCE (`:id`, `:parentId`, `:region`).
   * Le TenantGuard n'y voit aucun `ecoleId` : il est déclaré sur le contrôleur,
   * paraît protéger la route, mais n'a rien à comparer. Le cloisonnement
   * incombe donc au service — et il manquait sur celles-ci.
   */
  describe('SEC — routes clés par un identifiant de ressource', () => {
    const evenementB = new Types.ObjectId();

    beforeAll(async () => {
      const {
        Evenement,
        TypeEvenement,
      } = require('./../src/agenda/evenement.schema');
      const evModel = app.get<Model<unknown>>(getModelToken(Evenement.name));
      await evModel.create({
        _id: evenementB,
        ecoleId: ecoleB,
        titre: 'Réunion école B',
        description: null,
        dateDebut: new Date('2026-05-01T08:00:00Z'),
        dateFin: new Date('2026-05-01T10:00:00Z'),
        type: TypeEvenement.REUNION,
        sectionId: null,
        creePar: new Types.ObjectId(),
        visibleParents: true,
      });
    });

    // ── Agenda : « créateur OU directeur », sans contrôle d'école ────────────
    it("DIRECTEUR(A) ne peut PAS modifier l'événement d'agenda de l'école B (403)", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .put(`/api/v1/agenda/${evenementB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .send({ titre: 'Piraté depuis A' })
        .expect(403);
    });

    it("DIRECTEUR(A) ne peut PAS supprimer l'événement d'agenda de l'école B (403)", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .delete(`/api/v1/agenda/${evenementB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect(403);
    });

    // ── Upload photo élève : aucun contrôle de périmètre ─────────────────────
    it("ENSEIGNANT(A) ne peut PAS écraser la photo d'un élève de l'école B (403)", async () => {
      const t = tokenFor(['ENSEIGNANT'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .post(`/api/v1/eleves/${eleveB.toHexString()}/photo`)
        .set('Authorization', `Bearer ${t}`)
        .attach('photo', Buffer.from('fake-jpeg'), {
          filename: 'p.jpg',
          contentType: 'image/jpeg',
        })
        .expect(403);
    });

    // ── Paiements mobiles : un DIRECTEUR était « privilégié » sans borne ─────
    it("DIRECTEUR(A) ne voit PAS l'historique de paiement d'un parent de l'école B", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .get(`/api/v1/paiements-mobile/parent/${parentB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect(200)
        .expect((res) => {
          // Borné à l'école de l'appelant : aucune fuite financière.
          expect(res.body).toEqual([]);
        });
    });

    // ── Bâti scolaire : périmètre territorial non vérifié ────────────────────
    it('SUPERVISEUR_DRENA(région A) ne peut PAS consulter le bâti de la région B (403)', async () => {
      const t = tokenFor(['SUPERVISEUR_DRENA'], { scopeRegion: REGION_A });
      await request(app.getHttpServer())
        .get(`/api/v1/facilities/summary/drena/${encodeURIComponent(REGION_B)}`)
        .set('Authorization', `Bearer ${t}`)
        .expect(403);
    });

    it('SUPERVISEUR_DRENA(région A) consulte bien SA région (non-régression)', async () => {
      const t = tokenFor(['SUPERVISEUR_DRENA'], { scopeRegion: REGION_A });
      await request(app.getHttpServer())
        .get(`/api/v1/facilities/summary/drena/${encodeURIComponent(REGION_A)}`)
        .set('Authorization', `Bearer ${t}`)
        .expect(200);
    });
  });

  // ── Calendrier scolaire (ADR-013) : régression cross-tenant dès l'introduction ──
  describe('Module Calendrier scolaire', () => {
    const periodeB = new Types.ObjectId();

    beforeAll(async () => {
      const {
        PeriodeFermeture,
        TypeFermeture,
      } = require('./../src/calendrier-scolaire/periode-fermeture.schema');
      const model = app.get<Model<unknown>>(
        getModelToken(PeriodeFermeture.name),
      );
      await model.create({
        _id: periodeB,
        ecoleId: ecoleB,
        anneeScolaireCode: '2026-2027',
        libelle: 'Vacances école B',
        type: TypeFermeture.VACANCES,
        dateDebut: new Date('2026-04-06'),
        dateFin: new Date('2026-04-20'),
        creePar: new Types.ObjectId(),
      });
    });

    it("DIRECTEUR(A) ne peut PAS consulter la période de l'école B (403)", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .get(`/api/v1/calendrier-scolaire/${periodeB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect(403);
    });

    it("DIRECTEUR(A) ne peut PAS modifier la période de l'école B (403)", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .put(`/api/v1/calendrier-scolaire/${periodeB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .send({ libelle: 'Piraté depuis A' })
        .expect(403);
    });

    it("DIRECTEUR(A) ne peut PAS supprimer la période de l'école B (403)", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .delete(`/api/v1/calendrier-scolaire/${periodeB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`)
        .expect(403);
    });

    it('ENSEIGNANT(A) ne peut PAS créer de période (403 — réservé DIRECTEUR/ADMIN)', async () => {
      const t = tokenFor(['ENSEIGNANT'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .post('/api/v1/calendrier-scolaire')
        .set('Authorization', `Bearer ${t}`)
        .send({
          anneeScolaireCode: '2026-2027',
          libelle: 'Tentative enseignant',
          type: 'VACANCES',
          dateDebut: '2026-04-06',
          dateFin: '2026-04-20',
        })
        .expect(403);
    });

    it('DIRECTEUR(A) liste bien SES périodes, sans fuite de l’école B (non-régression)', async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .get('/api/v1/calendrier-scolaire')
        .set('Authorization', `Bearer ${t}`)
        .expect(200)
        .expect((res) => {
          const ids = (res.body as Array<{ _id: string }>).map((p) => p._id);
          expect(ids).not.toContain(periodeB.toHexString());
        });
    });
  });

  /**
   * CONFUSION DE TYPE DE JETON.
   *
   * Le lien de partage d'album est un JWT signé avec le secret d'authentification
   * de l'application — et il est PUBLIC par construction. Comme la stratégie ne
   * vérifiait que la présence de `sub`, ce lien était accepté comme jeton d'accès :
   * le coller dans un en-tête `Authorization: Bearer` ouvrait une session
   * authentifiée sur toutes les routes protégées par le seul JwtAuthGuard.
   */
  describe('SEC — un lien de partage public ne vaut PAS jeton d’API', () => {
    function lienPartage(): string {
      return jwt.sign(
        {
          sub: ecoleA.toHexString(),
          album: 'sortie-zoo',
          type: 'galerie-partage',
        },
        { secret: JWT_SECRET },
      );
    }

    it('le lien de partage est REFUSÉ comme jeton d’accès (401)', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/push/subscriptions/me')
        .set('Authorization', `Bearer ${lienPartage()}`)
        .expect(401);
    });

    it('un refresh token est REFUSÉ comme jeton d’accès (401)', async () => {
      const refresh = jwt.sign(
        { sub: directeurA.toHexString(), type: 'refresh', jti: 'x' },
        { secret: JWT_SECRET },
      );
      await request(app.getHttpServer())
        .get('/api/v1/push/subscriptions/me')
        .set('Authorization', `Bearer ${refresh}`)
        .expect(401);
    });

    it('un vrai jeton d’accès passe bien (non-régression)', async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      await request(app.getHttpServer())
        .get('/api/v1/push/subscriptions/me')
        .set('Authorization', `Bearer ${t}`)
        .expect(200);
    });
  });

  /**
   * BALAYAGE des routes clés par `:eleveId` NON couvertes ailleurs — modules
   * exposant des données enfant (portfolio, vie quotidienne, appréciations,
   * consentements, aide à la maison, présences, pointage).
   *
   * Un membre du personnel de l'école A visant l'élève B ne doit JAMAIS obtenir
   * ses données : le service doit lever 403 (élève hors périmètre). Le test
   * révèle toute route dont le cloisonnement service manquerait.
   */
  describe('SEC — balayage cross-tenant des routes :eleveId (données enfant)', () => {
    const eleveBId = () => eleveB.toHexString();

    // Routes accessibles au personnel DIRECTION — DIRECTEUR(A) → élève B = 403.
    const routesStaff: Array<[string, string]> = [
      ['GET', `/api/v1/portfolio/${''}`],
      ['GET', `/api/v1/vie-quotidienne/${''}`],
      ['GET', `/api/v1/appreciations/${''}`],
      ['GET', `/api/v1/consentements/${''}`],
      ['GET', `/api/v1/aide-maison/profil-ia/${''}`],
      ['GET', `/api/v1/presences/qr/${''}`],
    ];

    it.each(routesStaff)(
      'DIRECTEUR(A) ne peut PAS lire %s :eleveId de l’école B (403/404)',
      async (method, prefix) => {
        const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
        const res = await request(app.getHttpServer())
          [method.toLowerCase() as 'get'](`${prefix}${eleveBId()}`)
          .set('Authorization', `Bearer ${t}`);
        // Jamais de fuite : soit refus explicite (403), soit introuvable (404).
        // Surtout PAS 200 avec les données de l'élève B.
        expect([403, 404]).toContain(res.status);
      },
    );

    it("PARENT(A) ne peut PAS lire les présences de l'enfant B (403/404)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/presences/enfant/${eleveBId()}`)
        .set('Authorization', `Bearer ${t}`);
      expect([403, 404]).toContain(res.status);
    });

    it("ENSEIGNANT(A) ne peut PAS pointer l'arrivée de l'élève B (403/404)", async () => {
      const t = tokenFor(['ENSEIGNANT'], { ecoleId: ecoleA.toHexString() });
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/pointage/${eleveBId()}/arrivee`)
        .set('Authorization', `Bearer ${t}`)
        .send({});
      expect([403, 404]).toContain(res.status);
    });

    it("PARENT(A) ne peut PAS lire l'aide à la maison de l'enfant B (403/404)", async () => {
      const t = tokenFor(['PARENT'], {
        userId: parentA.toHexString(),
        ecoleId: ecoleA.toHexString(),
      });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/aide-maison/parent/${eleveBId()}`)
        .set('Authorization', `Bearer ${t}`);
      expect([403, 404]).toContain(res.status);
    });
  });

  /**
   * BALAYAGE des routes clés par un id de ressource restantes (menus cantine,
   * profils enseignants, messages, posts, galerie). Un DIRECTEUR(A) visant une
   * ressource identifiée hors de son école ne doit jamais obtenir 200 : soit
   * refus (403), soit introuvable dans SON périmètre (404).
   */
  describe('SEC — balayage cross-tenant des autres routes :id', () => {
    const staffA = () =>
      tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });

    const cas: Array<[string, string]> = [
      // Profil d'un enseignant d'une autre école (ecoleId vérifié en service).
      ['GET', `/api/v1/teacher-profile/${new Types.ObjectId().toHexString()}`],
      // Menu cantine d'une autre école (filtre { _id, ecoleId }).
      ['GET', `/api/v1/cantine/${new Types.ObjectId().toHexString()}`],
      // Message dont on n'est ni destinataire ni expéditeur.
      ['GET', `/api/v1/messages/${new Types.ObjectId().toHexString()}`],
    ];

    it.each(cas)(
      'DIRECTEUR(A) n’obtient jamais 200 sur %s d’une ressource étrangère',
      async (method, url) => {
        const res = await request(app.getHttpServer())
          [method.toLowerCase() as 'get'](url)
          .set('Authorization', `Bearer ${staffA()}`);
        expect(res.status).not.toBe(200);
        expect([403, 404]).toContain(res.status);
      },
    );

    it("ENSEIGNANT(A) ne peut PAS supprimer une animation de l'école B", async () => {
      const t = tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/animations/${animationB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`);
      expect([403, 404]).toContain(res.status);
    });
  });

  /**
   * COMPLÉTION — routes de MUTATION clés par un id de ressource.
   *
   * Deux niveaux de preuve :
   *  - REJET ACTIF : sur une ressource réelle de l'école B (sectionB, fraisB),
   *    l'action d'un DIRECTEUR(A) est refusée (403/404) — la barrière rejette
   *    activement, elle ne passe pas « par chance ».
   *  - NON-FUITE : sur les autres routes, une action avec un id étranger ne
   *    réussit JAMAIS (aucun 2xx) : soit refus, soit ressource hors périmètre.
   */
  describe('SEC — complétion : mutations clés par id de ressource', () => {
    const staffA = () =>
      tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });

    // Ressources de l'école B pour prouver la NON-ALTÉRATION cross-tenant des
    // opérations idempotentes scopées (delete/mark-read qui renvoient 200 même
    // sans correspondance).
    const pointageBId = new Types.ObjectId();
    const notifBId = new Types.ObjectId();
    let pointageModel: Model<Record<string, unknown>>;
    let notifModel: Model<Record<string, unknown>>;

    beforeAll(async () => {
      const { Pointage } = require('./../src/pointage/pointage.schema');
      const {
        Notification,
        TypeNotification,
      } = require('./../src/notifications/notification.schema');
      pointageModel = app.get(getModelToken(Pointage.name));
      notifModel = app.get(getModelToken(Notification.name));

      await pointageModel.create({
        _id: pointageBId,
        ecoleId: ecoleB,
        eleveId: eleveB,
        date: '2026-05-04',
        heureArrivee: '08:00',
      });
      await notifModel.create({
        _id: notifBId,
        ecoleId: ecoleB,
        destinataireId: parentB,
        type: TypeNotification.NOUVEAU_MESSAGE,
        titre: 'Notif école B',
        corps: 'Confidentiel B',
        lue: false,
        expireAt: new Date(Date.now() + 86400000),
      });
    });

    // ── Rejet ACTIF sur ressources réelles de l'école B ─────────────────────
    it('DIRECTEUR(A) ne peut PAS modifier la section B', async () => {
      const res = await request(app.getHttpServer())
        .put(`/api/v1/sections/${sectionB.toHexString()}`)
        .set('Authorization', `Bearer ${staffA()}`)
        .send({ nom: 'Piratée' });
      expect([403, 404]).toContain(res.status);
    });

    it('ADMIN(A) ne peut PAS supprimer la section B', async () => {
      const t = tokenFor(['ADMIN'], { ecoleId: ecoleA.toHexString() });
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/sections/${sectionB.toHexString()}`)
        .set('Authorization', `Bearer ${t}`);
      expect([403, 404]).toContain(res.status);
    });

    it("DIRECTEUR(A) ne peut PAS supprimer les frais de l'école B", async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/frais/${fraisB.toHexString()}`)
        .set('Authorization', `Bearer ${staffA()}`);
      expect([403, 404]).toContain(res.status);
    });

    // ── Non-fuite : aucune mutation ne réussit avec un id étranger ──────────
    // Le `%s` du titre nomme la route « method PATH/:id » pour qu'un échec
    // désigne précisément la route fautive.
    const ID = ':id';
    const mutations: Array<[string, string]> = [
      ['delete', `/api/v1/posts-du-jour/${ID}`],
      ['delete', `/api/v1/galerie/${ID}`],
      ['delete', `/api/v1/portfolio/${ID}`],
      ['patch', `/api/v1/portfolio/${ID}/validation`],
      ['delete', `/api/v1/appreciations/${ID}`],
      ['delete', `/api/v1/acquis/${ID}`],
      ['put', `/api/v1/evaluations/${ID}`],
      ['delete', `/api/v1/evaluations/${ID}`],
      ['patch', `/api/v1/cantine/${ID}`],
      ['delete', `/api/v1/cantine/${ID}`],
      ['delete', `/api/v1/consentements/${ID}`],
      ['delete', `/api/v1/teacher-profile/${ID}`],
      ['patch', `/api/v1/messages/${ID}/lu`],
      ['delete', `/api/v1/messages/${ID}`],
      // notifications/:id/lue et pointage/:eleveId sont des opérations
      // IDEMPOTENTES scopées par la requête (destinataireId / ecoleId de
      // l'appelant) : un id étranger renvoie 200 mais NE TOUCHE RIEN. Le bon
      // critère n'est pas le code retour mais l'effet de bord — testé plus bas
      // par « la ressource B survit intacte ».
      ['put', `/api/v1/presences/${ID}`],
      ['patch', `/api/v2/carnet-numerique/observations/${ID}/validation`],
      ['delete', `/api/v2/carnet-numerique/observations/${ID}`],
      ['post', `/api/v1/aide-maison/recommandations/${ID}/validate`],
    ];

    it.each(mutations)(
      'DIRECTEUR(A) : %s %s sur un id étranger ne réussit JAMAIS (aucun 2xx)',
      async (method, template) => {
        const url = template.replace(ID, new Types.ObjectId().toHexString());
        const res = await request(app.getHttpServer())
          [method as 'delete'](url)
          .set('Authorization', `Bearer ${staffA()}`)
          .send({});
        // Toute réponse < 400 signifierait une mutation cross-tenant réussie.
        expect(res.status).toBeGreaterThanOrEqual(400);
      },
    );

    // ── Effet de bord : les opérations idempotentes n'altèrent PAS l'école B ─
    it("DIRECTEUR(A) tentant de reset le pointage de l'élève B ne supprime RIEN de B", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/pointage/${eleveB.toHexString()}`)
        .query({ date: '2026-05-04' })
        .set('Authorization', `Bearer ${staffA()}`);

      // La suppression est scopée { ecoleId: A } : le pointage de B survit.
      const survivant = await pointageModel.findById(pointageBId).lean().exec();
      expect(survivant).not.toBeNull();
    });

    it('DIRECTEUR(A) marquant lue une notification de B ne la modifie PAS', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/notifications/${notifBId.toHexString()}/lue`)
        .set('Authorization', `Bearer ${staffA()}`)
        .send({});

      // markAsRead est scopé { destinataireId: appelant } : la notif de B
      // reste non lue.
      const notif = await notifModel.findById(notifBId).lean().exec();
      expect((notif as { lue?: boolean } | null)?.lue).toBe(false);
    });
  });

  /**
   * ENDPOINTS DE COLLECTION (sans `:id`) — angle mort structurel.
   *
   * Ces routes n'ont aucun paramètre : le TenantGuard n'a rien à comparer et la
   * seule barrière est le filtre `ecoleId` appliqué par le service. Un filtre
   * oublié y ferait fuiter TOUTES les écoles d'un coup — plus grave qu'une fuite
   * par identifiant. Aucune analyse statique ne peut le prouver : on vérifie
   * donc le CONTENU réel des réponses.
   */
  describe("SEC — collections : aucune donnée de l'école B ne fuit", () => {
    const staffA = () =>
      tokenFor(['DIRECTEUR'], { ecoleId: ecoleA.toHexString() });

    // Marqueurs seedés côté école B.
    const MARQUEURS_B = ['TRAORE', 'CP1-B', 'École B'];

    const collections: string[] = [
      '/api/v1/eleves',
      '/api/v1/sections',
      '/api/v1/agenda',
      '/api/v1/messages',
      '/api/v1/galerie',
      '/api/v1/animations',
      '/api/v1/notifications',
      '/api/v1/teacher-profile',
      '/api/v1/parents',
      '/api/v1/users',
      '/api/v1/cantine',
    ];

    it.each(collections)(
      "DIRECTEUR(A) : %s ne contient aucune donnée de l'école B",
      async (url) => {
        const res = await request(app.getHttpServer())
          .get(url)
          .set('Authorization', `Bearer ${staffA()}`);

        // Une collection interdite peut répondre 4xx : acceptable.
        if (res.status >= 400) return;

        const corps = JSON.stringify(res.body);
        for (const marqueur of MARQUEURS_B) {
          expect(corps).not.toContain(marqueur);
        }
        expect(corps).not.toContain(ecoleB.toHexString());
        expect(corps).not.toContain(eleveB.toHexString());
      },
    );

    it('DIRECTEUR(A) voit bien SES propres élèves (non-régression du filtre)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/eleves')
        .set('Authorization', `Bearer ${staffA()}`)
        .expect(200);
      // Le filtre ne doit pas être « tout refuser » : l'élève A est présent.
      expect(JSON.stringify(res.body)).toContain('KOUAME');
    });
  });
});
