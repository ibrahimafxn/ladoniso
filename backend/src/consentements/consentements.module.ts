import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ConsentsService } from './consentements.service';
import { RegistreConsentementsService } from './registre-consentements.service';
import { ConsentsController } from './consentements.controller';
import { RegistreConsentementsController } from './registre-consentements.controller';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Consentement, ConsentementSchema } from './consentement.schema';
import { DocumentEcole, DocumentEcoleSchema } from './document-ecole.schema';
import { UploadModule } from '../upload/upload.module';
import { LogsModule } from '../logs/logs.module';
import { ElevesModule } from '../eleves/eleves.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      { name: Consentement.name, schema: ConsentementSchema },
      { name: DocumentEcole.name, schema: DocumentEcoleSchema },
    ]),
    UploadModule,
    LogsModule,
    ElevesModule,
  ],
  providers: [ConsentsService, RegistreConsentementsService],
  controllers: [ConsentsController, RegistreConsentementsController],
  // Exporté pour les modules qui doivent VÉRIFIER un consentement avant
  // d'agir : inscriptions (instanciation depuis le dossier), galerie,
  // journal de vie et portfolio (barrière de publication d'image).
  exports: [RegistreConsentementsService],
})
export class ConsentsModule {}
