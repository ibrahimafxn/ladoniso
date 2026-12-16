import { TestBed } from '@angular/core/testing';
import { TokenStorageService } from './token-storage.service';

describe('TokenStorageService', () => {
  let service: TokenStorageService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [TokenStorageService] });
    service = TestBed.inject(TokenStorageService);
    service.clearTokens();
  });

  afterEach(() => service.clearTokens());

  it('stocke et récupère les tokens', () => {
    service.setTokens('acc', 'ref');
    expect(service.getAccessToken()).toBe('acc');
    expect(service.getRefreshToken()).toBe('ref');
  });

  it('efface les données familiales en conservant les préférences générales', () => {
    const keys = ['parent-summary:s:p:a', 'parent-selected-child:s:p', 'aide-maison:s:p:b'];
    for (const key of keys) localStorage.setItem(key, 'data');
    localStorage.setItem('lang', 'fr');
    service.clearTokens();
    for (const key of keys) expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem('lang')).toBe('fr');
    localStorage.removeItem('lang');
  });

  it('efface les tokens', () => {
    service.setTokens('acc', 'ref');
    service.clearTokens();
    expect(service.getAccessToken()).toBeNull();
    expect(service.getRefreshToken()).toBeNull();
  });

  it('hasAccessToken retourne true si token présent', () => {
    service.setTokens('acc', 'ref');
    expect(service.hasAccessToken()).toBe(true);
  });

  it('hasAccessToken retourne false si token absent', () => {
    expect(service.hasAccessToken()).toBe(false);
  });
});
