import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Subscription, SubscriptionSchema } from './subscription.schema';
import { Payment, PaymentSchema } from './payment.schema';
import { CinetPayService } from './cinetpay.service';
import { FacturesService } from './factures.service';
import { SubscriptionsService } from './subscriptions.service';
import { SubscriptionExpiryService } from './subscription-expiry.service';
import {
  SubscriptionsController,
  WebhooksController,
} from './subscriptions.controller';
import { AdminSubscriptionsController } from './admin-subscriptions.controller';
import { SchoolsModule } from '../schools/schools.module';
import { MailModule } from '../mail/mail.module';
import { UploadModule } from '../upload/upload.module';
import { AdminModule } from '../admin/admin.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Subscription.name, schema: SubscriptionSchema },
      { name: Payment.name, schema: PaymentSchema },
    ]),
    SchoolsModule,
    MailModule,
    UploadModule,
    AdminModule,
  ],
  controllers: [
    WebhooksController,
    SubscriptionsController,
    AdminSubscriptionsController,
  ],
  providers: [
    CinetPayService,
    FacturesService,
    SubscriptionsService,
    SubscriptionExpiryService,
  ],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
