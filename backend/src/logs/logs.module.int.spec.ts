import { UploadService } from '../upload/upload.service';
/**
 * Test d'intégration — amorçage du module de journalisation.
 *
 * Les erreurs d'injection (provider oublié, modèle non enregistré, cycle
 * d'import) ne se voient NI à la compilation NI dans les tests unitaires, qui
 * instancient les services à la main. Elles ne surgissent qu'au démarrage de
 * l'application, en production. Ce test amorce le vrai graphe Nest.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { LogsModule } from './logs.module';
import { LogsService } from './logs.service';
import { LogsRollupService } from './logs-rollup.service';

describe('LogsModule — amorçage (intégration)', () => {
  let mongo: MongoMemoryServer;
  let moduleRef: TestingModule;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create({
      instance: { launchTimeout: 60_000 },
    });
    moduleRef = await Test.createTestingModule({
      imports: [
        // `AppModule` déclare ConfigModule en global ; AdminModule (importé par
        // LogsModule) en dépend. On reproduit la même condition.
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        ScheduleModule.forRoot(),
        MongooseModule.forRoot(mongo.getUri()),
        LogsModule,
      ],
    })
      .overrideProvider(UploadService)
      .useValue({ getSignedUrl: async () => null })
      .compile();
    await moduleRef.init();
  }, 120_000);

  afterAll(async () => {
    await moduleRef?.close();
    await mongo?.stop();
  });

  it('résout LogsService avec ses trois dépendances', () => {
    expect(moduleRef.get(LogsService)).toBeInstanceOf(LogsService);
  });

  it('résout le service de pré-agrégation et ses deux modèles', () => {
    expect(moduleRef.get(LogsRollupService)).toBeInstanceOf(LogsRollupService);
  });

  it('sert des statistiques vides sans planton ni pré-agrégat', async () => {
    const service = moduleRef.get(LogsService);
    const stats = await service.stats('6a48458200000000000000aa', {
      from: new Date(Date.now() - 3 * 86_400_000),
    });
    expect(stats.totaux.evenements).toBe(0);
    expect(stats.connexionsParJour.every((j) => j.reussies === 0)).toBe(true);
  });

  it('exécute le rollup quotidien sans erreur sur une base vide', async () => {
    const rollups = moduleRef.get(LogsRollupService);
    await expect(rollups.rollupQuotidien()).resolves.toBeUndefined();
  });
});
