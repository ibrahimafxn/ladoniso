import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AgendaService } from './agenda.service';
import { AgendaController } from './agenda.controller';
import { Evenement, EvenementSchema } from './evenement.schema';
import { SectionsModule } from '../sections/sections.module';
import { UploadModule } from '../upload/upload.module';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Evenement.name, schema: EvenementSchema },
      { name: Eleve.name, schema: EleveSchema },
    ]),
    SectionsModule,
    UploadModule,
    NotificationsModule,
  ],
  controllers: [AgendaController],
  providers: [AgendaService],
  exports: [AgendaService],
})
export class AgendaModule {}
