import { ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { School, SchoolDocument, SchoolSchema } from './school.schema';
import { SchoolsService } from './schools.service';
import { User, UserDocument, UserSchema } from '../auth/user.schema';
import {
  Section,
  SectionDocument,
  SectionSchema,
  NiveauSection,
} from '../sections/section.schema';
import {
  EcoleProgramme,
  EcoleProgrammeDocument,
  EcoleProgrammeSchema,
} from '../referentiel-ci/ecole-programme.schema';
import { ReferentielCiService } from '../referentiel-ci/referentiel-ci.service';

jest.setTimeout(60000);

describe('Création transactionnelle depuis la supervision', () => {
  let db: MongoMemoryReplSet;
  const connection = mongoose.createConnection();
  const schools = connection.model<SchoolDocument>(School.name, SchoolSchema);
  const users = connection.model<UserDocument>(User.name, UserSchema);
  const sections = connection.model<SectionDocument>(
    Section.name,
    SectionSchema,
  );
  const programmes = connection.model<EcoleProgrammeDocument>(
    EcoleProgramme.name,
    EcoleProgrammeSchema,
  );
  const mail = { sendSetupInvitation: jest.fn(), sendWelcome: jest.fn() };
  const service = new SchoolsService(
    schools,
    users,
    mail as never,
    {} as never,
    {} as never,
    new ReferentielCiService(programmes),
    sections,
  );
  const demande = () => ({
    creationKey: randomUUID(),
    nom: 'École des Arts',
    ville: 'Bouaké',
    typeEtablissement: 'primaire' as const,
    anneeScolaire: '2028-2029',
    adminEmail: 'direction@example.invalid',
    cpEnDeuxAns: true,
    initialClasses: [{ nom: 'CP1 A', capacite: 24, niveau: NiveauSection.CP1 }],
  });

  beforeAll(async () => {
    db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await connection.openUri(db.getUri(), { dbName: 'creation-ecole' });
    await Promise.all([
      schools.init(),
      users.init(),
      sections.init(),
      programmes.init(),
    ]);
  });
  beforeEach(async () => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    await Promise.all([
      schools.deleteMany({}),
      users.deleteMany({}),
      sections.deleteMany({}),
      programmes.deleteMany({}),
    ]);
  });
  afterAll(async () => {
    await connection.close();
    await db?.stop();
  });

  it('annule école, compte, programmes et classes si la dernière classe échoue', async () => {
    const dto = { ...demande(), adminPassword: 'Temporaire123!' };
    dto.initialClasses.push({
      nom: 'CP1 B',
      capacite: 25,
      niveau: NiveauSection.CP1,
    });
    const update = sections.updateOne.bind(sections);
    jest
      .spyOn(sections, 'updateOne')
      .mockImplementationOnce(update)
      .mockImplementationOnce(() => {
        throw new Error('panne classe');
      });
    await expect(service.create(dto)).rejects.toThrow('panne classe');
    expect(
      await Promise.all([
        schools.countDocuments(),
        users.countDocuments(),
        programmes.countDocuments(),
        sections.countDocuments(),
      ]),
    ).toEqual([0, 0, 0, 0]);
    const ecole = await service.create(dto);
    expect(ecole).toMatchObject({
      provisioningStatus: 'ready',
      adminCompteActif: true,
      anneeScolaireActive: '2028-2029',
    });
    expect(
      await users.countDocuments({
        ecoleId: String(ecole._id),
        roles: 'ADMIN',
      }),
    ).toBe(1);
    expect(
      await sections.countDocuments({
        ecoleId: ecole._id,
        anneeScol: '2028-2029',
      }),
    ).toBe(2);
    expect(
      await programmes.countDocuments({ ecoleId: ecole._id }),
    ).toBeGreaterThan(0);
    expect(mail.sendSetupInvitation).not.toHaveBeenCalled();
  });

  it('déduplique deux requêtes simultanées et refuse la réutilisation pour une autre école', async () => {
    const dto = demande();
    const [a, b] = await Promise.all([
      service.create(dto),
      service.create({ ...dto }),
    ]);
    expect(String(a._id)).toBe(String(b._id));
    expect(await schools.countDocuments()).toBe(1);
    expect(await sections.countDocuments()).toBe(1);
    expect(mail.sendSetupInvitation).toHaveBeenCalledTimes(1);
    expect(a).not.toHaveProperty('setupToken');
    expect(b).not.toHaveProperty('creationFingerprint');
    await expect(service.create({ ...dto, ville: 'Man' })).rejects.toThrow(
      ConflictException,
    );
    await expect(
      service.create({ ...demande(), adminEmail: 'DIRECTION@example.invalid' }),
    ).rejects.toThrow(ConflictException);
  });

  it('protège le code ministériel dans son pays même avec un autre email', async () => {
    await service.create({
      ...demande(),
      codeEtablissementMinisteriel: ' ab-123 ',
    });
    const autre = {
      ...demande(),
      adminEmail: 'autre@example.invalid',
      codeEtablissementMinisteriel: 'AB-123',
    };
    await expect(service.create(autre)).rejects.toThrow(/code ministériel/);
    await expect(
      service.create({
        ...autre,
        pays: 'ML',
        cycles: ['fondamental_1'],
        initialClasses: [{
          nom: '1re année A',
          capacite: 25,
          niveau: NiveauSection.ML_FOND1_1A,
        }],
        whatsappNumero: '78 04 50 50',
      }),
    ).resolves.toMatchObject({ pays: 'ML' });
    expect(await schools.countDocuments()).toBe(2);
  });

  it('sépare deux écoles homonymes, leurs programmes et leurs classes', async () => {
    const [a, b] = await Promise.all([
      service.create(demande()),
      service.create({
        ...demande(),
        pays: 'ML',
        cycles: ['fondamental_1'],
        initialClasses: [{
          nom: '1re année A',
          capacite: 25,
          niveau: NiveauSection.ML_FOND1_1A,
        }],
        whatsappNumero: '78 04 50 50',
        adminEmail: 'autre@example.invalid',
      }),
    ]);
    expect(a.slug).not.toEqual(b.slug);
    expect(await programmes.countDocuments({ ecoleId: b._id })).toBe(0);
    for (const ecole of [a, b])
      expect(await sections.countDocuments({ ecoleId: ecole._id })).toBe(1);
  });

  it('prépare COSSEF sans inviter, conserve le logo et permet le retrait puis le retour du thème', async () => {
    const pilote = {
      creationKey: randomUUID(),
      nom: 'COSSEF — Complexe scolaire bilingue Sékou Fofana',
      whatsappNumero: '+22376752429',
      ville: 'Bamako',
      pays: 'ML',
      typeEtablissement: 'mixte' as const,
      adminEmail: 'direction@example.invalid',
      cycles: ['prescolaire', 'fondamental_1', 'fondamental_2'],
      reporterInvitation: true,
      isDemo: true,
      logoCatalogue: 'cossef' as const,
      theme: { preset: 'cossef' as const },
      allowedThemePresets: ['standard-doniso' as const, 'cossef' as const],
    };
    const ecole = await service.create(pilote);
    const id = String(ecole._id);
    expect(String((await service.create(pilote))._id)).toBe(id);
    expect(ecole).toMatchObject({
      isDemo: true, invitationStatus: 'deferred', adminCompteActif: false,
      logoUrl: '/assets/schools/cossef.webp', theme: pilote.theme,
    });
    await service.retryPendingInvitations();
    await service.resendSetupEmail(pilote.adminEmail);
    expect(mail.sendSetupInvitation).not.toHaveBeenCalled();
    await service.updateById(id, {
      allowedThemePresets: ['standard-doniso'], theme: { preset: 'standard-doniso' },
    });
    expect(await service.getPublicLoginBranding(id)).toMatchObject({
      logoUrl: '/assets/schools/cossef.webp', allowedThemePresets: ['standard-doniso'],
    });
    await expect(service.updateMonEcole(id, { theme: pilote.theme })).rejects.toThrow();
    await service.updateById(id, { theme: pilote.theme, allowedThemePresets: pilote.allowedThemePresets });
    expect((await service.getPublicLoginBranding(id)).theme?.preset).toBe('cossef');
    await service.resendSetupEmail(pilote.adminEmail, id);
    expect(mail.sendSetupInvitation).toHaveBeenCalledTimes(1);
    await service.updateById(id, { logoMinioPath: null });
    expect((await service.getPublicLoginBranding(id)).logoUrl).toBeNull();
  });

  it('applique les paramètres maliens et normalise le WhatsApp à la création', async () => {
    const ecole = await service.create({
      ...demande(),
      pays: 'ML',
      ville: 'Bamako',
      nom: 'DS Dabo',
      whatsappNumero: '+223 78 04 50 50',
      adminEmail: 'direction@dsdabo.example',
      typeEtablissement: 'mixte',
      cycles: ['fondamental_1', 'fondamental_2', 'secondaire_general'],
      initialClasses: [
        { nom: '1re année A', capacite: 30, niveau: NiveauSection.ML_FOND1_1A },
        { nom: '7e année A', capacite: 30, niveau: NiveauSection.ML_FOND2_7A },
        { nom: '10e année A', capacite: 30, niveau: NiveauSection.ML_LYCEE_10 },
      ],
    });

    expect(ecole).toMatchObject({
      nom: 'DS Dabo',
      pays: 'ML',
      ville: 'Bamako',
      locale: 'fr-ML',
      timeZone: 'Africa/Bamako',
      devise: 'XOF',
      countryProfileVersion: 'ML-2026.1',
      whatsappNumero: '+22378045050',
      calendarNeedsValidation: true,
    });
  });

  it('refuse de créer une école malienne sans WhatsApp valide à huit chiffres', async () => {
    for (const whatsappNumero of [undefined, '7804505', '780450500', '+2250707070707']) {
      await expect(
        service.create({
          ...demande(),
          pays: 'ML',
          cycles: ['fondamental_1'],
          initialClasses: [],
          whatsappNumero,
        }),
      ).rejects.toThrow(/WhatsApp/);
    }
    expect(await schools.countDocuments()).toBe(0);
  });

  it('reprend le courriel après validation et conserve le lien si la création du directeur échoue', async () => {
    mail.sendSetupInvitation.mockRejectedValueOnce(new Error('SMTP'));
    const ecole = await service.create(demande());
    expect(ecole).toMatchObject({
      provisioningStatus: 'ready',
      invitationStatus: 'failed',
    });
    await service.deliverInvitation(String(ecole._id));
    const token = mail.sendSetupInvitation.mock.calls[0][0].setupToken;
    expect(mail.sendSetupInvitation.mock.calls[1][0].setupToken).toBe(token);
    const dto = { nom: 'Test', prenom: 'Direction', password: 'Direction123!' };
    jest
      .spyOn(users, 'create')
      .mockRejectedValueOnce(new Error('panne compte'));
    await expect(service.setup(token, dto)).rejects.toThrow('panne compte');
    expect(
      await schools.countDocuments({
        setupToken: token,
        adminCompteActif: false,
      }),
    ).toBe(1);
    await service.setup(token, dto);
    await expect(service.setup(token, dto)).rejects.toThrow(/invalide/);
    expect(
      await users.countDocuments({
        ecoleId: String(ecole._id),
        roles: 'DIRECTEUR',
      }),
    ).toBe(1);
  });
  it('ne prolonge pas un lien valide et renouvelle un lien expiré pour une ancienne école', async () => {
    const ecole = await service.create(demande());
    const expiration = new Date(Date.now() + 60_000);
    await schools.updateOne(
      { _id: ecole._id },
      {
        $unset: { provisioningStatus: 1 },
        $set: { setupTokenExpiresAt: expiration },
      },
    );
    await service.resendSetupEmail(demande().adminEmail);
    expect((await schools.findById(ecole._id))?.setupTokenExpiresAt).toEqual(
      expiration,
    );
    const token = mail.sendSetupInvitation.mock.calls[0][0].setupToken;
    expect(mail.sendSetupInvitation.mock.calls[1][0].setupToken).toBe(token);
    await schools.updateOne(
      { _id: ecole._id },
      { $set: { setupTokenExpiresAt: new Date(0) } },
    );
    await service.resendSetupEmail(demande().adminEmail);
    expect(mail.sendSetupInvitation.mock.calls[2][0].setupToken).not.toBe(
      token,
    );
  });

  it('préserve une activation survenue pendant un envoi SMTP tardif', async () => {
    mail.sendSetupInvitation.mockImplementationOnce(async ({ setupToken }) => {
      await service.setup(setupToken, {
        nom: 'Test',
        prenom: 'Direction',
        password: 'Direction123!',
      });
      throw new Error('délai SMTP dépassé');
    });
    const ecole = await service.create(demande());
    expect(await schools.findById(ecole._id)).toMatchObject({
      adminCompteActif: true,
      invitationStatus: null,
      invitationLeaseUntil: null,
    });
  });
});
