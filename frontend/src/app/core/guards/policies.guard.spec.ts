import { TestBed } from '@angular/core/testing';
import { Router, RouterStateSnapshot, provideRouter } from '@angular/router';
import { firstValueFrom, of, throwError } from 'rxjs';
import { PoliciesApiService } from '../services/policies-api.service';
import { policiesGuard } from './policies.guard';

describe('policiesGuard', () => {
  let policiesApi: { requiredForMe: jest.Mock };
  let router: Router;

  beforeEach(() => {
    policiesApi = { requiredForMe: jest.fn() };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: PoliciesApiService, useValue: policiesApi }],
    });
    router = TestBed.inject(Router);
  });

  it('autorise la navigation quand toutes les politiques requises sont acceptées', async () => {
    policiesApi.requiredForMe.mockReturnValue(of({ allAccepted: true, required: [] }));

    const result = await firstValueFrom(
      TestBed.runInInjectionContext(() =>
        policiesGuard({} as never, { url: '/dashboard' } as RouterStateSnapshot),
      ) as ReturnType<typeof policiesApi.requiredForMe>,
    );

    expect(result).toBe(true);
  });

  it('redirige vers la validation des politiques quand une acceptation manque', async () => {
    policiesApi.requiredForMe.mockReturnValue(
      of({
        allAccepted: false,
        required: [{ id: 'policy-1', accepted: false }],
      }),
    );

    const result = await firstValueFrom(
      TestBed.runInInjectionContext(() =>
        policiesGuard({} as never, { url: '/dashboard' } as RouterStateSnapshot),
      ) as ReturnType<typeof policiesApi.requiredForMe>,
    );

    expect(result).toEqual(
      router.createUrlTree(['/politiques/validation'], {
        queryParams: { returnUrl: '/dashboard' },
      }),
    );
  });

  it('redirige vers la validation si la vérification API échoue', async () => {
    policiesApi.requiredForMe.mockReturnValue(throwError(() => new Error('network')));

    const result = await firstValueFrom(
      TestBed.runInInjectionContext(() =>
        policiesGuard({} as never, { url: '/dashboard' } as RouterStateSnapshot),
      ) as ReturnType<typeof policiesApi.requiredForMe>,
    );

    expect(result).toEqual(router.createUrlTree(['/politiques/validation']));
  });
});
