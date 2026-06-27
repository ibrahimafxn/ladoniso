import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DemandeDsar, DemandeDsarSchema } from './demande-dsar.schema';
import { DsarController } from './dsar.controller';
import { DsarService } from './dsar.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: DemandeDsar.name, schema: DemandeDsarSchema },
    ]),
  ],
  controllers: [DsarController],
  providers: [DsarService],
  exports: [DsarService],
})
export class DsarModule {}
