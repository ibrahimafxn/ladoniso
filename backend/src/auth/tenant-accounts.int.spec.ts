import { ResponsablesLiesService } from '../famille/responsables-lies.service';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Connection, Model, createConnection } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { hash } from 'bcryptjs';
import { User, UserSchema } from './user.schema';
import { School, SchoolSchema } from '../schools/school.schema';
import {
  ParentInvitation,
  ParentInvitationSchema,
} from '../invitations/parent-invitation.schema';
import {
  CampagneInscription,
  CampagneInscriptionSchema,
} from '../inscriptions/campagne-inscription.schema';
import { AuthService } from './auth.service';
import { InvitationsService } from '../invitations/invitations.service';
import { TenantAccountIndexService } from './tenant-account-index.service';
import { SupervisionAccountService } from './supervision-account.service';
import { MfaSecurityService } from './mfa-security.service';
import { CryptoService } from '../crypto/crypto.service';
import { TokenBlocklistService } from './token-blocklist.service';
import { LogsService } from '../logs/logs.service';
import { AdminAuditService } from '../admin/admin-audit.service';
import { UploadService } from '../upload/upload.service';
import { MailService } from '../mail/mail.service';
import { Role } from '../common/enums/roles.enum';

/** Base isolée : aucune lecture du .env ni des comptes réels. */
describe('Comptes indépendants par école et plateforme (MongoDB réel)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let module: TestingModule;
  let users: Model<User>;
  let schools: Model<School>;
  let invitations: Model<ParentInvitation>;
  let auth: AuthService;
  let service: InvitationsService;
  const email = 'parent@example.invalid';
  const passwordA = 'MotDePasseEcoleA123!';
  const passwordB = 'MotDePasseEcoleB456!';
  const passwordPlatform = 'MotDePassePlateforme789!';
  const schoolA = '65f000000000000000000001';
  const schoolB = '65f000000000000000000002';
  const schoolC = '65f000000000000000000003';
  let platformId: string;
  const config = new ConfigService({
    JWT_SECRET: 'test-secret-isolated-tenant-accounts-123456',
    ENCRYPTION_KEY: 'a'.repeat(64),
    APP_URL: 'https://app.example.invalid',
    SUPERVISION_ENV_ACCOUNT_ENABLED: 'true',
    SUPERVISION_EMAIL: email,
    SUPERVISION_PASSWORD: passwordPlatform,
  });
  const jwt = new JwtService({ secret: config.getOrThrow('JWT_SECRET') });

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await createConnection(mongo.getUri(), {
      autoIndex: false,
    }).asPromise();
    users = connection.model(User.name, UserSchema);
    schools = connection.model(School.name, SchoolSchema);
    invitations = connection.model(
      ParentInvitation.name,
      ParentInvitationSchema,
    );
    const campaigns = connection.model(
      CampagneInscription.name,
      CampagneInscriptionSchema,
    );
    module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: ResponsablesLiesService, useValue: { diffuser: jest.fn() } },
        InvitationsService,
        TenantAccountIndexService,
        SupervisionAccountService,
        MfaSecurityService,
        CryptoService,
        { provide: getModelToken(User.name), useValue: users },
        { provide: getModelToken(School.name), useValue: schools },
        {
          provide: getModelToken(ParentInvitation.name),
          useValue: invitations,
        },
        {
          provide: getModelToken(CampagneInscription.name),
          useValue: campaigns,
        },
        { provide: ConfigService, useValue: config },
        { provide: JwtService, useValue: jwt },
        {
          provide: TokenBlocklistService,
          useValue: {
            revokeAllForUser: jest.fn(),
            isRevoked: async () => false,
            getUserRevocationCutoff: async () => 0,
          },
        },
        {
          provide: LogsService,
          useValue: { logAudit: jest.fn(), log: jest.fn() },
        },
        { provide: AdminAuditService, useValue: { log: jest.fn() } },
        { provide: MailService, useValue: {} },
        { provide: UploadService, useValue: {} },
      ],
    }).compile();
    auth = module.get(AuthService);
    service = module.get(InvitationsService);
    await users.collection.createIndex({ email: 1 }, { unique: true });
    const platform = await users.create({
      email,
      roles: [Role.SUPER_ADMIN],
      ecoleId: null,
      passwordHash: await hash(passwordPlatform, 4),
      mfaSecret: 'PLATFORM-MFA-UNCHANGED',
    });
    platformId = platform.id;
    for (const [id, slug] of [
      [schoolA, 'ecole-a'],
      [schoolB, 'ecole-b'],
      [schoolC, 'ecole-c'],
    ]) {
      const school = new schools({
        _id: id,
        slug,
        nom: slug,
        pays: 'CI',
        statut: 'ACTIF',
      });
      await school.save({ validateBeforeSave: false });
      await invitations.create({
        token: `invitation-${slug}`,
        schoolId: school._id,
        isGroupCode: true,
        expiresAt: new Date(Date.now() + 86400000),
      });
    }
  });
  afterAll(async () => {
    await module?.close();
    await connection?.close();
    await mongo?.stop();
  });

  const accept = (slug: string, password: string) =>
    service.acceptInvitation(
      `invitation-${slug}`,
      slug,
      'Parent',
      'Test',
      email,
      '+2250102030405',
      password,
      { qualite: 'pere', telephone: '+2250102030405', autoriteParentale: true },
    );

  it('conserve l’index global si la création du nouvel index échoue', async () => {
    await users.collection.createIndex(
      { email: 1, ecoleId: 1 },
      { name: 'email_ecole_unique' },
    );
    await expect(
      module.get(TenantAccountIndexService).onModuleInit(),
    ).rejects.toThrow();
    expect(
      (await users.collection.indexes()).some(
        (i) => i.name === 'email_1' && i.unique,
      ),
    ).toBe(true);
    await users.collection.dropIndex('email_ecole_unique');
  });

  it('remplace l’index global seulement après installation du nouvel index, sans modifier le compte', async () => {
    const before = await users.findById(platformId).lean();
    await module.get(TenantAccountIndexService).onModuleInit();
    await module.get(TenantAccountIndexService).onModuleInit();
    const indexes = await users.collection.indexes();
    expect(indexes.some((i) => i.name === 'email_1')).toBe(false);
    expect(indexes.find((i) => i.name === 'email_ecole_unique')?.unique).toBe(
      true,
    );
    expect(await users.findById(platformId).lean()).toEqual(before);
  });

  it('accepte le lien WhatsApp dans deux écoles malgré le compte plateforme et émet des sessions séparées', async () => {
    const a = await accept('ecole-a', passwordA);
    const b = await accept('ecole-b', passwordB);
    const claimsA = jwt.verify(a.access_token);
    const claimsB = jwt.verify(b.access_token);
    expect(claimsA.sub).not.toBe(claimsB.sub);
    expect(claimsA.sub).not.toBe(platformId);
    expect(claimsA.ecole_id).toBe(schoolA);
    expect(claimsB.ecole_id).toBe(schoolB);
    expect(claimsA.realm_access.roles).toEqual([Role.PARENT]);
    expect(claimsA.mfa_required).toBe(false);
    expect(await users.countDocuments({ email })).toBe(3);
    await expect(
      users.create({ email, roles: [Role.SUPER_ADMIN], passwordHash: 'no' }),
    ).rejects.toMatchObject({ code: 11000 });
    const platform = await users.findById(platformId);
    expect(platform!.mfaSecret).toBe('PLATFORM-MFA-UNCHANGED');
    expect(platform!.roles).toEqual([Role.SUPER_ADMIN]);
  });

  it('sélectionne l’école avant le mot de passe et rejette les mots de passe des autres comptes', async () => {
    for (const [schoolId, password] of [
      [schoolA, passwordA],
      [schoolB, passwordB],
    ]) {
      const tokens = await auth.login({
        email,
        password,
        portal: 'ecole',
        schoolId,
        audience: 'family',
      });
      expect(jwt.verify(tokens.access_token).ecole_id).toBe(schoolId);
    }
    for (const password of [passwordB, passwordPlatform]) {
      await expect(
        auth.login({ email, password, portal: 'ecole', schoolId: schoolA }),
      ).rejects.toThrow('Identifiants invalides');
    }
    await expect(auth.login({ email, password: passwordA })).rejects.toThrow(
      'portail',
    );
    const platform = await auth.login({
      email,
      password: passwordPlatform,
      portal: 'ministere',
    });
    expect(jwt.verify(platform.access_token).sub).toBe(platformId);
    await expect(
      auth.login({ email, password: passwordA, portal: 'ministere' }),
    ).rejects.toThrow('Identifiants invalides');
  });

  it('refuse un doublon dans la même école sans remplacer son mot de passe', async () => {
    await expect(accept('ecole-a', passwordB)).rejects.toThrow(
      'dans cette école',
    );
    await expect(
      users.create({
        email,
        ecoleId: schoolA,
        passwordHash: 'no',
        roles: [Role.PARENT],
      }),
    ).rejects.toMatchObject({ code: 11000 });
    const tokens = await auth.login({
      email,
      password: passwordA,
      portal: 'ecole',
      schoolId: schoolA,
    });
    expect(jwt.verify(tokens.access_token).ecole_id).toBe(schoolA);
  });

  it('résiste à deux inscriptions simultanées dans la même école', async () => {
    const results = await Promise.allSettled([
      accept('ecole-c', passwordA),
      accept('ecole-c', passwordA),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await users.countDocuments({ email, ecoleId: schoolC })).toBe(1);
  });

  it('conserve le compte plateforme lors de sa synchronisation après création des parents', async () => {
    await module.get(SupervisionAccountService).onApplicationBootstrap();
    expect((await users.findById(platformId))!.roles).toEqual([
      Role.SUPER_ADMIN,
    ]);
    expect((await users.findOne({ email, ecoleId: schoolA }))!.roles).toEqual([
      Role.PARENT,
    ]);
  });

  it('distingue les enrôlements Authenticator de deux écoles avec le même email', async () => {
    const parentA = await users.findOne({ email, ecoleId: schoolA });
    const parentB = await users.findOne({ email, ecoleId: schoolB });
    const a = await auth.enrollMfa(parentA!.id);
    const b = await auth.enrollMfa(parentB!.id);
    expect(decodeURIComponent(a.otpauthUrl)).toContain('ecole-a - ' + email);
    expect(decodeURIComponent(b.otpauthUrl)).toContain('ecole-b - ' + email);
    const storedA = (await users.findById(parentA!.id))!.pendingMfaSecret!;
    const storedB = (await users.findById(parentB!.id))!.pendingMfaSecret!;
    expect(storedA).not.toBe(storedB);
    expect(() =>
      module.get(MfaSecurityService).reveal(parentB!.id, storedA),
    ).toThrow('ce compte');
  });
  it('permet une nouvelle inscription après suppression du seul compte parent local', async () => {
    const platform = await users.findById(platformId).lean();
    await users.deleteOne({ email, ecoleId: schoolA });
    const result = await accept('ecole-a', passwordA);
    expect(jwt.verify(result.access_token).ecole_id).toBe(schoolA);
    expect(await users.findById(platformId).lean()).toEqual(platform);
  });
});
