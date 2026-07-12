import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { SchoolsApiService } from './schools-api.service';
import { AuthService } from '../auth/auth.service';
import { currentSchoolYearForContext } from '../../shared/utils/school-year';

/**
 * Résout « l'année scolaire courante » d'une école, avec une source de
 * vérité unique pour toutes les pages (bulletins, listes, exports…) :
 *
 *  1. `anneeScolaireActive` configurée sur la fiche établissement — c'est
 *     elle que le protocole de clôture d'année fait basculer ;
 *  2. repli : année du contexte école (ex. 2026-2027 pour Ladonisô tant
 *     que la bascule n'a pas eu lieu), sinon année calendaire (septembre).
 *
 * Volontairement SANS cache : une clôture d'année pendant la session doit
 * se refléter au prochain chargement de page, et l'appel `getMonEcole`
 * reste léger.
 */
@Injectable({ providedIn: 'root' })
export class AnneeScolaireActiveService {
  private schoolsApi = inject(SchoolsApiService);
  private auth = inject(AuthService);

  /** Année courante sans appel réseau (repli contexte uniquement). */
  fallback(): string {
    return currentSchoolYearForContext(this.auth.currentUser());
  }

  /** Année courante résolue depuis la configuration de l'école. */
  resolve(): Observable<string> {
    const fallback = this.fallback();
    return this.schoolsApi.getMonEcole().pipe(
      // Une valeur configurée malformée ne doit jamais atteindre les écrans
      // ni les requêtes API : on ne l'accepte qu'au format « 2026-2027 ».
      map((ecole) => {
        const configuree = ecole?.anneeScolaireActive?.trim();
        return configuree && /^\d{4}-\d{4}$/.test(configuree) ? configuree : fallback;
      }),
      catchError(() => of(fallback)),
    );
  }
}
