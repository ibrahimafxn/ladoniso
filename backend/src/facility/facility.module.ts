import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Facility, FacilitySchema } from './facility.schema';
import { FacilityService } from './facility.service';
import {
  FacilityController,
  FacilityTutelleController,
} from './facility.controller';
import { School, SchoolSchema } from '../schools/school.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Facility.name, schema: FacilitySchema },
      { name: School.name, schema: SchoolSchema },
    ]),
  ],
  providers: [FacilityService],
  controllers: [FacilityController, FacilityTutelleController],
  exports: [FacilityService],
})
export class FacilityModule {}
