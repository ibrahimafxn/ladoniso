import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Connection, createConnection, Types } from 'mongoose';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { School, SchoolSchema } from '../schools/school.schema';
import {
  DossierScolarite,
  DossierScolariteSchema,
} from './dossier-scolarite.schema';
import { Reinscription, ReinscriptionSchema } from './reinscription.schema';
import {
  TransfertClasse,
  TransfertClasseSchema,
} from './transfert-classe.schema';
import { InscriptionsService } from './inscriptions.service';
import { InscriptionsController } from './inscriptions.controller';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';

describe('Transfert intra-école', () => {
  jest.setTimeout(90000);
  let mongo: MongoMemoryReplSet;
  let db: Connection;
  let service: InscriptionsService;
  const oid = () => new Types.ObjectId();
  const ecoleId = oid(),
    autre = oid(),
    source = oid(),
    cible = oid(),
    externe = oid();
  const anneeScol = '2026-2027';
  const user = {
    userId: 'direction',
    prenom: 'Alice',
    nom: 'Test',
    roles: [Role.DIRECTEUR],
  };
  const dto = {
    sourceId: String(source),
    sectionId: String(cible),
    motif: '  Rééquilibrage  ',
  };
  const transfert = (id: Types.ObjectId, sectionId = cible) =>
    service.changerSection(
      String(ecoleId),
      String(id),
      { ...dto, sectionId: String(sectionId) },
      user,
    );

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    db = await createConnection(mongo.getUri('transfert_local')).asPromise();
    const students = db.model(Eleve.name, EleveSchema);
    const sections = db.model(Section.name, SectionSchema);
    const schools = db.model(School.name, SchoolSchema);
    const dossiers = db.model(DossierScolarite.name, DossierScolariteSchema);
    const reinscriptions = db.model(Reinscription.name, ReinscriptionSchema);
    const traces = db.model(TransfertClasse.name, TransfertClasseSchema);
    service = new InscriptionsService(
      students as never,
      sections as never,
      schools as never,
      reinscriptions as never,
      {} as never,
      {} as never,
      dossiers,
      traces,
    );
    await Promise.all(Object.values(db.models).map((model) => model.init()));
    await schools.collection.insertOne({
      _id: ecoleId,
      anneeScolaireActive: anneeScol,
    });
    await sections.collection.insertMany(
      [source, cible, externe].map((_id, i) => ({
        _id,
        ecoleId: i === 2 ? autre : ecoleId,
        nom: ['CP A', 'CP B', 'CP C'][i],
        active: true,
        anneeScol,
        capacite: 30,
        niveau: 'CP',
      })),
    );
  });
  afterAll(async () => {
    await db?.close();
    await mongo?.stop();
  });

  async function nouvelEleve() {
    const eleveId = oid();
    await db
      .model(Eleve.name)
      .collection.insertOne({
        _id: eleveId,
        ecoleId,
        sectionId: source,
        actif: true,
      });
    const data = { ecoleId, eleveId, anneeScol, sectionAffecteeId: source };
    await db.model(DossierScolarite.name).collection.insertMany([
      { ...data, numeroDossier: String(oid()), statut: 'INSCRIT' },
      {
        ...data,
        numeroDossier: String(oid()),
        statut: 'INSCRIT',
        anneeScol: '2025-2026',
      },
    ]);
    await db
      .model(Reinscription.name)
      .collection.insertOne({ ...data, statut: 'validee' });
    return eleveId;
  }

  it('réserve la mutation et son historique à la direction et aux admins', () => {
    for (const route of ['changerSection', 'historiqueTransferts'] as const) {
      expect(
        Reflect.getMetadata(ROLES_KEY, InscriptionsController.prototype[route]),
      ).toEqual([Role.DIRECTEUR, Role.ADMIN]);
    }
  });

  it('synchronise une seule fois les dossiers courants malgré deux demandes concurrentes', async () => {
    const id = await nouvelEleve();
    const results = await Promise.allSettled([transfert(id), transfert(id)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await db.model(Eleve.name).findById(id)).sectionId).toEqual(cible);
    for (const name of [DossierScolarite.name, Reinscription.name]) {
      expect(
        (await db.model(name).findOne({ eleveId: id, anneeScol }))
          .sectionAffecteeId,
      ).toEqual(cible);
    }
    expect(
      (
        await db
          .model(DossierScolarite.name)
          .findOne({ eleveId: id, anneeScol: '2025-2026' })
      ).sectionAffecteeId,
    ).toEqual(source);
    expect(
      await service.historiqueTransferts(String(ecoleId), String(id)),
    ).toEqual([
      expect.objectContaining({
        source: 'CP A',
        destination: 'CP B',
        auteur: 'Alice Test',
        motif: 'Rééquilibrage',
        anneeScol,
      }),
    ]);
    expect(
      await service.historiqueTransferts(String(autre), String(id)),
    ).toEqual([]);
  });

  it('refuse la même classe, une destination étrangère et une fiche d’une autre école', async () => {
    const id = await nouvelEleve();
    await expect(transfert(id, source)).rejects.toThrow('autre classe');
    await expect(transfert(id, externe)).rejects.toThrow('introuvable');
    await db.model(Eleve.name).updateOne({ _id: id }, { ecoleId: autre });
    await expect(transfert(id)).rejects.toThrow('Élève introuvable');
    expect(
      await db.model(TransfertClasse.name).countDocuments({ eleveId: id }),
    ).toBe(0);
  });

  it('annule le transfert entier si la trace échoue', async () => {
    const id = await nouvelEleve();
    const spy = jest
      .spyOn(db.model(TransfertClasse.name), 'create')
      .mockRejectedValueOnce(new Error('journal indisponible'));
    try {
      await expect(transfert(id)).rejects.toThrow('journal indisponible');
    } finally {
      spy.mockRestore();
    }
    expect((await db.model(Eleve.name).findById(id)).sectionId).toEqual(source);
    for (const name of [DossierScolarite.name, Reinscription.name]) {
      expect(
        (await db.model(name).findOne({ eleveId: id, anneeScol }))
          .sectionAffecteeId,
      ).toEqual(source);
    }
  });
});
