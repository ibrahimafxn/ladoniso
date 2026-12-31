import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { compare, hash } from 'bcryptjs';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SchoolsService } from '../src/schools/schools.service';
import {
  School,
  SchoolSchema,
  SchoolDocument,
} from '../src/schools/school.schema';
import { User, UserSchema, UserDocument } from '../src/auth/user.schema';
import {
  Section,
  SectionSchema,
  SectionDocument,
  CycleScolaire,
} from '../src/sections/section.schema';
import { UpdateMonEcoleDto } from '../src/schools/dto/update-mon-ecole.dto';
import { UpdateSchoolDto } from '../src/schools/dto/update-school.dto';
import { Role } from '../src/common/enums/roles.enum';

describe('Modification supervision — transactions école et direction', () => {
  let mongo: MongoMemoryReplSet;
  let db: Connection;
  let schools: Model<SchoolDocument>;
  let users: Model<UserDocument>;
  let sections: Model<SectionDocument>;
  let service: SchoolsService;
  const programmes = { bootstrap: jest.fn() };
  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    db = await mongoose.createConnection(mongo.getUri()).asPromise();
    schools = db.model(School.name, SchoolSchema) as Model<SchoolDocument>;
    users = db.model(User.name, UserSchema) as Model<UserDocument>;
    sections = db.model(Section.name, SectionSchema) as Model<SectionDocument>;
    await Promise.all([schools.init(), users.init(), sections.init()]);
    service = new SchoolsService(
      schools,
      users,
      {} as never,
      {} as never,
      {} as never,
      programmes as never,
      sections,
    );
  }, 120_000);
  afterAll(async () => {
    await db?.close();
    await mongo?.stop();
  });
  beforeEach(async () => {
    await Promise.all([
      schools.deleteMany({}),
      users.deleteMany({}),
      sections.deleteMany({}),
    ]);
    programmes.bootstrap.mockReset().mockResolvedValue({});
  });
  const fixture = () =>
    schools.create({
      nom: 'Clair de Lune',
      ville: 'Abidjan',
      pays: 'CI',
      typeEtablissement: 'primaire',
      adminEmail: 'direction@cdl.invalid',
      cycles: [CycleScolaire.PRIMAIRE],
      anneeScolaireActive: '2026-2027',
      trialEndsAt: new Date('2027-01-01'),
      provisioningStatus: 'ready',
      invitationStatus: 'failed',
      setupToken: 'old-invitation',
      setupTokenExpiresAt: new Date('2027-01-01'),
    });
  it('crée le compte manquant sans email et annule l’ancien lien d’invitation', async () => {
    const school = await fixture();
    const result = await service.updateById(String(school._id), {
      nom: 'Nouveau nom',
      adminEmail: school.adminEmail,
      adminPassword: 'a-valid-temporary-password',
    });
    const owner = await users.findOne({ email: school.adminEmail });
    expect(
      await compare('a-valid-temporary-password', owner!.passwordHash),
    ).toBe(true);
    expect(owner!.ecoleId).toBe(String(school._id));
    expect(owner!.roles).toEqual(['ADMIN']);
    expect(owner!.mustChangePassword).toBe(true);
    expect(result.adminCompteActif).toBe(true);
    expect(result.setupToken).toBeUndefined();
    const stored = await schools.collection.findOne({ _id: school._id });
    expect(stored!.setupToken).toBeNull();
    expect(stored!.setupTokenExpiresAt).toBeNull();
    expect(result.invitationStatus).toBeNull();
    expect(result.anneeScolaireActive).toBe('2026-2027');
    expect(result.trialEndsAt).toEqual(school.trialEndsAt);
    expect(
      (await schools.collection.findOne({ _id: school._id }))!.adminPassword,
    ).toBeUndefined();
  });
  it.each([Role.ADMIN, Role.DIRECTEUR])(
    'synchronise le nouvel email du %s sans modifier le mot de passe ou la MFA',
    async (role) => {
      const school = await fixture();
      const passwordHash = await hash('password-to-preserve', 4);
      const owner = await users.create({
        email: school.adminEmail,
        passwordHash,
        roles: [role],
        ecoleId: String(school._id),
        mfaSecret: 'existing-secret',
      });
      await service.updateById(String(school._id), {
        adminEmail: 'new-direction@cdl.invalid',
      });
      const after = await users.findById(owner._id);
      expect(after!.email).toBe('new-direction@cdl.invalid');
      expect(after!.passwordHash).toBe(passwordHash);
      expect(after!.mfaSecret).toBe('existing-secret');
      expect(after!.roles).toEqual([role]);
      expect((await schools.findById(school._id))!.adminEmail).toBe(
        after!.email,
      );
    },
  );
  it('refuse le courriel d’un parent de la même école sans mise à jour partielle', async () => {
    const school = await fixture();
    const parent = await users.create({
      email: 'parent@cdl.invalid',
      passwordHash: 'unmodified',
      roles: [Role.PARENT],
      ecoleId: String(school._id),
    });
    await expect(
      service.updateById(String(school._id), {
        nom: 'Do not save',
        adminEmail: parent.email,
      }),
    ).rejects.toThrow('déjà utilisé');
    expect(await schools.findById(school._id).lean()).toMatchObject({
      nom: school.nom,
      adminEmail: school.adminEmail,
    });
    expect(await users.findById(parent._id).lean()).toMatchObject({
      roles: [Role.PARENT],
      passwordHash: 'unmodified',
    });
  });
  it('crée un compte indépendant sans modifier le compte de l’autre école (ADR-034)', async () => {
    const school = await fixture();
    const otherSchool = new Types.ObjectId().toString();
    const other = await users.create({
      email: 'taken@other.invalid',
      passwordHash: 'unmodified',
      roles: [Role.ADMIN],
      ecoleId: otherSchool,
    });
    await service.updateById(String(school._id), {
      adminEmail: other.email,
      adminPassword: 'a-valid-temporary-password',
    });
    expect((await schools.findById(school._id))!.adminEmail).toBe(other.email);
    const owner = await users.findOne({
      email: other.email,
      ecoleId: String(school._id),
    });
    expect(owner!.roles).toEqual([Role.ADMIN]);
    expect(String(owner!._id)).not.toBe(String(other._id));
    expect(
      await compare('a-valid-temporary-password', owner!.passwordHash),
    ).toBe(true);
    expect(await users.findById(other._id).lean()).toMatchObject({
      email: other.email,
      ecoleId: otherSchool,
      roles: [Role.ADMIN],
      passwordHash: 'unmodified',
    });
  });
  it('n’écrase jamais le mot de passe d’un compte existant via le formulaire école', async () => {
    const school = await fixture();
    const owner = await users.create({
      email: school.adminEmail,
      passwordHash: 'preserve-me',
      roles: [Role.ADMIN],
      ecoleId: String(school._id),
    });
    await expect(
      service.updateById(String(school._id), {
        adminPassword: 'do-not-reset-existing-password',
      }),
    ).rejects.toThrow('existe déjà');
    expect((await users.findById(owner._id))!.passwordHash).toBe('preserve-me');
  });
  it('annule aussi la création du compte si la préparation des nouveaux programmes échoue', async () => {
    const school = await fixture();
    programmes.bootstrap.mockRejectedValueOnce(new Error('programme failure'));
    await expect(
      service.updateById(String(school._id), {
        typeEtablissement: 'maternelle_primaire',
        cycles: [CycleScolaire.MATERNELLE, CycleScolaire.PRIMAIRE],
        adminPassword: 'temporary-password-to-rollback',
      }),
    ).rejects.toThrow('programme failure');
    expect(await users.countDocuments({})).toBe(0);
    expect((await schools.findById(school._id))!.cycles).toEqual([
      CycleScolaire.PRIMAIRE,
    ]);
  });
  it('refuse de retirer le cycle d’une classe existante', async () => {
    const school = await fixture();
    await sections.create({
      ecoleId: school._id,
      nom: 'CP1 A',
      niveau: 'CP1',
      anneeScol: '2026-2027',
    });
    await expect(
      service.updateById(String(school._id), {
        typeEtablissement: 'prescolaire',
        cycles: [CycleScolaire.MATERNELLE],
      }),
    ).rejects.toThrow('déjà des classes');
    expect((await schools.findById(school._id))!.typeEtablissement).toBe(
      'primaire',
    );
  });
  it('attend la fin d’un envoi d’invitation avant de changer la direction', async () => {
    const school = await fixture();
    await schools.updateOne(
      { _id: school._id },
      { $set: { invitationLeaseUntil: new Date(Date.now() + 120_000) } },
    );
    await expect(
      service.updateById(String(school._id), {
        adminEmail: 'new@example.invalid',
        adminPassword: 'a-valid-temporary-password',
      }),
    ).rejects.toThrow('invitation est en cours');
    expect(await users.countDocuments({})).toBe(0);
    expect((await schools.findById(school._id))!.adminEmail).toBe(
      school.adminEmail,
    );
  });
  it('ne transmet pas les champs de supervision à la route directeur', async () => {
    const errors = await validate(
      plainToInstance(UpdateMonEcoleDto, {
        adminEmail: 'intruder@example.invalid',
        adminPassword: 'intruder-password',
        isDemo: true,
      }),
      { whitelist: true, forbidNonWhitelisted: true },
    );
    expect(errors.map((e) => e.property)).toEqual(
      expect.arrayContaining(['adminEmail', 'adminPassword', 'isDemo']),
    );
    expect(
      await validate(
        plainToInstance(UpdateSchoolDto, {
          adminEmail: 'owner@example.invalid',
          adminPassword: 'a-valid-password',
          isDemo: false,
        }),
        { whitelist: true, forbidNonWhitelisted: true },
      ),
    ).toHaveLength(0);
  });
  it('ne permet pas au directeur de supprimer le rattachement administratif', async () => {
    const school = await fixture();
    await expect(
      service.updateMonEcole(String(school._id), {
        ieppId: null,
        drenaId: null,
      }),
    ).rejects.toThrow('supervision');
  });

  it('retire les métadonnées des thèmes historiques et accepte leur modification', async () => {
    const school = await fixture();
    await schools.collection.updateOne(
      { _id: school._id },
      {
        $set: {
          theme: {
            _id: new Types.ObjectId(),
            preset: 'premium-noir-or',
            primary: '#123456',
          },
          allowedThemePresets: ['premium-noir-or'],
        },
      },
    );
    const profile = await service.findById(String(school._id));
    expect(
      (profile.theme as unknown as Record<string, unknown>)._id,
    ).toBeUndefined();
    expect(
      await validate(
        plainToInstance(UpdateSchoolDto, { theme: profile.theme }),
        { whitelist: true, forbidNonWhitelisted: true },
      ),
    ).toHaveLength(0);
    const updated = await service.updateById(String(school._id), {
      theme: { preset: 'standard-doniso' },
      allowedThemePresets: ['premium-noir-or', 'standard-doniso'],
    });
    expect(updated.theme!.preset).toBe('standard-doniso');
  });
  it('rétablir DONISO pour une école ne change pas le logo d’une autre école', async () => {
    const school = await fixture();
    const otherId = new Types.ObjectId();
    await schools.collection.insertOne({
      _id: otherId,
      nom: 'Autre école',
      adminEmail: 'other@example.invalid',
      ville: 'Abidjan',
      logoMinioPath: `schools/${otherId}/branding/logo.png`,
    });
    await schools.updateOne(
      { _id: school._id },
      { $set: { logoMinioPath: `schools/${school._id}/branding/logo.jpeg` } },
    );
    const updated = await service.updateById(String(school._id), {
      logoMinioPath: null,
    });
    expect(updated.logoMinioPath).toBeNull();
    expect(
      (await schools.collection.findOne({ _id: otherId }))!.logoMinioPath,
    ).toBe(`schools/${otherId}/branding/logo.png`);
  });
  it('permet d’effacer les coordonnées GPS uniquement ensemble', async () => {
    const school = await fixture();
    await service.updateById(String(school._id), {
      latitude: null,
      longitude: null,
    });
    expect((await schools.findById(school._id))!.latitude).toBeNull();
    await expect(
      service.updateById(String(school._id), { latitude: null, longitude: 5 }),
    ).rejects.toThrow('ensemble');
  });
});
