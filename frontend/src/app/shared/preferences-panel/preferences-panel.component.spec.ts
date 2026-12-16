import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PreferencesPanelComponent } from './preferences-panel.component';
import { PreferencesService } from '../../core/services/preferences.service';
import { PwaBrandingService } from '../../core/services/pwa-branding.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { SchoolLoginBranding } from '../../core/services/schools-api.service';
import { translationStub } from '../../../testing/translation-stub';

describe('PreferencesPanelComponent — styles privés', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('propose Clair de lune, applique le choix au clic puis le masque si les droits sont retirés', async () => {
    const branding = signal<SchoolLoginBranding | null>({
      _id: 'school-1',
      nom: 'Clair de lune',
      ville: 'Abidjan',
      allowedThemePresets: ['standard-doniso', 'clair-de-lune'],
    });
    await TestBed.configureTestingModule({
      imports: [PreferencesPanelComponent],
      providers: [
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({ userId: 'parent-1', ecoleId: 'school-1', roles: ['PARENT'] }),
          },
        },
        {
          provide: PwaBrandingService,
          useValue: {
            currentBranding: branding,
            activeManifestSchoolId: signal('school-1'),
            preferredSchoolId: signal(null),
          },
        },
        { provide: TranslationService, useValue: translationStub() },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(PreferencesPanelComponent);
    const preferences = TestBed.inject(PreferencesService);
    preferences.openPanel();
    fixture.detectChanges();
    const choice = fixture.nativeElement.querySelector(
      '.preferences-choice--school',
    ) as HTMLButtonElement;
    expect(choice.textContent).toContain('Clair de lune');
    choice.click();
    fixture.detectChanges();
    expect(choice.getAttribute('aria-pressed')).toBe('true');
    expect(preferences.themeBranding()?.theme?.preset).toBe('clair-de-lune');
    branding.update((school) => ({ ...school!, allowedThemePresets: ['standard-doniso'] }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.preferences-choice--school')).toBeNull();
    expect(preferences.effectivePalette()).toBe('ivoire');
  });
});
