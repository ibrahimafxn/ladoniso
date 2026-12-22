import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

const PREFIX_JTI = 'auth:revoked:jti:';

/**
 * Symbole d'injection pour permettre aux tests de fournir un client Redis
 * factice (par exemple `ioredis-mock`). Si rien n'est injecté, le service
 * crée son propre client depuis `REDIS_URL` — ou bascule en fallback
 * mémoire si la connexion échoue / n'est pas configurée.
 */
export const REDIS_BLOCKLIST_CLIENT = Symbol('REDIS_BLOCKLIST_CLIENT');

/**
 * Service de révocation des refresh tokens (SEC-09).
 *
 * Deux mécanismes complémentaires :
 *  1. Blocklist par JTI : on stocke l'ID unique d'un refresh token révoqué
 *     dans Redis avec un TTL = durée restante du token. Le `refresh` rejette
 *     tout token dont le JTI y figure (logout, rotation).
 *  2. Coupure globale par user : `revokeAllForUser` rend invalides tous les
 *     refresh tokens émis avant un timestamp (stockage dans Redis sous
 *     `auth:revoked:user:<userId>`). Utile en cas de licenciement ou
 *     compromission de compte.
 *
 * En l'absence de Redis configuré (dev local, tests), le service garde un
 * Map en mémoire — la blocklist disparaît au redémarrage, ce qui est
 * acceptable car les tokens expirent en 7 jours de toute façon.
 */
@Injectable()
export class TokenBlocklistService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TokenBlocklistService.name);
  private redis: Redis | null = null;
  private ownsClient = false;

  // Fallback mémoire — chaque entrée stocke une date d'expiration.
  private memJti = new Map<string, number>();
  private memUser = new Map<string, number>(); // userId → cutoffMs

  constructor(
    private readonly config: ConfigService,
    @Optional() @Inject(REDIS_BLOCKLIST_CLIENT) injected?: Redis | null,
  ) {
    if (injected) {
      this.redis = injected;
      this.ownsClient = false;
    }
  }

  async onModuleInit(): Promise<void> {
    if (this.redis) return;
    const redisEnabled =
      this.config.get<string>('REDIS_ENABLED')?.trim().toLowerCase() === 'true';
    const url = this.config.get<string>('REDIS_URL');
    if (!redisEnabled && this.config.get('NODE_ENV') === 'production')
      throw new Error(
        'Production : Redis est obligatoire pour les révocations.',
      );
    if (!redisEnabled) {
      this.logger.warn(
        'Redis désactivé par configuration (REDIS_ENABLED=true absent) — blocklist en fallback mémoire.',
      );
      return;
    }
    if (!url && this.config.get('NODE_ENV') === 'production')
      throw new Error('Production : REDIS_URL est obligatoire.');
    if (!url) {
      this.logger.warn(
        'REDIS_URL absent — blocklist en fallback mémoire (les révocations ne survivent pas au redémarrage).',
      );
      return;
    }
    try {
      this.redis = new Redis(url, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
      });
      this.ownsClient = true;
      this.redis.on('error', (error: Error) => {
        // Ne pas journaliser l’URL ni les arguments de la commande AUTH.
        const authFailure = /NOAUTH|WRONGPASS/.test(error.message);
        this.logger.warn(
          authFailure
            ? 'Authentification Redis refusée. Vérifier les identifiants de REDIS_URL.'
            : 'Erreur de connexion Redis pour les révocations.',
        );
      });
      await this.redis.connect();
    } catch {
      this.redis?.disconnect();
      this.redis = null;
      if (this.config.get('NODE_ENV') === 'production')
        throw new Error(
          'Production : connexion Redis indisponible ; démarrage refusé.',
        );
      this.logger.warn('Redis indisponible — fallback mémoire activé.');
    }
  }

  async assertPersistentStoreReady(): Promise<void> {
    if (!this.redis || (await this.redis.ping()) !== 'PONG')
      throw new Error('Révocations persistantes indisponibles');
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis && this.ownsClient) {
      this.redis.disconnect();
    }
  }

  /** Révoque un refresh token précis par son JTI, avec un TTL en secondes. */
  async revoke(jti: string, ttlSeconds: number): Promise<void> {
    if (ttlSeconds <= 0) return;
    if (this.redis) {
      await this.redis.set(PREFIX_JTI + jti, '1', 'EX', ttlSeconds);
      return;
    }
    this.memJti.set(jti, Date.now() + ttlSeconds * 1000);
    this.gcMemory();
  }

  /** Vrai si ce JTI a été révoqué. */
  async isRevoked(jti: string): Promise<boolean> {
    if (!jti) return false;
    if (this.redis) {
      return (await this.redis.exists(PREFIX_JTI + jti)) === 1;
    }
    const exp = this.memJti.get(jti);
    if (!exp) return false;
    if (exp < Date.now()) {
      this.memJti.delete(jti);
      return false;
    }
    return true;
  }

  /**
   * Révoque tous les refresh tokens émis pour `userId` avant maintenant
   * (= immédiatement). Le `iat` de chaque refresh token est ensuite comparé
   * à ce cutoff par `getUserRevocationCutoff`.
   */
  async revokeAllForUser(userId: string): Promise<void> {
    const cutoffMs = Date.now();
    // TTL généreux : 30 jours, largement supérieur à la durée d'un refresh.
    const ttl = 60 * 60 * 24 * 30;
    if (this.redis) {
      await this.redis.set(
        `auth:revoked:user:${userId}`,
        String(cutoffMs),
        'EX',
        ttl,
      );
      return;
    }
    this.memUser.set(userId, cutoffMs);
  }

  /** Renvoie le timestamp ms à partir duquel les tokens du user sont valides, ou 0. */
  async getUserRevocationCutoff(userId: string): Promise<number> {
    if (this.redis) {
      const v = await this.redis.get(`auth:revoked:user:${userId}`);
      return v ? Number(v) : 0;
    }
    return this.memUser.get(userId) ?? 0;
  }

  /** Ramasse-miettes du Map en mémoire — évite la fuite mémoire long terme. */
  private gcMemory(): void {
    if (this.memJti.size < 1000) return;
    const now = Date.now();
    for (const [k, exp] of this.memJti) {
      if (exp < now) this.memJti.delete(k);
    }
  }
}
