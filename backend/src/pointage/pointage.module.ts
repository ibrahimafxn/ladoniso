import { Presence, PresenceSchema } from '../presences/presence.schema';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PointageController } from './pointage.controller';
import { PointageService } from './pointage.service';
import { Pointage, PointageSchema } from './pointage.schema';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { SectionsModule } from '../sections/sections.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Presence.name, schema: PresenceSchema },
      { name: Pointage.name, schema: PointageSchema },
      { name: Eleve.name, schema: EleveSchema },
    ]),
    SectionsModule,
    NotificationsModule,
  ],
  controllers: [PointageController],
  providers: [PointageService],
  exports: [PointageService],
})
export class PointageModule {}
