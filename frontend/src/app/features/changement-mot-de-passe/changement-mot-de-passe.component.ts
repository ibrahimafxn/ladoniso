import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, Signal, computed, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { sanitizeReturnUrl } from '../../core/auth/return-url';

/** Même politique que STRONG_PASSWORD_REGEX côté backend (strong-password.validator.ts). */
const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,}$/;

/**
 * Réinitialisation obligatoire à la 1ère connexion (mot de passe imposé par
 * l'école/l'admin — `mustChangePassword`) OU changement volontaire depuis le
 * profil. Même principe de porte que `PolicyAcceptanceComponent` pour les
 * politiques de confidentialité/sécurité : tant que le flag n'est pas
 * retombé à false, `passwordChangeGuard` ramène systématiquement ici.
 */
@Component({
  selector: 'app-changement-mot-de-passe',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './changement-mot-de-passe.component.html',
  styleUrls: ['./changement-mot-de-passe.component.scss'],
})
export class ChangementMotDePasseComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  readonly ts = inject(TranslationService);

  readonly forced: boolean = this.auth.currentUser()?.mustChangePassword === true;

  readonly currentPassword = signal('');
  readonly newPassword = signal('');
  readonly confirmPassword = signal('');
  readonly showCurrentPassword = signal(false);
  readonly showNewPassword = signal(false);
  readonly showConfirmPassword = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly done = signal(false);

  readonly newPasswordValid: Signal<boolean> = computed(() =>
    STRONG_PASSWORD_REGEX.test(this.newPassword()),
  );
  readonly sameAsCurrent: Signal<boolean> = computed(
    () => this.currentPassword().length > 0 && this.newPassword() === this.currentPassword(),
  );
  readonly passwordsMatch: Signal<boolean> = computed(
    () => this.newPassword().length > 0 && this.newPassword() === this.confirmPassword(),
  );
  readonly canSubmit: Signal<boolean> = computed(
    () =>
      this.currentPassword().length > 0 &&
      this.newPasswordValid() &&
      !this.sameAsCurrent() &&
      this.passwordsMatch() &&
      !this.loading(),
  );

  goBack(): void {
    this.location.back();
  }

  submit(): void {
    if (!this.canSubmit()) return;

    this.loading.set(true);
    this.error.set(null);
    this.auth
      .changePassword(this.currentPassword(), this.newPassword())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => {
          this.done.set(true);
          setTimeout(() => {
            void this.router.navigateByUrl(this.returnUrl(), { replaceUrl: true });
          }, 600);
        },
        error: (err: unknown) => this.error.set(this.errorMessage(err)),
      });
  }

  private returnUrl(): string {
    return sanitizeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')) ?? '/';
  }

  private errorMessage(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 401) return this.ts.t('changementMotDePasse.erreurMotDePasseActuel');
      const message = this.backendMessage(err);
      if (message) return message;
    }
    return this.ts.t('changementMotDePasse.erreurGenerique');
  }

  private backendMessage(err: HttpErrorResponse): string {
    const payload = err.error as { message?: unknown } | string | null;
    if (typeof payload === 'string') return payload.trim();
    if (payload && typeof payload.message === 'string') return payload.message.trim();
    return '';
  }
}
