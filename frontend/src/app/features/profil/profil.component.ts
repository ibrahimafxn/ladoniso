import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { environment } from '../../../environments/environment';
import { TranslationService } from '../../core/services/translation.service';

@Component({
  selector: 'app-profil',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './profil.component.html',
  styleUrl: './profil.component.scss',
})
export class ProfilComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private http = inject(HttpClient);
  private toast = inject(ToastService);
  private auth = inject(AuthService);
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }

  readonly user = this.auth.currentUser;

  telephone = signal('');
  smsOptIn = signal(true);
  saving = signal(false);

  ngOnInit() {
    const u = this.user();
    this.telephone.set(u?.telephone ?? '');
    this.smsOptIn.set(u?.smsOptIn !== false);
  }

  save() {
    if (this.saving()) return;
    this.saving.set(true);
    this.http
      .patch(`${environment.apiUrl}/auth/me`, {
        telephone: this.telephone() || null,
        smsOptIn: this.smsOptIn(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.show(this.ts.t('profil.toastMaj'), 'success');
        },
        error: () => {
          this.saving.set(false);
          this.toast.show(this.ts.t('profil.toastErreur'), 'error');
        },
      });
  }

  initiales(): string {
    const u = this.user();
    if (!u) return '?';
    const p = u.prenom?.[0] ?? '';
    const n = u.nom?.[0] ?? u.email?.[0] ?? '';
    return (p + n).toUpperCase() || u.email[0].toUpperCase();
  }

  roleLabel(roles: string[]): string {
    return roles
      .map((r) => {
        const key = `profil.roles.${r}`;
        const label = this.ts.t(key);
        return label === key ? r : label;
      })
      .join(', ');
  }
}
