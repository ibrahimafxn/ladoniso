import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { LogsService } from './logs.service';
import { LogsRollupService } from './logs-rollup.service';
import { LogsController } from './logs.controller';
import { JournalAcces, JournalAccesSchema } from './journal-acces.schema';
import {
  JournalStatsJour,
  JournalStatsJourSchema,
} from './journal-stats-jour.schema';
import { AdminAudit, AdminAuditSchema } from '../admin/admin-audit.schema';
import { AdminModule } from '../admin/admin.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: JournalAcces.name, schema: JournalAccesSchema },
      { name: JournalStatsJour.name, schema: JournalStatsJourSchema },
      { name: AdminAudit.name, schema: AdminAuditSchema },
    ]),
    AdminModule,
  ],
  providers: [LogsService, LogsRollupService],
  controllers: [LogsController],
  exports: [LogsService, LogsRollupService],
})
export class LogsModule {}
