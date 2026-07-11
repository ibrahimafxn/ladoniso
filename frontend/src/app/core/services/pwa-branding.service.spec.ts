import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { PwaBrandingService } from './pwa-branding.service';

describe('PwaBrandingService', () => {
  let service: PwaBrandingService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: DOCUMENT, useValue: document }],
    });
    service = TestBed.inject(PwaBrandingService);
  });

  it('applique les assets et la detection HILLS sans perturber JIN-A', () => {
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
    expect(service.logoUrlFor(hills)).toBe('assets/images/hills-view-logo.svg');
    expect(service.loginVisualUrlFor(hills)).toBe('assets/images/hills-view-login.svg');
  });

  it('applique les assets Ladonisô sans modifier les autres écoles', () => {
    const ladoniso = {
      _id: 'school-ladoniso',
      slug: 'ladoniso-bamako',
      nom: 'LadoniSô',
      ville: 'Bamako',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
    } as const;

    expect(service.isLadonisoSchool(ladoniso)).toBe(true);
    expect(service.isJinSchool(ladoniso)).toBe(false);
    expect(service.isHillsViewSchool(ladoniso)).toBe(false);
    expect(service.logoUrlFor(ladoniso)).toBe('assets/icons/ladoniso-logo.jpg');
    expect(service.loginVisualUrlFor(ladoniso)).toBe(
      'assets/images/ladoniso_rentree_wide.png',
    );
  });
});
