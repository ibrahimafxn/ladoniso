import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { needsMfaChallenge } from '../../../core/auth/mfa-policy';

@Component({
  selector: 'app-super-admin-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './super-admin-login.component.html',
  styleUrl: './super-admin-login.component.scss',
})
export class SuperAdminLoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly email = signal('');
  readonly password = signal('');
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly showPassword = signal(false);

  onSubmit(): void {
    if (!this.email() || !this.password() || this.loading()) return;

    this.loading.set(true);
    this.error.set(null);

    this.auth.login(this.email(), this.password(), { portal: 'ministere' }).subscribe({
      next: () => {
        const user = this.auth.currentUser();
        if (!user?.roles.includes('SUPER_ADMIN')) {
          this.error.set('Ce portail est réservé au super-administrateur DONISO.');
          this.loading.set(false);
          this.auth.logout();
          return;
        }
        const needsMfa = needsMfaChallenge(user);
        if (user.mustChangePassword === true) {
          const next = needsMfa
            ? `/securite/mfa?returnUrl=${encodeURIComponent('/supervision')}`
            : '/supervision';
          void this.router.navigate(['/securite/mot-de-passe'], {
            queryParams: { returnUrl: next },
            replaceUrl: true,
          });
          return;
        }
        if (needsMfa) {
          void this.router.navigate(['/securite/mfa'], {
            queryParams: { returnUrl: '/supervision' },
            replaceUrl: true,
          });
          return;
        }
        void this.router.navigate(['/supervision'], { replaceUrl: true });
      },
      error: (err: unknown) => {
        this.error.set(this.errorMessage(err));
        this.loading.set(false);
      },
    });
  }

  private errorMessage(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 0) return 'Impossible de joindre le backend.';
      if (err.status === 401) return 'Identifiants super-admin invalides.';
      if (err.status === 403) return 'Ce compte ne peut pas utiliser le portail super-admin.';
      const message = this.backendMessage(err);
      if (message) return message;
    }
    return 'Connexion impossible. Veuillez réessayer.';
  }

  private backendMessage(err: HttpErrorResponse): string {
    const payload = err.error as { message?: unknown } | string | null;
    if (typeof payload === 'string') return payload.trim();
    if (payload && typeof payload.message === 'string') return payload.message.trim();
    return '';
  }
}
