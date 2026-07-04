import { Module } from '@nestjs/common';
import { RegistreIaController } from './registre-ia.controller';
import { RegistreIaService } from './registre-ia.service';

@Module({
  controllers: [RegistreIaController],
  providers: [RegistreIaService],
  exports: [RegistreIaService],
})
export class RegistreIaModule {}
