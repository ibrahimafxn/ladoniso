import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SanteService } from './sante.service';
import { SanteController } from './sante.controller';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { User, UserSchema } from '../auth/user.schema';
import { CryptoModule } from '../crypto/crypto.module';
import { LogsModule } from '../logs/logs.module';
import { SectionsModule } from '../sections/sections.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CompletudeModule } from '../completude/completude.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      { name: User.name, schema: UserSchema },
    ]),
    CryptoModule,
    LogsModule,
    SectionsModule,
    NotificationsModule,
    // La fiche santé porte la moitié du domaine SANTÉ du score de complétude :
    // l'y écrire sans le recalculer laissait le pourcentage figé sur l'avant.
    CompletudeModule,
  ],
  providers: [SanteService],
  controllers: [SanteController],
})
export class SanteModule {}
