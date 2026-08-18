import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RgpdService } from './rgpd.service';
import { RgpdController } from './rgpd.controller';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Presence, PresenceSchema } from '../presences/presence.schema';
import { Acquis, AcquisSchema } from '../acquis/acquis.schema';
import {
  PortfolioItem,
  PortfolioItemSchema,
} from '../portfolio/portfolio-item.schema';
import { Message, MessageSchema } from '../messages/message.schema';
import { JournalAcces, JournalAccesSchema } from '../logs/journal-acces.schema';
import {
  GaleriePhoto,
  GaleriePhotoSchema,
} from '../galerie/galerie-photo.schema';
import {
  Observation,
  ObservationSchema,
} from '../carnet-numerique/observation.schema';
import {
  VieQuotidienne,
  VieQuotidienneSchema,
} from '../vie-quotidienne/vie-quotidienne.schema';
import { Evaluation, EvaluationSchema } from '../evaluations/evaluation.schema';
import {
  Appreciation,
  AppreciationSchema,
} from '../appreciations/appreciation.schema';
import {
  CantineRepas,
  CantineRepasSchema,
} from '../cantine/cantine-repas.schema';
import {
  PresenceActiviteExtraScolaire,
  PresenceActiviteExtraScolaireSchema,
} from '../extra-scolaire/presence-activite.schema';
import { Pointage, PointageSchema } from '../pointage/pointage.schema';
import {
  RecommandationParentale,
  RecommandationParentaleSchema,
} from '../aide-maison/aide-maison.schema';
import { Animation, AnimationSchema } from '../animations/animation.schema';
import {
  Reinscription,
  ReinscriptionSchema,
} from '../inscriptions/reinscription.schema';
import { Frais, FraisSchema } from '../frais/frais.schema';
import { Paiement, PaiementSchema } from '../frais/paiement.schema';
import {
  PaiementCinetpay,
  PaiementCinetpaySchema,
} from '../paiements-mobile/paiement-cinetpay.schema';
import { CryptoModule } from '../crypto/crypto.module';
import { LogsModule } from '../logs/logs.module';
import { UploadModule } from '../upload/upload.module';
import { DsarModule } from '../dsar/dsar.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      { name: Presence.name, schema: PresenceSchema },
      { name: Acquis.name, schema: AcquisSchema },
      { name: PortfolioItem.name, schema: PortfolioItemSchema },
      { name: Message.name, schema: MessageSchema },
      { name: JournalAcces.name, schema: JournalAccesSchema },
      { name: GaleriePhoto.name, schema: GaleriePhotoSchema },
      { name: Observation.name, schema: ObservationSchema },
      { name: VieQuotidienne.name, schema: VieQuotidienneSchema },
      { name: Evaluation.name, schema: EvaluationSchema },
      { name: Appreciation.name, schema: AppreciationSchema },
      { name: CantineRepas.name, schema: CantineRepasSchema },
      {
        name: PresenceActiviteExtraScolaire.name,
        schema: PresenceActiviteExtraScolaireSchema,
      },
      { name: Pointage.name, schema: PointageSchema },
      {
        name: RecommandationParentale.name,
        schema: RecommandationParentaleSchema,
      },
      { name: Animation.name, schema: AnimationSchema },
      { name: Reinscription.name, schema: ReinscriptionSchema },
      { name: Frais.name, schema: FraisSchema },
      { name: Paiement.name, schema: PaiementSchema },
      { name: PaiementCinetpay.name, schema: PaiementCinetpaySchema },
    ]),
    CryptoModule,
    LogsModule,
    UploadModule,
    DsarModule,
  ],
  controllers: [RgpdController],
  providers: [RgpdService],
})
export class RgpdModule {}
