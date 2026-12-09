import { AuthService } from '../../core/auth/auth.service';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { finalize } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';
import { TranslationService } from '../../core/services/translation.service';

const UNLOCK_KEY = 'doniso-console-unlocked';

function readUnlocked(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

/**
 * Layout premium de la console d'administration plateforme (US-ADM-08).
 * Enveloppe les pages super-admin (supervision, écoles, référentiel, création)
 * d'une barre de contexte cohérente + router-outlet.
 *
 * Porte par mot de passe : le mot de passe est vérifié côté serveur
 * (POST /admin/console/verify-password, throttlé), plus lisible dans le
 * bundle JS livré au navigateur. Barrière d'affichage secondaire : la
 * sécurité réelle reste le JWT + Role.SUPER_ADMIN déjà exigés par le guard
 * de route. Déverrouillage mémorisé le temps de la session (sessionStorage).
 */
@Component({
  selector: 'app-supervision-layout',
  standalone: true,
  imports: [FormsModule, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './supervision-layout.component.html',
  styleUrls: ['./supervision-layout.component.scss'],
})
export class SupervisionLayoutComponent {
  readonly ts = inject(TranslationService);
  private adminApi = inject(AdminApiService);

  private auth = inject(AuthService);
  private unlockKey = `${UNLOCK_KEY}:${this.auth.currentUser()?.email ?? ''}`;
  readonly unlocked = signal(
    this.auth.currentUser()?.supervisionConsolePasswordRequired === false ||
      readUnlocked(this.unlockKey),
  );
  readonly error = signal(false);
  readonly checking = signal(false);
  readonly showPassword = signal(false);
  password = '';

  submit(): void {
    if (this.checking() || !this.password) return;
    this.checking.set(true);
    this.error.set(false);

    this.adminApi
      .verifyConsolePassword(this.password)
      .pipe(finalize(() => this.checking.set(false)))
      .subscribe({
        next: () => {
          try {
            sessionStorage.setItem(this.unlockKey, '1');
          } catch {
            /* sessionStorage indisponible : on déverrouille quand même la session courante. */
          }
          this.unlocked.set(true);
          this.error.set(false);
          this.password = '';
        },
        error: () => {
          this.error.set(true);
          this.password = '';
        },
      });
  }
}
