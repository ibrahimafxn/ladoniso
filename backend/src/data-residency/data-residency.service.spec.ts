import { ConfigService } from '@nestjs/config';
import {
  DataResidencyService,
  estConforme,
  parseZone,
  extraireHote,
} from './data-residency.service';

/** ConfigService factice piloté par un dictionnaire de valeurs. */
function makeConfig(values: Record<string, string>): ConfigService {
  return { get: (k: string) => values[k] } as unknown as ConfigService;
}

describe('data-residency — helpers purs', () => {
  it('estConforme : CI/CEDEAO conformes, HORS_ZONE/INCONNU non', () => {
    expect(estConforme('CI')).toBe(true);
    expect(estConforme('CEDEAO')).toBe(true);
    expect(estConforme('HORS_ZONE')).toBe(false);
    expect(estConforme('INCONNU')).toBe(false);
  });

  it('parseZone normalise et retombe sur INCONNU', () => {
    expect(parseZone('ci')).toBe('CI');
    expect(parseZone(' CEDEAO ')).toBe('CEDEAO');
    expect(parseZone(undefined)).toBe('INCONNU');
    expect(parseZone('france')).toBe('INCONNU');
  });

  it('extraireHote isole l’hôte d’une URI ou d’un endpoint', () => {
    expect(extraireHote('mongodb://admin:pw@db.doniso.ci:27017/x')).toBe(
      'db.doniso.ci',
    );
    expect(extraireHote('redis://:pw@cache.local:6379')).toBe('cache.local');
    expect(extraireHote('minio.local')).toBe('minio.local');
    expect(extraireHote('host:9000')).toBe('host');
    expect(extraireHote('')).toBe('non configuré');
  });
});

describe('DataResidencyService — dérivé de la config', () => {
  it('détecte les endpoints réels et flague les zones non déclarées', () => {
    const service = new DataResidencyService(
      makeConfig({
        MONGO_URI: 'mongodb://admin:pw@db.doniso.ci:27017/doniso',
        MINIO_ENDPOINT: 'storage.doniso.ci',
        REDIS_URL: 'redis://:pw@cache.doniso.ci:6379',
        // aucune zone déclarée → INCONNU → non conforme
      }),
    );
    const tb = service.getTableauBord();
    const db = tb.composants.find((c) => c.id === 'DB_PRINCIPALE');
    expect(db?.endpoint).toBe('db.doniso.ci');
    expect(db?.zone).toBe('INCONNU');
    expect(db?.zoneDeclaree).toBe(false);
    expect(tb.synthese.conforme).toBe(false);
    expect(tb.synthese.nbNonDeclares).toBe(3);
  });

  it('est conforme quand toutes les zones sont déclarées CEDEAO', () => {
    const service = new DataResidencyService(
      makeConfig({
        MONGO_URI: 'mongodb://localhost:27017/doniso',
        MINIO_ENDPOINT: 'localhost',
        REDIS_URL: 'redis://localhost:6379',
        RESIDENCY_ZONE_DB: 'CI',
        RESIDENCY_ZONE_STORAGE: 'CI',
        RESIDENCY_ZONE_CACHE: 'CEDEAO',
      }),
    );
    const tb = service.getTableauBord();
    expect(tb.synthese.conforme).toBe(true);
    expect(tb.synthese.nbNonConformes).toBe(0);
  });

  it('inclut la passerelle SMS uniquement si activée, et détecte un hors-zone', () => {
    const service = new DataResidencyService(
      makeConfig({
        MONGO_URI: 'mongodb://db/doniso',
        MINIO_ENDPOINT: 'minio',
        REDIS_URL: 'redis://cache',
        RESIDENCY_ZONE_DB: 'CI',
        RESIDENCY_ZONE_STORAGE: 'CI',
        RESIDENCY_ZONE_CACHE: 'CI',
        SMS_ENABLED: 'true',
        RESIDENCY_ZONE_SMS: 'HORS_ZONE',
      }),
    );
    const tb = service.getTableauBord();
    expect(tb.composants.some((c) => c.id === 'PASSERELLE_SMS')).toBe(true);
    expect(tb.synthese.nbNonConformes).toBe(1);
    expect(tb.synthese.conforme).toBe(false);
  });

  it('produit une attestation cohérente avec la synthèse', () => {
    const service = new DataResidencyService(
      makeConfig({ MONGO_URI: 'mongodb://db/x' }),
    );
    const att = service.getAttestation();
    expect(att.conforme).toBe(service.getTableauBord().synthese.conforme);
    expect(att.dateEmission).toBeTruthy();
  });
});
