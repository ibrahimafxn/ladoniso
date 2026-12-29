import { TestBed } from '@angular/core/testing';
import { TenantThemeService } from './tenant-theme.service';
import { SCHOOL_THEME_PRESETS } from './schools-api.service';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('TenantThemeService', () => {
  let service: TenantThemeService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(TenantThemeService);
  });

  it('réserve le bleu de navigation COSSEF au style autorisé', () => {
    const branding = {
      _id: 'pilot', nom: 'COSSEF', ville: 'Bamako',
      theme: { preset: 'cossef' as const },
    };
    const colors = service.cssVariables({ ...branding, allowedThemePresets: ['cossef'] });
    expect(colors['--color-nav-bg']).toBe('#0d47a1');
    expect(colors['--color-primary']).toBe('#0d47a1');
    expect(colors['--color-accent']).toBe('#ffd700');
    expect(colors['--color-nav-active-text']).toBe('#ffd700');
    const ink = luminance(colors['--color-primary-dark']);
    expect((luminance(colors['--color-accent']) + 0.05) / (ink + 0.05)).toBeGreaterThan(7);
    expect(service.cssVariables({ ...branding, allowedThemePresets: ['standard-doniso'] })['--color-nav-bg'])
      .not.toBe('#0d47a1');
  });

  it.each([...SCHOOL_THEME_PRESETS, 'personnalisé' as const])(
    'garde les surfaces sombres et les libellés lisibles avec le style %s',
    (preset) => {
      const school = {
        _id: 'owner',
        nom: 'École test',
        ville: 'Abidjan',
        allowedThemePresets: [...SCHOOL_THEME_PRESETS],
        theme:
          preset === 'personnalisé'
            ? {
                primary: '#000000',
                accent: '#080808',
                navText: '#000000',
                navBackground: '#ffffff',
                navBackgroundStrong: '#fafafa',
                surface: '#ffffff',
                accentLight: '#ffffff',
              }
            : { preset },
      };
      const light = service.cssVariables(school);
      const dark = service.cssVariables(school, 'dark');
      for (const surface of [
        'bg',
        'surface',
        'surface-alt',
        'primary-light',
        'accent-light',
        'nav-bg',
        'nav-bg-strong',
      ]) {
        const bg = luminance(dark['--color-' + surface]);
        expect(bg).toBeLessThan(0.08);
        const labels = surface.startsWith('nav-')
          ? ['nav-text', 'nav-active-text']
          : ['text', 'text-light', 'primary', 'accent'];
        for (const label of labels) {
          expect((luminance(dark['--color-' + label]) + 0.05) / (bg + 0.05)).toBeGreaterThanOrEqual(
            4.5,
          );
        }
      }
      expect(service.cssVariables(school, 'light')).toEqual(light);
    },
  );

  it('applique la palette privée autorisée, y compris les modes sombre et contrasté', () => {
    const branding = {
      _id: 'owner',
      nom: 'Clair de lune',
      ville: 'Abidjan',
      allowedThemePresets: ['standard-doniso', 'clair-de-lune'] as const,
      theme: { preset: 'clair-de-lune' as const },
    };
    const school = { ...branding, allowedThemePresets: [...branding.allowedThemePresets] };
    expect(service.resolve(school).primary).toBe('#075f89');
    expect(service.cssVariables(school, 'dark')['--color-bg']).toBe('#09151e');
    expect(service.cssVariables(school, 'contrast')['--color-bg']).toBe('#000000');
    expect(service.chromeColor(school)).toBe('#073f5c');
  });

  it('ne propose aucun thème privé sans droits explicites et ignore sa palette', () => {
    const branding = {
      _id: 'other',
      nom: 'Clair de lune',
      ville: 'Abidjan',
      theme: { preset: 'clair-de-lune' as const, primary: '#123456' },
    };
    expect(service.presetId(branding)).toBeNull();
    expect(service.resolve(branding).primary).toBe('#16603f');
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

  it('respecte le preset configuré même pour un ancien portail et ignore les noms proches', () => {
    const school = { _id: 'autre', slug: 'ladoniso-bis', nom: 'LadoniSô', ville: 'Abidjan' };
    expect(service.presetId(school)).toBeNull();
    expect(service.resolve(school).accent).toBe('#f68f22');
    expect(service.chromeColor({ ...school, slug: 'ladoniso', theme: {preset: 'standard-doniso'} })).toBe('#173b2e');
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
