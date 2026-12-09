import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SendVoiceMessageDto } from './send-message.dto';

describe('SendVoiceMessageDto', () => {
  it('accepte un destinataireIds multipart unique comme tableau', async () => {
    const userId = '64f1a7e8f2a6b1c3d4e5f601';
    const dto = plainToInstance(SendVoiceMessageDto, {
      ecoleId: '64f1a7e8f2a6b1c3d4e5f600',
      destinataireIds: userId,
      sujet: 'Message vocal',
      corps: 'Message vocal DONISO',
    });

    const errors = await validate(dto);

    expect(dto.destinataireIds).toEqual([userId]);
    expect(errors).toHaveLength(0);
  });

  it('accepte des destinataireIds multipart envoyés en une seule valeur CSV', async () => {
    const userA = '64f1a7e8f2a6b1c3d4e5f601';
    const userB = '64f1a7e8f2a6b1c3d4e5f602';
    const dto = plainToInstance(SendVoiceMessageDto, {
      ecoleId: '64f1a7e8f2a6b1c3d4e5f600',
      destinataireIds: `${userA},${userB}`,
      sujet: 'Message vocal',
      corps: 'Message vocal DONISO',
    });

    const errors = await validate(dto);

    expect(dto.destinataireIds).toEqual([userA, userB]);
    expect(errors).toHaveLength(0);
  });

  it('refuse plus de 20 destinataires vocaux', async () => {
    const dto = plainToInstance(SendVoiceMessageDto, {
      ecoleId: '64f1a7e8f2a6b1c3d4e5f600',
      destinataireIds: Array.from(
        { length: 21 },
        (_, index) => `64f1a7e8f2a6b1c3d4e5f6${String(index).padStart(2, '0')}`,
      ),
      sujet: 'Message vocal',
      corps: 'Message vocal DONISO',
    });

    const errors = await validate(dto);

    expect(errors.some((error) => error.property === 'destinataireIds')).toBe(
      true,
    );
  });
});
