import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import {
  ActiviteExtraScolaire,
  ActiviteExtraScolaireSchema,
  InscriptionActiviteExtraScolaire,
  InscriptionActiviteExtraScolaireSchema,
} from './extra-scolaire.schema';
import { ExtraScolaireController } from './extra-scolaire.controller';
import { ExtraScolaireService } from './extra-scolaire.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ActiviteExtraScolaire.name, schema: ActiviteExtraScolaireSchema },
      {
        name: InscriptionActiviteExtraScolaire.name,
        schema: InscriptionActiviteExtraScolaireSchema,
      },
      { name: Eleve.name, schema: EleveSchema },
    ]),
  ],
  controllers: [ExtraScolaireController],
  providers: [ExtraScolaireService],
  exports: [ExtraScolaireService],
})
export class ExtraScolaireModule {}
