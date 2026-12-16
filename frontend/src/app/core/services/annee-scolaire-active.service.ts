import { Injectable, inject, untracked } from '@angular/core';
import { Observable, of, shareReplay } from 'rxjs';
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
 * Le résultat est mémorisé POUR LA SESSION, par identité connectée. Douze
 * écrans appellent `resolve()` dans leur constructeur et retiennent leur
 * premier chargement derrière sa réponse : sans mémorisation, ouvrir les
 * dossiers puis une fiche élève puis les bulletins payait trois fois le
 * même aller-retour, en série avant le moindre affichage.
 *
 * La garantie d'origine tient toujours : le cache vit dans un singleton
 * `root`, donc un vrai chargement de page (F5, retour sur l'app) le jette.
 * Une clôture d'année faite depuis l'app appelle `invalider()`.
 */
@Injectable({ providedIn: 'root' })
export class AnneeScolaireActiveService {
  private schoolsApi = inject(SchoolsApiService);
  private auth = inject(AuthService);

  /** Résolution en cours ou déjà obtenue, et pour QUELLE identité. */
  private memo: { identite: string; annee$: Observable<string> } | null = null;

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

  /**
   * Jette la valeur mémorisée. À appeler après avoir fait basculer l'année
   * active en base, sans quoi les écrans déjà visités continueraient de
   * lire l'ancienne jusqu'au prochain chargement de page.
   */
  invalider(): void {
    this.memo = null;
  }

  /** Année courante résolue depuis la configuration de l'école. */
  resolve(): Observable<string> {
    // `untracked` : `resolve()` est appelé depuis des constructeurs de
    // composants, et rien n'interdit qu'un `effect()` l'appelle un jour.
    // L'identité connectée ne doit pas devenir une dépendance de l'appelant.
    const identite = untracked(() => {
      const user = this.auth.currentUser();
      return `${user?.userId ?? ''}|${user?.ecoleId ?? ''}`;
    });
    const memo = this.memo;
    if (memo && memo.identite === identite) return memo.annee$;

    const annee$ = this.schoolsApi.getMonEcoleProfil().pipe(
      map((profil) => this.resolveFromProfil(profil)),
      catchError(() => {
        // Un échec ne se mémorise pas : il figerait le repli pour toute la
        // session alors que l'appel suivant aurait pu aboutir.
        if (this.memo?.annee$ === annee$) this.memo = null;
        return of(this.fallback());
      }),
      // `refCount: false` : la valeur survit au désabonnement de l'écran qui
      // l'a demandée — c'est précisément ce qu'on mémorise.
      shareReplay({ bufferSize: 1, refCount: false }),
    );

    this.memo = { identite, annee$ };
    return annee$;
  }
}
