import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExportService } from './export.service';
import { ExportController } from './export.controller';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Acquis, AcquisSchema } from '../acquis/acquis.schema';
import { CryptoModule } from '../crypto/crypto.module';
import { ElevesModule } from '../eleves/eleves.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      { name: Acquis.name, schema: AcquisSchema },
    ]),
    CryptoModule,
    ElevesModule,
  ],
  providers: [ExportService],
  controllers: [ExportController],
})
export class ExportModule {}
