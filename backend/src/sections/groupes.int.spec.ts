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
  it('montre toutes les classes actives à la direction et borne les effectifs par école', async () => {
    const scope = { ecoleId, anneeScol, active: true, enseignantId: t };
    const demo = new Types.ObjectId();
    await sections.collection.insertMany([
      { ...scope, nom: '1A' },
      { ...scope, _id: demo, nom: '7A', sourceDemo: 'demo' },
      { ...scope, nom: '7B', isSynthetic: true },
      { ...scope, nom: '7C', ecoleId: autre },
      { ...scope, nom: '7D', anneeScol: '2025-2026' },
      { ...scope, nom: '7E', active: false },
      { ...scope, nom: '7F', enseignantId: autre },
    ]);
    await eleves.collection.insertMany([
      { ecoleId, sectionId: demo, actif: true, prenom: 'Ali' },
      { ecoleId, sectionId: demo, actif: false, prenom: 'Inactif' },
      { ecoleId: autre, sectionId: demo, actif: true, prenom: 'Autre' },
    ]);
    for (const role of ['ADMIN', 'DIRECTEUR']) {
      const user = { ...admin, roles: [role] };
      const { classes } = await service.classes(id, user);
      expect(classes.map((c) => [c.nom, c.effectif, c.demo])).toEqual([
        ['3A', 1, false],
        ['7A', 1, true],
        ['1A', 0, false],
        ['7F', 0, false],
        ['7B', 0, true],
      ]);
      const data = await service.lire(id, user, String(demo));
      expect(data.eleves.map((e) => e.prenom)).toEqual(['Ali']);
    }
    const profClasses = await service.classes(id, enseignant);
    expect(profClasses.classes.map((c) => c.nom)).toEqual([
      '3A',
      '7A',
      '1A',
      '7B',
    ]);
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
