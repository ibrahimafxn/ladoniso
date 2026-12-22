import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { CommonModule, Location } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import {
  InstitutionnelApiService,
  InstitutionnelHome,
} from '../../core/services/institutionnel-api.service';
import { TranslationService } from '../../core/services/translation.service';

@Component({
  selector: 'app-institutionnel',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, RouterLink],
  templateUrl: './institutionnel.component.html',
  styleUrls: ['./institutionnel.component.scss'],
})
export class InstitutionnelComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }
  readonly auth = inject(AuthService);
  private api = inject(InstitutionnelApiService);

  home = signal<InstitutionnelHome | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);

  ngOnInit(): void {
    this.api.getHome().subscribe({
      next: (home) => {
        this.home.set(home);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger le portail institutionnel.');
        this.loading.set(false);
      },
    });
  }

  roleLabel(): string {
    return (
      this.home()?.profile?.code ??
      this.auth.currentUser()?.roles[0] ??
      this.ts.t('institutionnel.institution')
    );
  }

  canOpenNational(data: InstitutionnelHome): boolean {
    return data.permissions.includes('stats.aggregate.read') || this.auth.hasRole('SUPER_ADMIN');
  }

  canOpenTerritorial(data: InstitutionnelHome): boolean {
    return (
      data.profile?.code === 'DREN' ||
      this.auth.hasRole('SUPER_ADMIN') ||
      this.auth.hasRole('SUPERVISEUR_DRENA') ||
      this.auth.hasRole('SUPERVISEUR_IEPP')
    );
  }

  canOpenSige(data: InstitutionnelHome): boolean {
    return data.permissions.includes('sige.admin') || this.auth.hasRole('SUPER_ADMIN');
  }

  canOpenAction(data: InstitutionnelHome, permission?: string): boolean {
    return !permission || data.permissions.includes(permission) || this.auth.hasRole('SUPER_ADMIN');
  }
}
