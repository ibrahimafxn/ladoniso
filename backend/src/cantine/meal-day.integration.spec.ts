import { MongoMemoryServer } from 'mongodb-memory-server';
import { createConnection, Connection, Types } from 'mongoose';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { MealDay, MealDaySchema, MealDayService } from './meal-day.service';
import {
  CantineRepas,
  CantineRepasSchema,
  EtatRepas,
} from './cantine-repas.schema';
import { CantineRepasService } from './cantine-repas.service';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import {
  VieQuotidienne,
  VieQuotidienneSchema,
} from '../vie-quotidienne/vie-quotidienne.schema';
import { VieQuotidienneService } from '../vie-quotidienne/vie-quotidienne.service';
import { Role } from '../common/enums/roles.enum';

jest.setTimeout(60000);
describe('Registre partagé sur MongoDB', () => {
  let db: Connection, server: MongoMemoryServer;
  let days: MealDayService,
    meals: CantineRepasService,
    daily: VieQuotidienneService;
  const id = () => new Types.ObjectId().toHexString();
  const school = id(),
    child = id(),
    section = id(),
    actor = { userId: id() },
    parent = { userId: id(), roles: [Role.PARENT] };
  beforeAll(async () => {
    server = await MongoMemoryServer.create({ instance: { launchTimeout: 45000 } });
    db = await createConnection(server.getUri()).asPromise();
    const students = db.model(Eleve.name, EleveSchema);
    const records = db.model(CantineRepas.name, CantineRepasSchema);
    await records.init();
    days = new MealDayService(db.model(MealDay.name, MealDaySchema));
    meals = new CantineRepasService(records, students, days);
    daily = new VieQuotidienneService(
      db.model(VieQuotidienne.name, VieQuotidienneSchema),
      students,
      { getSectionIdsForUser: async () => null } as never,
      records,
      days,
    );
    await students.collection.insertOne({
      _id: new Types.ObjectId(child),
      ecoleId: new Types.ObjectId(school),
      sectionId: new Types.ObjectId(section),
      actif: true,
      parentIds: [new Types.ObjectId(parent.userId)],
      prenom: 'Test',
      nom: 'Élève',
    });
  });
  afterAll(async () => {
    await db?.close();
    await server?.stop();
  });

  it('rattache le repas seul au bon enfant sans note interne et conserve les corrections', async () => {
    const date = '2026-12-17';
    await meals.saisir(
      school,
      child,
      date,
      { etat: EtatRepas.ABSENT, notes: 'interne', revision: 0 },
      actor,
    );
    const report = await daily.getByEleveDate(child, date, school, parent);
    expect(report).toMatchObject({ cantineEtat: 'absent', mealOnly: true });
    expect(JSON.stringify(report)).not.toContain('interne');
    await expect(
      daily.getByEleve(child, school, { ...parent, userId: id() }),
    ).rejects.toThrow(ForbiddenException);
    await meals.saisir(
      school,
      child,
      date,
      { etat: EtatRepas.PARTIEL, revision: 1 },
      actor,
    );
    await expect(
      meals.saisir(
        school,
        child,
        date,
        { etat: EtatRepas.MANGE, revision: 1 },
        actor,
      ),
    ).rejects.toThrow(ConflictException);
    await daily.upsert(
      { eleveId: child, ecoleId: school, date, commentaire: 'Observation' },
      school,
      { ...actor, roles: [Role.DIRECTEUR] },
    );
    expect(await meals.getBySection(school, section, date)).toEqual([
      expect.objectContaining({ eleveId: child, etat: 'partiel', revision: 2 }),
    ]);
    const rows = await daily.getByEleve(child, school, parent);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      cantineEtat: 'partiel',
      commentaire: 'Observation',
    });
    const log = await meals.journal(school, date);
    expect(log.changes).toHaveLength(2);
    expect(log.changes[0]).toMatchObject({
      actor: actor.userId,
      before: 'absent',
      after: 'partiel',
      noteAfter: 'interne',
    });
    expect((await meals.journal(id(), date)).changes).toHaveLength(0);
  });
  it('bloque les trois écritures après clôture, puis trace la réouverture', async () => {
    const date = '2026-12-18';
    const close = () =>
      days.change(school, { date, closed: true }, actor.userId);
    await days.write(school, date, 'test', async () => {
      await expect(close()).rejects.toThrow(ConflictException);
    });
    await close();
    expect(await days.status(id(), date)).toEqual({ closed: false });
    await expect(
      meals.saisir(school, child, date, { etat: EtatRepas.MANGE }, actor),
    ).rejects.toThrow(ConflictException);
    await expect(
      meals.marquerSectionMange(school, section, date, actor),
    ).rejects.toThrow(ConflictException);
    await expect(
      daily.upsert({ ecoleId: school, eleveId: child, date }, school, {
        ...actor,
        roles: [Role.ATSEM],
      }),
    ).rejects.toThrow(ConflictException);
    await days.change(school, { date, closed: false }, actor.userId);
    expect(
      await meals.marquerSectionMange(school, section, date, actor),
    ).toEqual({ marques: 1 });
    expect((await meals.journal(school, date)).events).toHaveLength(2);
  });
});
