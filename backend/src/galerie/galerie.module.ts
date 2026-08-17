import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { GaleriePhoto, GaleriePhotoSchema } from './galerie-photo.schema';
import { GalerieFavori, GalerieFavoriSchema } from './galerie-favori.schema';
import { GalerieVisite, GalerieVisiteSchema } from './galerie-visite.schema';
import { GalerieService } from './galerie.service';
import {
  GalerieController,
  GaleriePartagePublicController,
} from './galerie.controller';
import { UploadModule } from '../upload/upload.module';
import { SectionsModule } from '../sections/sections.module';
import { AuthModule } from '../auth/auth.module';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { NotificationsModule } from '../notifications/notifications.module';
import { ConsentsModule } from '../consentements/consentements.module';

@Module({
  imports: [
    // Droit à l'image : barrière de publication d'une photo nominative.
    ConsentsModule,
    MongooseModule.forFeature([
      { name: GaleriePhoto.name, schema: GaleriePhotoSchema },
      { name: GalerieFavori.name, schema: GalerieFavoriSchema },
      { name: GalerieVisite.name, schema: GalerieVisiteSchema },
      { name: Eleve.name, schema: EleveSchema },
    ]),
    UploadModule,
    SectionsModule,
    NotificationsModule,
    forwardRef(() => AuthModule),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        secret: cfg.getOrThrow<string>('JWT_SECRET'),
      }),
    }),
  ],
  providers: [GalerieService],
  controllers: [GalerieController, GaleriePartagePublicController],
  exports: [GalerieService],
})
export class GalerieModule {}
