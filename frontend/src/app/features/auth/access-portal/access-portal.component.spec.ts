import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { AccessPortalComponent } from './access-portal.component';
import { SchoolsApiService } from '../../../core/services/schools-api.service';
import { TranslationService } from '../../../core/services/translation.service';
import { translationStub } from '../../../../testing/translation-stub';

describe('AccessPortalComponent', () => {
  let schoolsApi: { searchPublicDirectory: jest.Mock };
  let router: Router;
  let routeSnapshotData: Record<string, unknown>;

  beforeEach(async () => {
    localStorage.clear();
    routeSnapshotData = {};
    schoolsApi = {
      searchPublicDirectory: jest.fn().mockReturnValue(of([])),
    };

    await TestBed.configureTestingModule({
      imports: [AccessPortalComponent],
      providers: [
        provideRouter([]),
        { provide: SchoolsApiService, useValue: schoolsApi },
        { provide: ActivatedRoute, useValue: { snapshot: { data: routeSnapshotData } } },
        { provide: TranslationService, useValue: translationStub() },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    jest.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  it('crée le composant', () => {
    const fixture = TestBed.createComponent(AccessPortalComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it("redirige le portail général vers le portail ministère s'il n'y a pas d'école mémorisée", () => {
    TestBed.createComponent(AccessPortalComponent);

    expect(router.navigate).toHaveBeenCalledWith(['/login/ministere'], { replaceUrl: true });
  });

  it('n’appelle pas la recherche si la saisie est trop courte', () => {
    const fixture = TestBed.createComponent(AccessPortalComponent);

    fixture.componentInstance.onSchoolQueryChange('a');

    expect(schoolsApi.searchPublicDirectory).not.toHaveBeenCalled();
  });

  it('redirige vers le login école depuis un résultat', () => {
    const fixture = TestBed.createComponent(AccessPortalComponent);

    fixture.componentInstance.goToSchoolLogin('school-1');

    expect(router.navigate).toHaveBeenCalledWith(['/login/ecole', 'school-1']);
  });

  it("redirige le portail général vers l'école mémorisée", () => {
    localStorage.setItem('doniso-pwa-school-id', 'school-2');

    TestBed.createComponent(AccessPortalComponent);

    expect(router.navigate).toHaveBeenCalledWith(['/login/ecole', 'school-2'], {
      queryParams: { audience: 'family' },
      replaceUrl: true,
    });
  });

  it("affiche le portail plateforme complet sur l'entrée super admin", () => {
    routeSnapshotData['skipGeneralLoginRedirect'] = true;
    localStorage.setItem('doniso-pwa-school-id', 'school-2');

    TestBed.createComponent(AccessPortalComponent);

    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('affiche une erreur fonctionnelle si la recherche échoue', async () => {
    schoolsApi.searchPublicDirectory.mockReturnValue(throwError(() => new Error('network')));
    const fixture = TestBed.createComponent(AccessPortalComponent);

    fixture.componentInstance.onSchoolQueryChange('Danané');
    await new Promise((resolve) => setTimeout(resolve, 320));

    expect(fixture.componentInstance.error()).toContain('recherche');
  });
});
