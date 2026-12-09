import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

@Component({
  selector: 'app-service-indisponible',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="unavailable" aria-labelledby="unavailable-title">
      <h1 id="unavailable-title">Le portail est momentanément indisponible</h1>
      <p>La connexion au service n’a pas abouti. Réessayez dans quelques instants.</p>
      <button type="button" (click)="retry()">Réessayer</button>
      <a routerLink="/login">Rechercher une école</a>
    </section>
  `,
  styles: [
    `
      .unavailable {
        display: grid;
        justify-items: center;
        gap: 1rem;
        text-align: center;
        padding: 2rem 1rem;
        max-width: 40rem;
        margin: auto;
      }
      h1 {
        font-size: clamp(1.3rem, 4vw, 2rem);
        margin: 0;
      }
      p {
        line-height: 1.6;
        margin: 0;
      }
      button,
      a {
        min-height: 44px;
        padding: 0.75rem 1rem;
      }
      button {
        border: 0;
        border-radius: 0.5rem;
        background: var(--couleur-primaire, #142d58);
        color: white;
        font: inherit;
        cursor: pointer;
      }
    `,
  ],
})
export class ServiceIndisponibleComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  retry(): void {
    const slug = this.route.snapshot.queryParamMap.get('ecole');
    void this.router.navigate(slug ? ['/login', slug] : ['/login'], { replaceUrl: true });
  }
}
