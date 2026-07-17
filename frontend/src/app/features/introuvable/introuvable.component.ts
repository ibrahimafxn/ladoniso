import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { UserJourneyService } from '../../core/services/user-journey.service';

/**
 * Page « introuvable » (404) de l'application.
 *
 * Sans elle, toute URL inconnue retombait sur le filet `**`, qui la
 * re-préfixait indéfiniment (`/slug/logiciel/slug/logiciel/…`) : l'utilisateur
 * restait bloqué sur un écran de chargement pendant que l'URL grossissait.
 * Elle offre désormais une sortie explicite vers l'espace de l'utilisateur.
 */
@Component({
  selector: 'app-introuvable',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="introuvable">
      <p class="introuvable__code">404</p>
      <h1 class="introuvable__titre">Cette page n'existe pas</h1>
      <p class="introuvable__texte">
        Le lien que vous avez suivi est peut-être périmé, ou l'adresse comporte une erreur.
      </p>
      <button type="button" class="introuvable__action" (click)="retourAccueil()">
        Retourner à mon accueil
      </button>
    </section>
  `,
  styles: [
    `
      .introuvable {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 0.75rem;
        padding: 3rem 1.25rem;
        text-align: center;
        min-height: 60vh;
      }
      .introuvable__code {
        font-size: 3.5rem;
        font-weight: 800;
        line-height: 1;
        margin: 0;
        color: var(--couleur-primaire, #1d4ed8);
      }
      .introuvable__titre {
        font-size: 1.25rem;
        margin: 0;
      }
      .introuvable__texte {
        margin: 0;
        max-width: 34rem;
        color: var(--texte-secondaire, #6b7280);
      }
      .introuvable__action {
        margin-top: 0.75rem;
        padding: 0.75rem 1.25rem;
        border: none;
        border-radius: 0.5rem;
        background: var(--couleur-primaire, #1d4ed8);
        color: #fff;
        font-weight: 600;
        cursor: pointer;
        min-height: 44px;
      }
    `,
  ],
})
export class IntrouvableComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  private journey = inject(UserJourneyService);

  private readonly accueil = computed(() => {
    const user = this.auth.currentUser();
    if (!user) return '/login';
    return this.journey.canonicalHomeRouteFor(user);
  });

  retourAccueil(): void {
    void this.router.navigateByUrl(this.accueil(), { replaceUrl: true });
  }
}
