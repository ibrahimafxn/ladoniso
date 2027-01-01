import { School, SchoolSchema } from '../schools/school.schema';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule, getQueueToken } from '@nestjs/bull';
import { SmsLog, SmsLogSchema } from './sms-log.schema';
import { SmsSettings, SmsSettingsSchema } from './sms-settings.schema';
import { SmsService, SMS_QUEUE } from './sms.service';
import { SmsProcessor } from './sms.processor';
import { SmsController } from './sms.controller';
import { User, UserSchema } from '../auth/user.schema';
import { loadApplicationEnv } from '../config/application-env';

loadApplicationEnv();

function envFlag(name: string): boolean {
  return process.env[name]?.trim().toLowerCase() === 'true';
}

const redisEnabled = envFlag('REDIS_ENABLED') && envFlag('SMS_ENABLED');
const smsQueueProvider = {
  provide: getQueueToken(SMS_QUEUE),
  useValue: { add: async () => null },
};

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SmsLog.name, schema: SmsLogSchema },
      { name: SmsSettings.name, schema: SmsSettingsSchema },
      { name: School.name, schema: SchoolSchema },
      { name: User.name, schema: UserSchema },
    ]),
    ...(redisEnabled ? [BullModule.registerQueue({ name: SMS_QUEUE })] : []),
  ],
  providers: [
    SmsService,
    ...(redisEnabled ? [SmsProcessor] : [smsQueueProvider]),
  ],
  controllers: [SmsController],
  exports: [SmsService],
})
export class SmsModule {}
