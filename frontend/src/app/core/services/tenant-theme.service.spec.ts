import { TestBed } from '@angular/core/testing';
import { TenantThemeService } from './tenant-theme.service';

describe('TenantThemeService', () => {
  let service: TenantThemeService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(TenantThemeService);
  });

  it('priorise le thème stocké sur le tenant', () => {
    const resolved = service.resolve({
      _id: 'tenant-a',
      slug: 'tenant-a',
      nom: 'Tenant A',
      ville: 'Abidjan',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
      theme: { primary: '#123456', navBackground: '#112233' },
    });
    expect(resolved.primary).toBe('#123456');
    expect(resolved.navBackground).toBe('#112233');
  });

  it('conserve le fallback historique Ladonisô sans fuite vers une autre école', () => {
    const ladoniso = service.resolve({
      _id: 'a',
      slug: 'ladoniso',
      nom: 'LadoniSô',
      ville: 'Bamako',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
    });
    const autre = service.resolve({
      _id: 'b',
      slug: 'ecole-b',
      nom: 'École B',
      ville: 'Abidjan',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
    });
    expect(ladoniso.accent).toBe('#ffd600');
    expect(autre.accent).toBe('#f68f22');
  });

  it('produit uniquement des variables CSS du tenant courant', () => {
    const vars = service.cssVariables({
      _id: 'a',
      slug: 'a',
      nom: 'A',
      ville: 'Abidjan',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
      theme: { primary: '#334455' },
    });
    expect(vars['--color-primary']).toBe('#334455');
    expect(vars['--brand-primary']).toBe('#334455');
  });

  it('permet à une école quelconque de choisir le preset Premium Noir & Or', () => {
    const branding = {
      _id: 'tenant-generic',
      slug: 'ecole-generique',
      nom: 'École Générique',
      ville: 'Abidjan',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
      theme: { preset: 'premium-noir-or' as const },
    };
    expect(service.presetId(branding)).toBe('premium-noir-or');
    expect(service.resolve(branding)).toEqual(
      expect.objectContaining({
        primary: '#141414',
        accent: '#ffd600',
        navBackground: '#111111',
      }),
    );
  });

  it('permet de revenir explicitement au preset DONISO Standard', () => {
    const branding = {
      _id: 'tenant-generic',
      slug: 'ecole-generique',
      nom: 'École Générique',
      ville: 'Abidjan',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
      theme: { preset: 'standard-doniso' as const },
    };
    expect(service.resolve(branding)).toEqual(
      expect.objectContaining({
        primary: '#16603f',
        accent: '#f68f22',
        navBackground: '#173b2e',
      }),
    );
  });

  it('ignore le preset Premium quand supervision le désactive pour le tenant', () => {
    const branding = {
      _id: 'tenant-generic',
      slug: 'ecole-generique',
      nom: 'École Générique',
      ville: 'Abidjan',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
      allowedThemePresets: ['standard-doniso' as const],
      theme: { preset: 'premium-noir-or' as const, primary: '#141414' },
    };
    expect(service.presetId(branding)).toBeNull();
    expect(service.resolve(branding)).toEqual(
      expect.objectContaining({
        primary: '#16603f',
        accent: '#f68f22',
        navBackground: '#173b2e',
      }),
    );
  });

  it('retire le fallback Premium Ladonisô quand supervision le désactive', () => {
    const branding = {
      _id: 'tenant-ladoniso',
      slug: 'ladoniso',
      nom: 'LadoniSô',
      ville: 'Bamako',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
      allowedThemePresets: ['standard-doniso' as const],
    };
    expect(service.presetId(branding)).toBeNull();
    expect(service.resolve(branding).accent).toBe('#f68f22');
  });
});
