import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BreachIncident, BreachIncidentSchema } from './breach-incident.schema';
import { BreachNotificationService } from './breach-notification.service';
import { BreachNotificationController } from './breach-notification.controller';
import { AdminModule } from '../admin/admin.module';
import { MailModule } from '../mail/mail.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: BreachIncident.name, schema: BreachIncidentSchema },
    ]),
    AdminModule,
    MailModule,
  ],
  controllers: [BreachNotificationController],
  providers: [BreachNotificationService],
  exports: [BreachNotificationService],
})
export class BreachNotificationModule {}
