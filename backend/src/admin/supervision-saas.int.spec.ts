import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Connection, createConnection, Types } from 'mongoose';
import { randomUUID } from 'crypto';
import { School, SchoolSchema } from '../schools/school.schema';
import { User, UserSchema } from '../auth/user.schema';
import {
  Section,
  SectionSchema,
  NiveauSection,
} from '../sections/section.schema';
import {
  EcoleProgramme,
  EcoleProgrammeSchema,
} from '../referentiel-ci/ecole-programme.schema';
import { Drena, DrenaSchema } from '../referentiel-territorial/drena.schema';
import { Iepp, IeppSchema } from '../referentiel-territorial/iepp.schema';
import {
  Subscription,
  SubscriptionSchema,
} from '../subscriptions/subscription.schema';
import { Payment, PaymentSchema } from '../subscriptions/payment.schema';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Evaluation, EvaluationSchema } from '../evaluations/evaluation.schema';
import { Frais, FraisSchema } from '../frais/frais.schema';
import { AdminAudit, AdminAuditSchema } from './admin-audit.schema';
import { JournalAcces, JournalAccesSchema } from '../logs/journal-acces.schema';
import { SchoolsService } from '../schools/schools.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { ReferentielCiService } from '../referentiel-ci/referentiel-ci.service';
import { ReferentielTerritorialService } from '../referentiel-territorial/referentiel-territorial.service';
import { AdminService } from './admin.service';

jest.setTimeout(60_000);
describe('Supervision SaaS — persistance et invariants', () => {
  let mongo: MongoMemoryReplSet,
    db: Connection,
    schools: SchoolsService,
    subscriptions: SubscriptionsService,
    admin: AdminService,
    programmes: ReferentielCiService;
  const mail = {
    sendSetupInvitation: jest.fn(),
    sendPaiementConfirme: jest.fn(),
  };
  const upload = { getSignedUrl: jest.fn().mockResolvedValue(null) };
  const model = (name: string): any => db.model(name);
  const input = () => ({
    nom: 'École ivoirienne',
    ville: 'Abidjan',
    typeEtablissement: 'primaire' as const,
    adminEmail: 'direction@example.invalid',
    creationKey: randomUUID(),
    anneeScolaire: '2026-2027',
    initialClasses: [{ nom: 'CP1 A', niveau: NiveauSection.CP1, capacite: 30 }],
  });
  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    db = await createConnection(mongo.getUri()).asPromise();
    const schemas: Array<[string, any]> = [
      [School.name, SchoolSchema],
      [User.name, UserSchema],
      [Section.name, SectionSchema],
      [EcoleProgramme.name, EcoleProgrammeSchema],
      [Drena.name, DrenaSchema],
      [Iepp.name, IeppSchema],
      [Subscription.name, SubscriptionSchema],
      [Payment.name, PaymentSchema],
      [Eleve.name, EleveSchema],
      [Evaluation.name, EvaluationSchema],
      [Frais.name, FraisSchema],
      [AdminAudit.name, AdminAuditSchema],
      [JournalAcces.name, JournalAccesSchema],
    ];
    for (const [name, schema] of schemas) {
      db.model(name, schema);
      await model(name).init();
    }
    programmes = new ReferentielCiService(model(EcoleProgramme.name));
    schools = new SchoolsService(
      model(School.name),
      model(User.name),
      mail as never,
      new ReferentielTerritorialService(model(Drena.name), model(Iepp.name)),
      upload as never,
      programmes,
      model(Section.name),
    );
    subscriptions = new SubscriptionsService(
      model(Subscription.name),
      model(Payment.name),
      {} as never,
      {} as never,
      schools,
      mail as never,
    );
    admin = new AdminService(
      model(School.name),
      model(User.name),
      model(Eleve.name),
      model(Evaluation.name),
      model(Frais.name),
      model(AdminAudit.name),
      model(JournalAcces.name),
      { get: () => undefined } as never,
      model(Drena.name),
      model(Iepp.name),
      upload as never,
    );
  });
  beforeEach(async () => {
    for (const name of db.modelNames()) await model(name).deleteMany({});
    mail.sendSetupInvitation.mockReset().mockResolvedValue(undefined);
  });
  afterAll(async () => {
    await db?.close();
    await mongo?.stop();
  });
  it('initialise profil, programmes, année, classe et invitation sans doublons au rejeu', async () => {
    const drena = await model(Drena.name).create({
      nom: 'DRENA A',
      code: 'DA',
    });
    const iepp = await model(Iepp.name).create({
      nom: 'IEPP A',
      code: 'IA',
      drenaId: drena._id,
    });
    const dto = { ...input(), ieppId: iepp._id.toString() };
    const first = await schools.create(dto),
      second = await schools.create(dto);
    expect(first._id.toString()).toBe(second._id.toString());
    expect(first.provisioningStatus).toBe('ready');
    expect(first.invitationStatus).toBe('sent');
    expect(first.drenaId).toBe(drena._id.toString());
    expect(first.ieppId).toBe(iepp._id.toString());
    expect(first.countryProfileVersion).toBe('CI-2026.1');
    expect(first.anneesScolaires).toHaveLength(1);
    expect(await model(School.name).countDocuments()).toBe(1);
    expect(await model(Section.name).countDocuments()).toBe(1);
    expect(await model(EcoleProgramme.name).countDocuments()).toBeGreaterThan(
      0,
    );
    expect(mail.sendSetupInvitation).toHaveBeenCalledTimes(1);
  });
  it('refuse la réutilisation d’une clé pour un autre établissement', async () => {
    const dto = input();
    await schools.create(dto);
    await expect(schools.create({ ...dto, nom: 'Autre' })).rejects.toThrow(
      'Clé de création',
    );
  });
  it('un échec SMTP est visible et la reprise conserve le même lien valide', async () => {
    mail.sendSetupInvitation.mockRejectedValueOnce(new Error('SMTP down'));
    const school = await schools.create(input());
    expect(school.invitationStatus).toBe('failed');
    const token = (await model(School.name).findById(school._id)).setupToken;
    await schools.deliverInvitation(school._id.toString());
    const updated = await model(School.name).findById(school._id);
    expect(updated.invitationStatus).toBe('sent');
    expect(updated.setupToken).toBe(token);
  });
  it('un échec de programme reste reprenable sans doublon', async () => {
    const spy = jest
      .spyOn(programmes, 'bootstrap')
      .mockRejectedValueOnce(new Error('indisponible'));
    const dto = input();
    await expect(schools.create(dto)).rejects.toThrow('indisponible');
    expect(await model(School.name).countDocuments()).toBe(0);
    expect(await model(Section.name).countDocuments()).toBe(0);
    expect(mail.sendSetupInvitation).not.toHaveBeenCalled();
    const school = await schools.create(dto);
    expect(school.provisioningStatus).toBe('ready');
    expect(await model(School.name).countDocuments()).toBe(1);
    spy.mockRestore();
  });
  it('un abonnement expiré ne suspend pas une couverture renouvelée', async () => {
    const school = await schools.create(input()),
      id = school._id.toString();
    const old = await model(Subscription.name).create({
      ecoleId: id,
      plan: 'standard',
      statut: 'active',
      montant: 15000,
      dateDebut: new Date(Date.now() - 31 * 86400000),
      dateFin: new Date(Date.now() - 86400000),
    });
    await subscriptions.accorderManuel(id, 'standard', 30);
    expect(await subscriptions.expireCoverage(old)).toBe(false);
    expect((await model(School.name).findById(id)).statut).toBe('active');
  });
  it('un renouvellement ne lève qu’une suspension de facturation', async () => {
    const school = await schools.create(input()),
      id = school._id.toString();
    await schools.suspend(id);
    await subscriptions.accorderManuel(id, 'premium', 30);
    expect((await model(School.name).findById(id)).statut).toBe('suspended');
    await model(School.name).updateOne(
      { _id: id },
      { suspensionReason: 'billing' },
    );
    await subscriptions.accorderManuel(id, 'premium', 30);
    expect((await model(School.name).findById(id)).statut).toBe('active');
  });
  it('normalise le revenu annuel et ignore un pending plus récent', async () => {
    const school = await schools.create(input()),
      id = school._id.toString();
    await subscriptions.accorderManuel(id, 'standard', 365, 120000);
    await model(Subscription.name).create({
      ecoleId: id,
      plan: 'premium',
      statut: 'pending',
      montant: 25000,
    });
    const result = await subscriptions.getVueGlobale();
    expect(result.stats.abonnementsActifs).toBe(1);
    expect(result.stats.revenuNormalise30Jours).toBe(9863);
    expect(result.ecoles[0].abonnement!.statut).toBe('active');
  });
  it('verrouille les écritures concurrentes et libère le verrou après échec', async () => {
    const school = await schools.create(input()),
      id = school._id.toString();
    await schools.withCommercialLock(id, async () => {
      await expect(
        schools.withCommercialLock(id, async () => {}),
      ).rejects.toThrow('Opération en cours');
    });
    await expect(
      schools.withCommercialLock(id, async () => {
        throw new Error('test');
      }),
    ).rejects.toThrow('test');
    await expect(
      schools.withCommercialLock(id, async () => 'ok'),
    ).resolves.toBe('ok');
  });
  it('regroupe par identifiant DRENA et suit les renommages', async () => {
    const drena = await model(Drena.name).create({
        nom: 'Ancien nom',
        code: 'DA',
      }),
      school = await schools.create(input());
    await model(School.name).updateOne(
      { _id: school._id },
      { drenaId: drena._id.toString(), regionDrena: 'Ancien nom' },
    );
    await model(Drena.name).updateOne(
      { _id: drena._id },
      { nom: 'Nouveau nom' },
    );
    const directory = await admin.getSchoolDirectory({});
    expect(directory.zones[0].zone).toBe('Nouveau nom');
    expect(directory.items[0].regionDrena).toBe('Nouveau nom');
  });
  it('compte les inscriptions historiques et pondère les moyennes par élève', async () => {
    const school = await schools.create(input()),
      pupil = new Types.ObjectId(),
      other = new Types.ObjectId();
    await model(Eleve.name).collection.insertMany([
      { _id: pupil, ecoleId: school._id, actif: false },
      { _id: other, ecoleId: school._id, actif: true },
    ]);
    await db.collection('dossiers_scolarite').insertMany([
      {
        ecoleId: school._id,
        eleveId: pupil,
        anneeScol: '2024-2025',
        statut: 'INSCRIT',
      },
      {
        ecoleId: school._id,
        eleveId: pupil,
        anneeScol: '2024-2025',
        statut: 'INSCRIT',
      },
    ]);
    await model(Evaluation.name).collection.insertMany([
      {
        ecoleId: school._id,
        eleveId: pupil,
        anneeScol: '2024-2025',
        note: 20,
        bareme: 20,
        coefficient: 1,
      },
      {
        ecoleId: school._id,
        eleveId: pupil,
        anneeScol: '2024-2025',
        note: 0,
        bareme: 20,
        coefficient: 3,
      },
      {
        ecoleId: school._id,
        eleveId: other,
        anneeScol: '2024-2025',
        note: 15,
        bareme: 20,
        coefficient: 1,
      },
      {
        ecoleId: school._id,
        eleveId: other,
        anneeScol: '2024-2025',
        note: 15,
        bareme: 0,
        coefficient: 1,
      },
    ]);
    const result = await admin.getSchoolKpis(
      school._id.toString(),
      '2024-2025',
    );
    expect(result.effectifs.elevesActifs).toBe(1);
    expect(result.performance.moyenneAcademique).toBe(10);
    expect(result.performance.tauxReussite).toBe(50);
    expect(result.solvabilite.tauxRecouvrement).toBeNull();
  });
  it('un abonnement ne réactive pas une archive ; la restauration exige une réactivation explicite', async () => {
    const school = await schools.create(input());
    const id = school._id.toString();
    await schools.archive(id);
    await subscriptions.accorderManuel(id, 'standard', 30);
    expect((await model(School.name).findById(id)).statut).toBe('suspended');
    await expect(schools.activate(id)).rejects.toThrow('Restaurez');
    await schools.archive(id, true);
    expect((await model(School.name).findById(id)).statut).toBe('suspended');
    await schools.activate(id);
    expect((await model(School.name).findById(id)).statut).toBe('active');
  });
  it('expire un essai terminé sans couverture et trace le motif commercial', async () => {
    const school = await schools.create(input());
    const id = school._id.toString();
    await model(School.name).updateOne(
      { _id: id },
      { trialEndsAt: new Date(Date.now() - 86400000) },
    );
    await subscriptions.expireTrialCoverage(id);
    const updated = await model(School.name).findById(id);
    expect(updated.statut).toBe('suspended');
    expect(updated.suspensionReason).toBe('billing');
  });
});
