import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EmploiDuTemps, EmploiDuTempsSchema } from './emploi-du-temps.schema';
import { EmploiDuTempsService } from './emploi-du-temps.service';
import { EmploiDuTempsController } from './emploi-du-temps.controller';
import { SectionsModule } from '../sections/sections.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: EmploiDuTemps.name, schema: EmploiDuTempsSchema },
    ]),
    SectionsModule,
  ],
  providers: [EmploiDuTempsService],
  controllers: [EmploiDuTempsController],
  exports: [EmploiDuTempsService],
})
export class EmploiDuTempsModule {}
