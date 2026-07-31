import { Module } from '@nestjs/common';
import { BackupService } from './backup.service';
import { AdminModule } from '../admin/admin.module';

@Module({
  imports: [AdminModule],
  providers: [BackupService],
  exports: [BackupService],
})
export class BackupModule {}
