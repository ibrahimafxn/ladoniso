import { TestBed } from '@angular/core/testing';
import { SupervisionLayoutComponent } from './supervision-layout.component';
import { AuthService } from '../../core/auth/auth.service';
import { AdminApiService } from '../../core/services/admin-api.service';
import { TranslationService } from '../../core/services/translation.service';

describe('Accès à la console supervision', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());
  it.each([
    [false, true],
    [true, false],
    [undefined, false],
  ])(
    'applique la politique serveur %s sans supprimer le verrou par défaut',
    (required, unlocked) => {
      TestBed.configureTestingModule({
        providers: [
          {
            provide: AuthService,
            useValue: {
              currentUser: () => ({
                email: 'owner@example.com',
                supervisionConsolePasswordRequired: required,
              }),
            },
          },
          { provide: AdminApiService, useValue: {} },
          { provide: TranslationService, useValue: {} },
        ],
      });
      const component = TestBed.runInInjectionContext(() => new SupervisionLayoutComponent());
      expect(component.unlocked()).toBe(unlocked);
    },
  );
});
