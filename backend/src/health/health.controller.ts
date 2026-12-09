import { ProductionRuntimeService } from '../config/production-runtime.service';
import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  MongooseHealthIndicator,
  DiskHealthIndicator,
  MemoryHealthIndicator,
} from '@nestjs/terminus';

@Controller('api/health')
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private mongoose: MongooseHealthIndicator,
    private disk: DiskHealthIndicator,
    private memory: MemoryHealthIndicator,
    private runtime: ProductionRuntimeService,
  ) {}

  @Get()
  @HealthCheck()
  check() {
    return this.health.check([
      // MongoDB
      () => this.mongoose.pingCheck('mongodb', { timeout: 3000 }),
      () => this.runtime.readiness(),

      // Espace disque — alerte si < 500 Mo disponibles
      () =>
        this.disk.checkStorage('disk', {
          thresholdPercent: 0.9,
          path: '/',
        }),

      // Mémoire heap — alerte si > 512 Mo
      () => this.memory.checkHeap('memory_heap', 512 * 1024 * 1024),

      // Mémoire RSS — alerte si > 1 Go
      () => this.memory.checkRSS('memory_rss', 1024 * 1024 * 1024),
    ]);
  }

  @Get('liveness')
  liveness() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  @Get('readiness')
  @HealthCheck()
  readiness() {
    return this.health.check([
      () => this.mongoose.pingCheck('mongodb', { timeout: 3000 }),
      () => this.runtime.readiness(),
    ]);
  }
}
