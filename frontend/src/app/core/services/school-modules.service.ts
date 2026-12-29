import { needsMfaChallenge } from '../auth/mfa-policy';
import { computed, inject, Injectable, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { SchoolsApiService } from './schools-api.service';
import { UserJourneyService } from './user-journey.service';

export interface SchoolOptions {
  _id: string;
  planningActif?: boolean;
  pointageActif?: boolean;
}

export const SCHOOL_MODULES = [
  { key: 'planningActif', label: 'Emploi du temps', route: 'emploi-du-temps',
    hint: 'Les créneaux sont conservés si vous désactivez le planning.' },
  { key: 'pointageActif', label: 'Pointage des entrées et sorties', route: 'pointage',
    hint: 'L’appel en classe reste disponible. Les pointages enregistrés sont conservés.' },
] as const;

@Injectable({ providedIn: 'root' })
export class SchoolModulesService {
  private readonly auth = inject(AuthService);
  private readonly state = signal<SchoolOptions | null>(null);
  private readonly profile = computed(() => {
    const current = this.state();
    return current?._id === this.auth.currentUser()?.ecoleId ? current : null;
  });
  readonly planning = computed(() => this.allows('emploi-du-temps'));
  readonly pointage = computed(() => this.allows('pointage'));

  allows(route: string): boolean {
    const path = route.replace(/^\//, '');
    const option = SCHOOL_MODULES.find((item) => item.route === path);
    if (!option) return true;
    const profile = this.profile();
    return !!profile && profile[option.key] !== false;
  }

  update(school: string, profile: SchoolOptions | null): void {
    if (school !== this.auth.currentUser()?.ecoleId) return;
    this.state.set(profile?._id === school ? profile : null);
  }
}

/** Recharge les options à l'entrée de l'école et lors d'un accès direct au planning. */
export const schoolModulesGuard: CanActivateFn = (route) => {
  const user = inject(AuthService).currentUser();
  if (user?.mustChangePassword || needsMfaChallenge(user)) return false;
  if (!user?.ecoleId || !user.roles.some((r) =>
    ['PARENT', 'ENSEIGNANT', 'ATSEM', 'SURVEILLANT', 'DIRECTEUR', 'ADMIN'].includes(r))) return true;
  const modules = inject(SchoolModulesService);
  const router = inject(Router);
  const journey = inject(UserJourneyService);
  const school = user.ecoleId;
  return inject(SchoolsApiService).getMonEcoleProfil().pipe(
    catchError(() => of(null)),
    map((profile) => {
      modules.update(school, profile);
      return modules.allows(route.routeConfig?.path ?? '')
        ? true : router.parseUrl(journey.canonicalHomeRouteFor(user));
    }),
  );
};
