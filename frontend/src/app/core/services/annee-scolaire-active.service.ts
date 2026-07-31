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
 * Passe par `GET /schools/mon-ecole/profil` (accessible à tout rôle du
 * tenant — parent, staff, direction), PAS `GET /schools/mon-ecole` qui est
 * réservé DIRECTEUR/ADMIN : un premier appel via cette route réservée
 * échouait silencieusement (catchError → repli) pour tout autre rôle,
 * figeant l'année affichée sur le repli au lieu de l'année réellement
 * active en base.
 *
 * Volontairement SANS cache : une clôture d'année pendant la session doit
 * se refléter au prochain chargement de page, et l'appel reste léger.
 */
@Injectable({ providedIn: 'root' })
export class AnneeScolaireActiveService {
  private schoolsApi = inject(SchoolsApiService);
  private auth = inject(AuthService);

  /** Année courante sans appel réseau (repli contexte uniquement). */
  fallback(): string {
    return currentSchoolYearForContext(this.auth.currentUser());
  }

  /**
   * Valide `anneeScolaireActive` (format « 2026-2027 » uniquement) à partir
   * d'un profil déjà chargé par l'appelant — évite un second appel réseau à
   * `getMonEcoleProfil()` pour les pages qui ont besoin d'autres champs du
   * même profil (ex. liste `anneesScolaires` pour un sélecteur d'année).
   */
  resolveFromProfil(profil: { anneeScolaireActive?: string | null } | null | undefined): string {
    const configuree = profil?.anneeScolaireActive?.trim();
    return configuree && /^\d{4}-\d{4}$/.test(configuree) ? configuree : this.fallback();
  }

  /** Année courante résolue depuis la configuration de l'école. */
  resolve(): Observable<string> {
    return this.schoolsApi.getMonEcoleProfil().pipe(
      map((profil) => this.resolveFromProfil(profil)),
      catchError(() => of(this.fallback())),
    );
  }
}
