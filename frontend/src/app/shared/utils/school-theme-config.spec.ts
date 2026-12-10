import { themeForSave } from './school-theme-config';
import { SchoolThemeConfig } from '../../core/services/schools-api.service';
describe('Sérialisation des thèmes école', () => {
  it('conserve les couleurs personnalisées mais retire les métadonnées Mongo renvoyées par une ancienne API', () => {
    const legacy = {
      preset: 'premium-noir-or',
      primary: '#123456',
      _id: 'mongo-subdocument',
      __v: 1,
      unknown: '#654321',
    } as unknown as SchoolThemeConfig;
    expect(themeForSave(legacy, 'premium-noir-or')).toEqual({
      preset: 'premium-noir-or',
      primary: '#123456',
    });
  });
  it('réinitialise la palette lors d’un véritable changement de style', () =>
    expect(
      themeForSave({ preset: 'premium-noir-or', primary: '#123456' }, 'standard-doniso'),
    ).toEqual({ preset: 'standard-doniso' }));
});
