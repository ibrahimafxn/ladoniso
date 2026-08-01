import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Frais, FraisSchema } from './frais.schema';
import { Paiement, PaiementSchema } from './paiement.schema';
import { Counter, CounterSchema } from './counter.schema';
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

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Frais.name, schema: FraisSchema },
      { name: Paiement.name, schema: PaiementSchema },
      { name: Counter.name, schema: CounterSchema },
      { name: FraisIntegriteCache.name, schema: FraisIntegriteCacheSchema },
      { name: Eleve.name, schema: EleveSchema },
      { name: School.name, schema: SchoolSchema },
      { name: Section.name, schema: SectionSchema },
    ]),
    SmsModule,
  ],
  providers: [FraisService, RappelsService],
  controllers: [FraisController],
  exports: [FraisService, RappelsService],
})
export class FraisModule {}
