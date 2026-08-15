import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateUserDto } from './update-user.dto';

// Non-régression : le body était typé en objet littéral TS, ignoré par le
// ValidationPipe global. `{ email: 42 }` faisait crasher `.trim()` en 500 ;
// `{ roles: 'SUPER_ADMIN' }` (chaîne au lieu d'un tableau) faisait planter
// le filtre de rôles non attribuables. Cf. rapport d'audit API.
describe('UpdateUserDto', () => {
  it('accepte un body vide (toutes les propriétés sont optionnelles)', async () => {
    const dto = plainToInstance(UpdateUserDto, {});
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('accepte une mise à jour valide', async () => {
    const dto = plainToInstance(UpdateUserDto, {
      nom: 'Diallo',
      prenom: 'Aminata',
      email: 'aminata@example.ci',
      roles: ['ENSEIGNANT'],
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('refuse un email mal formé', async () => {
    const dto = plainToInstance(UpdateUserDto, { email: 42 });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'email')).toBe(true);
  });

  it('refuse des roles qui ne sont pas un tableau', async () => {
    const dto = plainToInstance(UpdateUserDto, { roles: 'SUPER_ADMIN' });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'roles')).toBe(true);
  });

  it('refuse un rôle inconnu dans le tableau', async () => {
    const dto = plainToInstance(UpdateUserDto, { roles: ['PDG'] });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'roles')).toBe(true);
  });

  it('refuse une chaîne vide pour nom/prenom', async () => {
    const dto = plainToInstance(UpdateUserDto, { nom: '' });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'nom')).toBe(true);
  });
});
