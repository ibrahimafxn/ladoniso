import { createRequestScope } from '../../shared/utils/request-scope';
import {
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
  signal,
  SimpleChanges,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AppendToBodyDirective } from '../../shared/append-to-body/append-to-body.directive';
import { Eleve } from '../../core/services/eleves-api.service';
import { FamilleApiService, ResponsableLegal } from '../../core/services/famille-api.service';
import { PreferencesService } from '../../core/services/preferences.service';
import { TranslationService } from '../../core/services/translation.service';

interface ServiceLink {
  route: string;
  icon: string;
  labelKey: string;
}

const PLUS_SERVICES: ServiceLink[] = [
  { route: '/parent/carnet', icon: '🗂️', labelKey: 'aurore.serviceCarnetNumerique' },
  { route: '/bulletins', icon: '📄', labelKey: 'aurore.serviceBulletins' },
  { route: '/parent/aide-maison', icon: '🎯', labelKey: 'aurore.serviceAideMaison' },
  { route: '/parent/extra-scolaire', icon: '🏅', labelKey: 'aurore.serviceExtraScolaire' },
  { route: '/parent/sante', icon: '🏥', labelKey: 'aurore.serviceSante' },
  { route: '/parent/cantine', icon: '🍽️', labelKey: 'aurore.serviceCantine' },
  { route: '/mes-paiements', icon: '💳', labelKey: 'aurore.servicePaiements' },
  { route: '/mes-droits', icon: '🛡️', labelKey: 'aurore.serviceDroits' },
  { route: '/notifications/preferences', icon: '🔔', labelKey: 'aurore.serviceNotifPrefs' },
];

@Component({
  selector: 'app-aurore-profile-sheet',
  standalone: true,
  imports: [CommonModule, RouterLink, AppendToBodyDirective],
  templateUrl: './aurore-profile-sheet.component.html',
  styleUrl: './aurore-profile-sheet.component.scss',
})
export class AuroreProfileSheetComponent implements OnChanges {
  @Input() open = false;
  @Input() eleve?: Eleve;
  @Input() ecoleNom = '';
  @Output() closed = new EventEmitter<void>();

  private famille = inject(FamilleApiService);
  private readonly reads = createRequestScope();
  readonly failed = signal(false);
  readonly preferences = inject(PreferencesService);
  readonly ts = inject(TranslationService);

  readonly responsables = signal<ResponsableLegal[]>([]);
  readonly loading = signal(false);
  readonly plusServices = PLUS_SERVICES;
  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['open'] && !changes['eleve']) return;
    this.reads.cancel();
    this.responsables.set([]);
    this.failed.set(false);
    this.loading.set(false);
    if (!this.open || !this.eleve) return;
    this.loading.set(true);
    this.famille
      .getResponsables(this.eleve._id)
      .pipe(this.reads.untilCancelled())
      .subscribe({
        next: (responsables) => {
          this.responsables.set(responsables);
          this.loading.set(false);
        },
        error: () => {
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }

  close(): void {
    this.closed.emit();
  }

  openPreferences(): void {
    this.close();
    this.preferences.openPanel();
  }

  initials(): string {
    if (!this.eleve) return '';
    return `${this.eleve.prenom[0] ?? ''}${this.eleve.nom[0] ?? ''}`.toUpperCase();
  }

  respInitials(r: ResponsableLegal): string {
    return `${r.prenom[0] ?? ''}${r.nom[0] ?? ''}`.toUpperCase();
  }
}
