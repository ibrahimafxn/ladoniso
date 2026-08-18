import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { User, UserSchema } from '../auth/user.schema';
import {
  ActiviteExtraScolaire,
  ActiviteExtraScolaireSchema,
  InscriptionActiviteExtraScolaire,
  InscriptionActiviteExtraScolaireSchema,
} from './extra-scolaire.schema';
import {
  PresenceActiviteExtraScolaire,
  PresenceActiviteExtraScolaireSchema,
} from './presence-activite.schema';
import { ActiviteAccessService } from './activite-access.service';
import { ExtraScolaireController } from './extra-scolaire.controller';
import { ExtraScolaireService } from './extra-scolaire.service';
import { PresenceActiviteService } from './presence-activite.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ActiviteExtraScolaire.name, schema: ActiviteExtraScolaireSchema },
      {
        name: InscriptionActiviteExtraScolaire.name,
        schema: InscriptionActiviteExtraScolaireSchema,
      },
      {
        name: PresenceActiviteExtraScolaire.name,
        schema: PresenceActiviteExtraScolaireSchema,
      },
      { name: Eleve.name, schema: EleveSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  controllers: [ExtraScolaireController],
  providers: [
    ExtraScolaireService,
    ActiviteAccessService,
    PresenceActiviteService,
  ],
  exports: [ExtraScolaireService, ActiviteAccessService],
})
export class ExtraScolaireModule {}
