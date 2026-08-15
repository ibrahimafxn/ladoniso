import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ResetPasswordDto } from './reset-password.dto';

// Non-régression : le body était typé en objet littéral TS, ignoré par le
// ValidationPipe global (whitelist/forbidNonWhitelisted ne s'appliquent
// qu'aux DTO-classes). `{ password: 42 }` faisait crasher `.trim()` en 500
// au lieu d'un 400 propre. Cf. rapport d'audit API.
describe('ResetPasswordDto', () => {
  it('accepte un mot de passe fourni en chaîne', async () => {
    const dto = plainToInstance(ResetPasswordDto, { password: 'un-mdp' });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('refuse un password absent', async () => {
    const dto = plainToInstance(ResetPasswordDto, {});
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'password')).toBe(true);
  });

  it('refuse un password qui n’est pas une chaîne', async () => {
    const dto = plainToInstance(ResetPasswordDto, { password: 42 });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'password')).toBe(true);
  });

  it('refuse une chaîne vide', async () => {
    const dto = plainToInstance(ResetPasswordDto, { password: '' });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'password')).toBe(true);
  });
});
