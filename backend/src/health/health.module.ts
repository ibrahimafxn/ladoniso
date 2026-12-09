import { ProductionRuntimeService } from '../config/production-runtime.service';
import { AuthModule } from '../auth/auth.module';
import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { MongooseModule } from '@nestjs/mongoose';
import { HealthController } from './health.controller';

@Module({
  imports: [TerminusModule, MongooseModule, AuthModule],
  providers: [ProductionRuntimeService],
  controllers: [HealthController],
})
export class HealthModule {}
