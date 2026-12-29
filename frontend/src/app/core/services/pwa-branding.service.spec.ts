import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { PwaBrandingService } from './pwa-branding.service';

describe('PwaBrandingService', () => {
  it('restaure synchroniquement le thème connu sans passage par Standard', () => {
    service.applySchoolBranding('clair-id', {
      _id: 'clair-id',
      slug: 'clair',
      nom: 'Clair de lune',
      ville: 'Abidjan',
      allowedThemePresets: ['standard-doniso', 'clair-de-lune'],
      theme: { preset: 'clair-de-lune' },
    });
    service.useDefaultBranding();
    service.hydrateSchoolBranding('clair-id', 'clair');
    expect(service.currentBranding()?.theme?.preset).toBe('clair-de-lune');
    expect(service.brandingPending()).toBe(false);
    service.applySchoolBranding('clair-id');
    expect(service.currentBranding()?.theme?.preset).toBe('clair-de-lune');
  });

  it('utilise un socle neutre sans enregistrer le provisoire ni le cache d’une autre école', () => {
    service.cacheLoginBranding('other', {
      _id: 'other',
      nom: 'Autre',
      ville: '',
      theme: { preset: 'clair-de-lune' },
    });
    service.hydrateSchoolBranding('new-school', 'nouvelle');
    expect(service.brandingPending()).toBe(true);
    expect(service.currentBranding()?.theme?.primary).toBe('#475569');
    expect(service.getCachedLoginBranding('new-school')).toBeNull();
    expect(service.currentBranding()?.allowedThemePresets).toEqual(['standard-doniso']);
    service.applySchoolBranding('new-school', {
      _id: 'new-school',
      nom: 'Nouvelle',
      ville: '',
      theme: { preset: 'standard-doniso' },
    });
    expect(service.brandingPending()).toBe(false);
    expect(service.getCachedLoginBranding('new-school')?._id).toBe('new-school');
  });

  it('utilise le logo DONISO pour toute école sans logo personnalisé', () => {
    expect(service.logoUrlFor(null)).toBe('assets/icons/doniso-logo.jpg');
    expect(service.schoolLogoUrl()).toBe('assets/icons/doniso-logo.jpg');
  });

  it('revient au logo DONISO si le logo personnalisé échoue au chargement', () => {
    const branding = {
      _id: 'A',
      nom: 'École A',
      slug: 'ecole-a',
      ville: '',
      typeEtablissement: 'mixte',
      logoUrl: 'https://cdn.test/a.webp',
    } as const;
    service.applySchoolBranding('A', branding);
    expect(service.schoolLogoUrl()).toBe(branding.logoUrl);
    service.markLogoLoadFailed(branding.logoUrl);
    expect(service.schoolLogoUrl()).toBe('assets/icons/doniso-logo.jpg');
  });

  it('ne transmet pas le logo d’une école à une autre et restaure l’identité DONISO à la sortie', () => {
    service.applySchoolBranding('A', {
      _id: 'A',
      nom: 'École A',
      slug: 'a',
      ville: '',
      typeEtablissement: 'mixte',
      logoUrl: 'https://cdn.test/a.webp',
    });
    service.applySchoolBranding('B', {
      _id: 'B',
      nom: 'École B',
      slug: 'b',
      ville: '',
      typeEtablissement: 'mixte',
      logoUrl: null,
    });
    expect(service.schoolLogoUrl()).toBe('assets/icons/doniso-logo.jpg');
    expect(document.title).toBe('École B - DONISO');
    service.reset();
    expect(document.title).toBe('DONISO');
    expect(document.querySelector('link[rel="manifest"]')?.getAttribute('href')).toBe(
      'manifest.webmanifest',
    );
  });
  let service: PwaBrandingService;

  beforeEach(() => {
    window.localStorage.clear();
    TestBed.configureTestingModule({
      providers: [{ provide: DOCUMENT, useValue: document }],
    });
    service = TestBed.inject(PwaBrandingService);
  });

  it('ne transmet pas les visuels historiques à une école homonyme ou au thème standard', () => {
    const school = { _id: 'nouvelle', slug: 'ladoniso-annexe', nom: 'LadoniSô', ville: 'Abidjan' };
    expect(service.loginVisualUrlFor(school)).toBeNull();
    expect(service.loginVisualUrlFor({ ...school, slug: 'ladoniso', theme: { preset: 'standard-doniso' } })).toBeNull();
    expect(service.loginVisualUrlFor({ ...school, slug: 'hills-view-bis', nom: 'Hills View' })).toBeNull();
  });

  it('applique le visuel historique HILLS sans perturber JIN-A', () => {
    const hills = {
      _id: 'school-hills',
      slug: 'hills-view-international-school',
      nom: 'Hills View International School',
      ville: 'Abidjan',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
    } as const;

    expect(service.isHillsViewSchool(hills)).toBe(true);
    expect(service.isJinSchool(hills)).toBe(false);
    expect(service.logoUrlFor(hills)).toBe('assets/icons/doniso-logo.jpg');
    expect(service.loginVisualUrlFor(hills)).toBe('assets/images/hills-view-login.svg');
  });

  it('applique le visuel historique Ladonisô sans logo école configuré', () => {
    const ladoniso = {
      _id: 'school-ladoniso',
      slug: 'ladoniso',
      nom: 'LadoniSô',
      ville: 'Bamako',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
    } as const;

    expect(service.isLadonisoSchool(ladoniso)).toBe(true);
    expect(service.isJinSchool(ladoniso)).toBe(false);
    expect(service.isHillsViewSchool(ladoniso)).toBe(false);
    expect(service.logoUrlFor(ladoniso)).toBe('assets/icons/doniso-logo.jpg');
    expect(service.loginVisualUrlFor(ladoniso)).toBe('assets/images/ladoniso_rentree_wide.png');
  });

  it('retire le visuel historique Ladonisô quand Premium est désactivé', () => {
    const ladoniso = {
      _id: 'school-ladoniso',
      slug: 'ladoniso',
      nom: 'LadoniSô',
      ville: 'Bamako',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
      allowedThemePresets: ['standard-doniso'],
    } as const;

    expect(service.loginVisualUrlFor(ladoniso)).toBeNull();
  });

  it("n'applique pas Premium depuis le contexte JWT optimiste", () => {
    const branding = service.brandingFromSchoolContext('school-ladoniso', 'ladoniso');

    expect(branding).toEqual(
      expect.objectContaining({
        allowedThemePresets: ['standard-doniso'],
        theme: expect.objectContaining({ preset: 'standard-doniso' }),
      }),
    );
    expect(service.loginVisualUrlFor(branding)).toBeNull();
  });

  it("priorise le branding configuré par l'école sur les assets historiques", () => {
    const ladoniso = {
      _id: 'school-ladoniso',
      slug: 'ladoniso',
      nom: 'LadoniSô',
      ville: 'Bamako',
      typeEtablissement: 'mixte',
      logoUrl: 'https://cdn.test/schools/school-ladoniso/branding/logo.webp',
      loginMarketingUrl: 'https://cdn.test/schools/school-ladoniso/branding/login-visual.webp',
    } as const;

    expect(service.logoUrlFor(ladoniso)).toBe(
      'https://cdn.test/schools/school-ladoniso/branding/logo.webp',
    );
    expect(service.loginVisualUrlFor(ladoniso)).toBe(
      'https://cdn.test/schools/school-ladoniso/branding/login-visual.webp',
    );
  });

  it('construit un branding immédiat depuis le contexte JWT pour éviter le flash du thème par défaut', () => {
    const branding = service.brandingFromSchoolContext('school-ladoniso', 'ladoniso');

    expect(branding).toEqual(
      expect.objectContaining({
        _id: 'school-ladoniso',
        slug: 'ladoniso',
      }),
    );
    expect(service.isLadonisoSchool(branding)).toBe(false);
    expect(service.logoUrlFor(branding)).toBe('assets/icons/doniso-logo.jpg');
  });

  it("mémorise qu'une PWA école a été installée", () => {
    expect(service.hasInstalledPwaForSchool('school-ladoniso', 'ladoniso')).toBe(false);

    service.markPwaInstalledForSchool('school-ladoniso', 'ladoniso');

    expect(service.hasInstalledPwaForSchool('school-ladoniso', null)).toBe(true);
    expect(service.hasInstalledPwaForSchool(null, 'ladoniso')).toBe(true);
    expect(service.hasInstalledPwaForSchool('autre-ecole', 'autre')).toBe(false);
  });
});
