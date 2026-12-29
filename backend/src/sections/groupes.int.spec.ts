import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { SchoolSchema } from '../schools/school.schema';
import { SectionSchema } from './section.schema';
import { EleveSchema } from '../eleves/eleve.schema';
import { CoursSchema } from '../evaluations/cours.schema';
import { GroupesSchema } from './groupes.schema';
import { GroupesService } from './groupes.service';

describe('Groupes pédagogiques partagés', () => {
  let db: MongoMemoryServer;
  const conn = mongoose.createConnection();
  const schools = conn.model('School', SchoolSchema);
  const sections = conn.model('Section', SectionSchema);
  const eleves = conn.model('Eleve', EleveSchema);
  const cours = conn.model('Cours', CoursSchema);
  const groupes = conn.model('GroupesClasse', GroupesSchema);
  const service = new GroupesService(
    schools as any,
    sections,
    cours,
    eleves,
    groupes,
  );
  const [ecoleId, sectionId, t, p, autre, q, prof] = Array.from(
    { length: 7 },
    () => new Types.ObjectId(),
  );
  const anneeScol = '2026-2027',
    id = String(ecoleId),
    sid = String(sectionId);
  const admin = { userId: String(autre), roles: ['DIRECTEUR'] };
  const enseignant = { userId: String(t), roles: ['ENSEIGNANT'] };
  const groupe = { nom: 'Bleu', type: 'fixe' as const, membres: [String(p)] };
  const dto = {
    anneeScol,
    revision: 0,
    groupes: [
      groupe,
      { ...groupe, nom: 'Lecture', type: 'besoin' as const },
      { ...groupe, nom: 'Calcul', type: 'besoin' as const },
    ],
  };
  beforeAll(async () => {
    db = await MongoMemoryServer.create();
    await conn.openUri(db.getUri());
    await groupes.init();
    await schools.collection.insertOne({
      _id: ecoleId,
      anneeScolaireActive: anneeScol,
      pays: 'ML',
    });
    await sections.collection.insertOne({
      _id: sectionId,
      ecoleId,
      anneeScol,
      active: true,
      enseignantId: t,
      nom: '3A',
    });
    await eleves.collection.insertOne({
      _id: p,
      ecoleId,
      sectionId,
      actif: true,
      prenom: 'Ana',
      nom: 'Autre',
      dateNaissance: new Date(),
    });
    await eleves.collection.insertOne({
      _id: q,
      ecoleId: autre,
      sectionId,
      actif: true,
      prenom: 'Autre',
    });
    await cours.collection.insertOne({
      ecoleId,
      sectionId,
      anneeScol,
      enseignants: [prof],
    });
  }, 30000);
  afterAll(async () => {
    await conn.close();
    await db?.stop();
  });
  it('ne transmet que les prénoms de la classe aux enseignants affectés', async () => {
    for (const userId of [t, prof]) {
      const data = await service.lire(
        id,
        { ...enseignant, userId: String(userId) },
        sid,
      );
      expect(data.eleves).toEqual([{ _id: p, prenom: 'Ana' }]);
    }
  });
  it('refuse parent, autre professeur, autre classe et autre école', async () => {
    await expect(
      service.lire(id, { ...enseignant, roles: ['PARENT'] }, sid),
    ).rejects.toThrow();
    await expect(
      service.sauver(id, { ...enseignant, userId: String(autre) }, sid, dto),
    ).rejects.toThrow();
    await expect(service.lire(id, admin, String(autre))).rejects.toThrow();
    await expect(
      service.sauver(id, admin, sid, {
        ...dto,
        groupes: [{ ...groupe, membres: [String(q)] }],
      }),
    ).rejects.toThrow();
  });
  it('refuse les doublons, deux groupes fixes et une année obsolète', async () => {
    for (const nom of [' BLEU ', 'Vert'])
      await expect(
        service.sauver(id, admin, sid, {
          ...dto,
          groupes: [groupe, { ...groupe, nom }],
        }),
      ).rejects.toThrow();
    await expect(
      service.sauver(id, admin, sid, { ...dto, anneeScol: '2025-2026' }),
    ).rejects.toThrow();
  });
  it('partage la répartition, protège des écritures concurrentes et masque un départ', async () => {
    const result = await Promise.allSettled([
      service.sauver(id, enseignant, sid, dto),
      service.sauver(id, admin, sid, dto),
    ]);
    expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const saved = await service.lire(id, admin, sid);
    expect(saved.groupes).toEqual(dto.groupes);
    expect(saved.revision).toBe(1);
    await expect(
      service.sauver(id, admin, sid, { ...dto, revision: 1 }),
    ).resolves.toEqual({ revision: 2 });
    await expect(
      service.sauver(id, enseignant, sid, { ...dto, revision: 1 }),
    ).rejects.toThrow('répartition');
    await eleves.updateOne({ _id: p }, { $set: { actif: false } });
    expect(
      (await service.lire(id, admin, sid)).groupes.every(
        (g) => !g.membres.length,
      ),
    ).toBe(true);
  });
});
