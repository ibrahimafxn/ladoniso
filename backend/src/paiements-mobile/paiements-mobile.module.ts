import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule } from '@nestjs/config';
import {
  PaiementCinetpay,
  PaiementCinetpaySchema,
} from './paiement-cinetpay.schema';
import {
  PaiementMobileSettings,
  PaiementMobileSettingsSchema,
} from './paiement-mobile-settings.schema';
import { Frais, FraisSchema } from '../frais/frais.schema';
import { Paiement, PaiementSchema } from '../frais/paiement.schema';
import { Counter, CounterSchema } from '../frais/counter.schema';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { User, UserSchema } from '../auth/user.schema';
import { AuthModule } from '../auth/auth.module';
import { CryptoModule } from '../crypto/crypto.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SmsModule } from '../sms/sms.module';
import { FraisModule } from '../frais/frais.module';
import { CinetpayService } from './cinetpay.service';
import { PaystackService } from './paystack.service';
import { PaydunyaService } from './paydunya.service';
import { PaiementMobileSettingsService } from './paiement-mobile-settings.service';
import { PaiementsMobileService } from './paiements-mobile.service';
import { PaiementsMobileController } from './paiements-mobile.controller';

@Module({
  imports: [
    ConfigModule,
    AuthModule,
    CryptoModule,
    NotificationsModule,
    SmsModule,
    FraisModule,
    MongooseModule.forFeature([
      { name: PaiementCinetpay.name, schema: PaiementCinetpaySchema },
      {
        name: PaiementMobileSettings.name,
        schema: PaiementMobileSettingsSchema,
      },
      { name: Frais.name, schema: FraisSchema },
      { name: Paiement.name, schema: PaiementSchema },
      { name: Counter.name, schema: CounterSchema },
      { name: Eleve.name, schema: EleveSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [
    CinetpayService,
    PaystackService,
    PaydunyaService,
    PaiementMobileSettingsService,
    PaiementsMobileService,
  ],
  controllers: [PaiementsMobileController],
  exports: [PaiementsMobileService, PaiementMobileSettingsService],
})
export class PaiementsMobileModule {}
