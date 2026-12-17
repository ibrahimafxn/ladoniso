import { MealDayModule } from '../cantine/meal-day.service';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CantineMenu, CantineMenuSchema } from './cantine.schema';
import { CantineRepas, CantineRepasSchema } from './cantine-repas.schema';
import { CantineService } from './cantine.service';
import { CantineRepasService } from './cantine-repas.service';
import { CantineController } from './cantine.controller';
import { CantineRepasController } from './cantine-repas.controller';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { SectionsModule } from '../sections/sections.module';

@Module({
  imports: [
    MealDayModule,
    MongooseModule.forFeature([
      { name: CantineMenu.name, schema: CantineMenuSchema },
      { name: CantineRepas.name, schema: CantineRepasSchema },
      { name: Eleve.name, schema: EleveSchema },
    ]),
    SectionsModule,
  ],
  providers: [CantineService, CantineRepasService],
  // CantineRepasController AVANT CantineController : sinon la route
  // générique `GET /api/v1/cantine/:id` de ce dernier intercepte
  // `GET /api/v1/cantine/repas` (id='repas') avant que CantineRepasController
  // n'ait la moindre chance de matcher son propre chemin littéral.
  controllers: [CantineRepasController, CantineController],
  exports: [CantineService, CantineRepasService],
})
export class CantineModule {}
