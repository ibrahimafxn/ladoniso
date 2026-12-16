import { SchoolAlertsController } from './school-alerts.controller';
import { SchoolAlertsService } from './school-alerts.service';
import { Acquis, AcquisSchema } from '../acquis/acquis.schema';
import {
  Appreciation,
  AppreciationSchema,
} from '../appreciations/appreciation.schema';
import { Presence, PresenceSchema } from '../presences/presence.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { FamilyPublicationsService } from './family-publications.service';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { User, UserSchema } from '../auth/user.schema';
import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';
import { AuthModule } from '../auth/auth.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NotificationsService } from './notifications.service';
import { NotificationRulesService } from './notification-rules.service';
import { NotificationsController } from './notifications.controller';
import { Notification, NotificationSchema } from './notification.schema';
import {
  NotificationSettings,
  NotificationSettingsSchema,
} from './notification-settings.schema';
import { NotificationsGateway } from './notifications.gateway';
import { DevicesModule } from '../devices/devices.module';
import { PushModule } from '../push/push.module';

@Module({
  imports: [
    forwardRef(() => AuthModule),
    MongooseModule.forFeature([
      { name: Section.name, schema: SectionSchema },
      { name: Presence.name, schema: PresenceSchema },
      { name: Acquis.name, schema: AcquisSchema },
      { name: Appreciation.name, schema: AppreciationSchema },
      { name: Eleve.name, schema: EleveSchema },
      { name: User.name, schema: UserSchema },
      { name: Notification.name, schema: NotificationSchema },
      { name: NotificationSettings.name, schema: NotificationSettingsSchema },
    ]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
      }),
    }),
    DevicesModule,
    PushModule,
  ],
  controllers: [NotificationsController, SchoolAlertsController],
  providers: [
    SchoolAlertsService,
    FamilyPublicationsService,
    NotificationsService,
    NotificationRulesService,
    NotificationsGateway,
  ],
  exports: [
    NotificationsService,
    NotificationRulesService,
    FamilyPublicationsService,
  ],
})
export class NotificationsModule {}
