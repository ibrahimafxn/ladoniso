import {
  CampagneInscription,
  CampagneInscriptionSchema,
} from '../inscriptions/campagne-inscription.schema';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Frais, FraisSchema } from './frais.schema';
import { Paiement, PaiementSchema } from './paiement.schema';
import { Counter, CounterSchema } from './counter.schema';
import {
  GrilleTarifaire,
  GrilleTarifaireSchema,
} from './grille-tarifaire.schema';
import { Foyer, FoyerSchema } from './foyer.schema';
import {
  EngagementFinancier,
  EngagementFinancierSchema,
} from './engagement-financier.schema';
import {
  FraisIntegriteCache,
  FraisIntegriteCacheSchema,
} from './frais-integrite-cache.schema';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { School, SchoolSchema } from '../schools/school.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { FraisService } from './frais.service';
import { FraisController } from './frais.controller';
import { RappelsService } from './rappels.service';
import { SmsModule } from '../sms/sms.module';
import { NotificationsModule } from '../notifications/notifications.module';
import {
  DossierScolarite,
  DossierScolariteSchema,
} from '../inscriptions/dossier-scolarite.schema';
import { PlanPaiementLifecycleService } from './plan-paiement-lifecycle.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CampagneInscription.name, schema: CampagneInscriptionSchema },
      { name: Frais.name, schema: FraisSchema },
      { name: Paiement.name, schema: PaiementSchema },
      { name: Counter.name, schema: CounterSchema },
      { name: GrilleTarifaire.name, schema: GrilleTarifaireSchema },
      { name: Foyer.name, schema: FoyerSchema },
      { name: EngagementFinancier.name, schema: EngagementFinancierSchema },
      { name: FraisIntegriteCache.name, schema: FraisIntegriteCacheSchema },
      { name: Eleve.name, schema: EleveSchema },
      { name: School.name, schema: SchoolSchema },
      { name: Section.name, schema: SectionSchema },
      { name: DossierScolarite.name, schema: DossierScolariteSchema },
    ]),
    SmsModule,
    NotificationsModule,
  ],
  providers: [FraisService, RappelsService, PlanPaiementLifecycleService],
  controllers: [FraisController],
  exports: [FraisService, RappelsService, PlanPaiementLifecycleService],
})
export class FraisModule {}
