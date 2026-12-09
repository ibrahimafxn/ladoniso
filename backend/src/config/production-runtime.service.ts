import { Injectable, OnModuleInit } from '@nestjs/common';
import { HealthCheckError } from '@nestjs/terminus';
import { TokenBlocklistService } from '../auth/token-blocklist.service';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

@Injectable()
export class ProductionRuntimeService implements OnModuleInit {
  constructor(
    private config: ConfigService,
    @InjectConnection() private connection: Connection,
    private blocklist: TokenBlocklistService,
  ) {}
  async onModuleInit(): Promise<void> {
    if (this.config.get('NODE_ENV') !== 'production') return;
    const hello = await this.connection.db!.admin().command({ hello: 1 });
    if (
      (!hello.setName && hello.msg !== 'isdbgrid') ||
      !hello.isWritablePrimary
    )
      throw new Error(
        'Production : MongoDB doit être un replica set avec un primaire inscriptible.',
      );
  }
  async readiness() {
    if (this.config.get('NODE_ENV') !== 'production')
      return { critical_dependencies: { status: 'up' as const } };
    try {
      await this.onModuleInit();
      await this.blocklist.assertPersistentStoreReady();
      return { critical_dependencies: { status: 'up' as const } };
    } catch {
      throw new HealthCheckError('Dépendances critiques indisponibles', {
        critical_dependencies: { status: 'down' },
      });
    }
  }
}
