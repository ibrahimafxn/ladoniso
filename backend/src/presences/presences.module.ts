import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PresencesService } from './presences.service';
import { PresencesController } from './presences.controller';
import { Presence, PresenceSchema } from './presence.schema';
import {
  AbsenceJustification,
  AbsenceJustificationSchema,
} from './absence-justification.schema';
import { User, UserSchema } from '../auth/user.schema';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { NotificationsModule } from '../notifications/notifications.module';
import { SectionsModule } from '../sections/sections.module';
import { SmsModule } from '../sms/sms.module';
import { CalendrierScolaireModule } from '../calendrier-scolaire/calendrier-scolaire.module';
import { UploadModule } from '../upload/upload.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Presence.name, schema: PresenceSchema },
      { name: AbsenceJustification.name, schema: AbsenceJustificationSchema },
      { name: User.name, schema: UserSchema },
      { name: Eleve.name, schema: EleveSchema },
    ]),
    NotificationsModule,
    SectionsModule,
    SmsModule,
    CalendrierScolaireModule,
    UploadModule,
  ],
  providers: [PresencesService],
  controllers: [PresencesController],
  exports: [PresencesService],
})
export class PresencesModule {}
