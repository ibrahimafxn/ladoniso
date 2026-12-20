import { computed, inject, Injectable, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of, tap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { SchoolsApiService } from './schools-api.service';
import { UserJourneyService } from './user-journey.service';

@Injectable({ providedIn: 'root' })
export class SchoolModulesService {
  private readonly auth = inject(AuthService);
  private readonly state = signal<{ school: string; enabled: boolean } | null>(null);
  readonly planning = computed(() => {
    const current = this.state();
    return !!current && current.school === this.auth.currentUser()?.ecoleId && current.enabled;
  });

  setPlanning(school: string, enabled: boolean): void {
    if (school === this.auth.currentUser()?.ecoleId) this.state.set({ school, enabled });
  }
}

/** Recharge les options à l'entrée de l'école et lors d'un accès direct au planning. */
export const schoolModulesGuard: CanActivateFn = (route) => {
  const user = inject(AuthService).currentUser();
  if (!user?.ecoleId || !user.roles.some((r) =>
    ['PARENT', 'ENSEIGNANT', 'ATSEM', 'SURVEILLANT', 'DIRECTEUR', 'ADMIN'].includes(r))) return true;
  const modules = inject(SchoolModulesService);
  const router = inject(Router);
  const journey = inject(UserJourneyService);
  const planningRoute = route.routeConfig?.path === 'emploi-du-temps';
  return inject(SchoolsApiService).getMonEcoleProfil().pipe(
    map((profile) => profile._id === user.ecoleId && profile.planningActif !== false),
    catchError(() => of(false)),
    tap((enabled) => modules.setPlanning(user.ecoleId, enabled)),
    map((enabled) => !planningRoute || enabled
      ? true : router.parseUrl(journey.canonicalHomeRouteFor(user))),
  );
};
