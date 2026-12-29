import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { UserSchema } from '../auth/user.schema';
import { EleveSchema } from '../eleves/eleve.schema';
import { SchoolSchema } from '../schools/school.schema';
import { SectionSchema } from '../sections/section.schema';
import { SectionAccessService } from '../sections/section-access.service';
import { CoursSchema } from './cours.schema';
import { CoursService } from './cours.service';
import {
  EvaluationSchema,
  Trimestre,
  TypeEvaluation,
} from './evaluation.schema';
import { EvaluationsService } from './evaluations.service';
import { PeriodeClotureService } from './periode-cloture.service';

describe('Cours par matière au Mali', () => {
  let db: MongoMemoryServer;
  const conn = mongoose.createConnection();
  const cours = conn.model('Cours', CoursSchema);
  const schools = conn.model('School', SchoolSchema);
  const users = conn.model('User', UserSchema);
  const sections = conn.model('Section', SectionSchema);
  const pupils = conn.model('Eleve', EleveSchema);
  const notes = conn.model('Evaluation', EvaluationSchema);
  const service = new CoursService(
    cours,
    schools as any,
    sections,
    users,
    pupils,
    notes,
  );
  const grades = new EvaluationsService(
    notes as any,
    pupils as any,
    new SectionAccessService(sections as any, schools as any),
    { assertPeriodeOuverte: jest.fn() } as unknown as PeriodeClotureService,
    service,
  );
  const [a, b, t, u, s, p, q] = Array.from(
    { length: 7 },
    () => new Types.ObjectId(),
  );
  const ecoleId = String(a),
    anneeScol = '2026-2027';
  const prof = { userId: String(t), roles: ['ENSEIGNANT'] };
  const admin = { userId: String(new Types.ObjectId()), roles: ['DIRECTEUR'] };
  const dto = {
    sectionId: String(s),
    anneeScol,
    enseignants: [String(t)],
    coefficient: 3,
    libelle: 'Mathématiques',
  };
  beforeAll(async () => {
    db = await MongoMemoryServer.create();
    await conn.openUri(db.getUri());
    await cours.init();
    for (const id of [a, b])
      await schools.collection.insertOne({
        _id: id,
        adminEmail: String(id) + '@example.test',
        slug: String(id),
        pays: 'ML',
        anneeScolaireActive: anneeScol,
      });
    for (const [id, school] of [
      [t, a],
      [u, b],
    ])
      await users.collection.insertOne({
        _id: id,
        ecoleId: String(school),
        roles: prof.roles,
      });
    for (const [id, school] of [
      [s, a],
      [q, b],
    ])
      await sections.collection.insertOne({
        _id: id,
        ecoleId: school,
        anneeScol,
        active: true,
        niveau: 'ML_FOND2_9A',
        nom: '9A',
      });
    await pupils.collection.insertOne({
      _id: p,
      ecoleId: a,
      sectionId: s,
      actif: true,
    });
  }, 30000);
  afterAll(async () => {
    await conn.close();
    await db?.stop();
  });

  it('refuse une classe ou un professeur externe et les mutations du professeur', async () => {
    await expect(
      service.affecter(ecoleId, { ...dto, sectionId: String(q) }, admin),
    ).rejects.toThrow();
    await expect(
      service.affecter(ecoleId, { ...dto, enseignants: [String(u)] }, admin),
    ).rejects.toThrow();
    await expect(service.affecter(ecoleId, dto, prof)).rejects.toThrow();
  });
  it('isole les cours homonymes et les notes puis révoque immédiatement la saisie', async () => {
    await service.affecter(
      String(b),
      {
        ...dto,
        sectionId: String(q),
        enseignants: [String(u)],
        coefficient: 2,
      },
      admin,
    );
    await service.affecter(ecoleId, dto, admin);
    await service.affecter(
      ecoleId,
      { ...dto, libelle: 'Anglais', enseignants: [] },
      admin,
    );
    const data = await service.programme(ecoleId, anneeScol, prof);
    expect(data.cours.map((c) => c.libelle)).toEqual([dto.libelle]);
    expect(data.eleves).toHaveLength(1);
    expect(data.enseignants).toEqual([]);
    expect(data.cours[0].enseignants).toBeUndefined();
    await expect(
      service.programme(ecoleId, '2025-2026', prof),
    ).rejects.toThrow();
    const grade = {
      sectionId: String(s),
      anneeScol,
      eleveId: String(p),
      trimestre: Trimestre.T1,
      type: TypeEvaluation.EXERCICE,
      coefficient: 99,
      matiere: dto.libelle,
      note: 14,
    };
    const saved = await grades.create(ecoleId, prof, grade);
    expect(saved.coefficient).toBe(3);
    const other = await grades.create(ecoleId, admin, {
      ...grade,
      matiere: 'Anglais',
      type: TypeEvaluation.EXAMEN,
    });
    await expect(
      grades.create(ecoleId, prof, { ...grade, matiere: 'Anglais' }),
    ).rejects.toThrow();
    await expect(
      grades.update(String(other._id), ecoleId, prof, { matiere: dto.libelle }),
    ).rejects.toThrow();
    await expect(
      grades.update(String(saved._id), ecoleId, prof, {
        note: 16,
        coefficient: 50,
      }),
    ).resolves.toMatchObject({ note: 16, coefficient: 3 });
    expect(
      await grades.findByEleve(
        String(p),
        ecoleId,
        anneeScol,
        Trimestre.T1,
        prof,
      ),
    ).toHaveLength(1);
    await expect(
      service.affecter(ecoleId, { ...dto, coefficient: 2 }, admin),
    ).rejects.toThrow();
    await service.affecter(ecoleId, { ...dto, enseignants: [] }, admin);
    await expect(grades.create(ecoleId, prof, grade)).rejects.toThrow();
    await expect(
      grades.findByEleve(String(p), ecoleId, anneeScol, Trimestre.T1, prof),
    ).rejects.toThrow();
  });
});
