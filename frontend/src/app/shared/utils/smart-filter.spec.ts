import { pageBounds, paginate } from './smart-filter';

describe('Pagination locale', () => {
  it('affiche la dernière page disponible après suppression', () => {
    expect(paginate([1, 2, 3], 3, 2)).toEqual([3]);
    expect(paginate([1, 2, 3, 4], 3, 2)).toEqual([3, 4]);
  });

  it('gère une liste vide et les paramètres invalides', () => {
    expect(pageBounds(0, 5, 10)).toEqual({ page: 1, totalPages: 1, start: 0, end: 0 });
    expect(paginate([1, 2], -1, 1)).toEqual([1]);
    expect(paginate([1, 2], NaN, 0)).toEqual([1]);
  });
});
