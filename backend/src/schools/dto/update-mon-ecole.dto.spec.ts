import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateMonEcoleDto } from './update-mon-ecole.dto';

describe('UpdateMonEcoleDto', () => {
  it('accepte allowedThemePresets avec le ValidationPipe strict', () => {
    const dto = plainToInstance(UpdateMonEcoleDto, {
      allowedThemePresets: ['standard-doniso'],
      theme: { preset: 'standard-doniso' },
    });

    const errors = validateSync(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(errors).toEqual([]);
  });
});
