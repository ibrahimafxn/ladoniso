import { Injectable, effect, inject, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { UtilisateursApiService } from './utilisateurs-api.service';

/**
 * Source unique de vérité pour la photo de profil du compte connecté.
 * Partagée entre le header (staff-hero), la page Profil et l'Annuaire pour
 * que la photo se rafraîchisse partout dès qu'elle est changée, sans
 * attendre un rechargement de page.
 *
 * Réagit aussi aux changements d'identité dans le même onglet (logout/login,
 * incarnation SUPER_ADMIN…) : sans ça, la photo du compte précédent restait
 * affichée au compte suivant, ce service étant un singleton `root` qui ne se
 * recrée jamais.
 */
@Injectable({ providedIn: 'root' })
export class ProfilePhotoService {
  private readonly auth = inject(AuthService);
  private readonly utilisateursApi = inject(UtilisateursApiService);

  private readonly _photoUrl = signal<string | null>(null);
  readonly photoUrl = this._photoUrl.asReadonly();
  private loadedForUserId: string | null = null;

  constructor() {
    effect(() => {
      const user = this.auth.currentUser();

      if (!user) {
        this.loadedForUserId = null;
        this._photoUrl.set(null);
        return;
      }

      if (this.loadedForUserId === user.userId) return;

      // Nouvelle identité : on efface d'abord la photo précédente pour ne
      // jamais l'attribuer, même brièvement, au compte qui vient d'arriver.
      const requestedForUserId = user.userId;
      this.loadedForUserId = requestedForUserId;
      this._photoUrl.set(null);

      // Comptes transversaux sans ecoleId (SUPERVISEUR_*, MINISTRE, DRH…) :
      // TenantGuard refuse /users/me, sauf pour SUPER_ADMIN qui le traverse.
      if (!user.ecoleId && !this.auth.hasRole('SUPER_ADMIN')) return;

      this.utilisateursApi.getMe().subscribe({
        // Garde anti-course : si l'identité a de nouveau changé pendant que
        // cette requête était en vol, on ignore sa réponse (trop tardive).
        next: (profile) => {
          if (this.loadedForUserId !== requestedForUserId) return;
          this._photoUrl.set(profile?.photoUrl ?? null);
        },
        error: () => {
          if (this.loadedForUserId !== requestedForUserId) return;
          this._photoUrl.set(null);
        },
      });
    });
  }

  /** Met à jour immédiatement après un upload réussi (évite un aller-retour réseau). */
  set(url: string | null): void {
    this.loadedForUserId = this.auth.currentUser()?.userId ?? null;
    this._photoUrl.set(url);
  }
}
