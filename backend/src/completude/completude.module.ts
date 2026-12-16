import { FraisModule } from '../frais/frais.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CompletudeService } from './completude.service';
import { CompletudeController } from './completude.controller';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import {
  PieceJustificative,
  PieceJustificativeSchema,
} from '../inscriptions/piece-justificative.schema';
import {
  DossierScolarite,
  DossierScolariteSchema,
} from '../inscriptions/dossier-scolarite.schema';

/**
 * Complétude du dossier élève.
 *
 * Exporte son service : l'inscription et la validation des pièces doivent
 * pouvoir rafraîchir le score après leurs écritures.
 */
@Module({
  imports: [
    FraisModule,
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      // Le niveau de la classe décide si les habitudes de crèche s'appliquent.
      { name: Section.name, schema: SectionSchema },
      { name: PieceJustificative.name, schema: PieceJustificativeSchema },
      // Avant l'admission, c'est le dossier qui porte le score.
      { name: DossierScolarite.name, schema: DossierScolariteSchema },
    ]),
  ],
  controllers: [CompletudeController],
  providers: [CompletudeService],
  exports: [CompletudeService],
})
export class CompletudeModule {}
