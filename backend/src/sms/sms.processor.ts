import { Processor, Process } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import type { Job } from 'bull';
import { SmsService, SMS_QUEUE, SendSmsJobData } from './sms.service';

@Processor(SMS_QUEUE)
export class SmsProcessor {
  private readonly logger = new Logger(SmsProcessor.name);

  constructor(private smsService: SmsService) {}

  @Process()
  async handleSend(job: Job<SendSmsJobData>) {
    this.logger.log(`Envoi SMS [${job.data.trigger}]`);
    await this.smsService.sendNow(job.data);
  }
}
