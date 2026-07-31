import type { Job } from 'bull';
import { SmsProcessor } from './sms.processor';
import { SendSmsJobData } from './sms.service';

describe('SmsProcessor', () => {
  it('délègue le job à SmsService.sendNow', async () => {
    const smsService = { sendNow: jest.fn().mockResolvedValue(undefined) };
    const processor = new SmsProcessor(smsService as never);
    const job = {
      data: {
        trigger: 'absence',
        telephone: '+22370000000',
      } as SendSmsJobData,
    } as Job<SendSmsJobData>;

    await processor.handleSend(job);

    expect(smsService.sendNow).toHaveBeenCalledWith(job.data);
  });
});
