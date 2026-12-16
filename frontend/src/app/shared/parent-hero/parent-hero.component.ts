import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../core/auth/auth.service';
import { PwaBrandingService } from '../../core/services/pwa-branding.service';
import { TranslationService } from '../../core/services/translation.service';

@Component({
  selector: 'app-parent-hero',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './parent-hero.component.html',
})
export class ParentHeroComponent {
  readonly auth = inject(AuthService);
  private readonly branding = inject(PwaBrandingService);
  readonly ts = inject(TranslationService);

  get prenom(): string {
    const u = this.auth.currentUser();
    return u?.prenom ?? u?.nom ?? this.ts.t('hero.famille');
  }

  get isParent(): boolean {
    return this.auth.hasRole('PARENT');
  }

  get schoolLabel(): string {
    const school = this.branding.currentBranding();
    return school && school._id === this.auth.currentUser()?.ecoleId ? school.nom : 'votre école';
  }
}
