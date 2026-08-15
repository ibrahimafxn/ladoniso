import { Component, Input, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslationService } from '../../core/services/translation.service';
import { Eleve } from '../../core/services/eleves-api.service';
import {
  CantineHistoryItem,
  ParentAlert,
  ParentSummary,
} from '../../core/services/parent-api.service';
import { AppendToBodyDirective } from '../../shared/append-to-body/append-to-body.directive';

@Component({
  selector: 'app-aurore-dashboard-view',
  standalone: true,
  imports: [CommonModule, RouterLink, AppendToBodyDirective],
  templateUrl: './aurore-dashboard-view.component.html',
  styleUrl: './aurore-dashboard-view.component.scss',
})
export class AuroreDashboardViewComponent {
  @Input() summary: ParentSummary | null = null;
  @Input() enfant?: Eleve;
  @Input() loading = false;

  readonly ts = inject(TranslationService);
  readonly lightboxPhotoUrl = signal<string | null>(null);

  /**
   * Méthode (pas `computed()`) : `summary` est un `@Input` classique, pas un
   * signal — un `computed()` ne se réévaluerait qu'une seule fois et
   * resterait figé après un changement d'enfant.
   */
  todayCantine(): CantineHistoryItem | null {
    const today = new Date().toISOString().slice(0, 10);
    return this.summary?.cantineHistory.find((c) => c.date.slice(0, 10) === today) ?? null;
  }

  presenceLabel(): string {
    const status = this.summary?.todayPresence?.status ?? 'unknown';
    const map: Record<string, string> = {
      present: this.ts.t('parentDashboard.presentAujourdhui'),
      absent: this.ts.t('parentDashboard.absentAujourdhui'),
      justifie: this.ts.t('parentDashboard.absenceJustifiee'),
      cantine: this.ts.t('parentDashboard.presenceCantine'),
      unknown: this.ts.t('parentDashboard.pasEncorePointe'),
    };
    return map[status] ?? status;
  }

  repasLabel(item: CantineHistoryItem | null): string {
    if (!item?.repas) return this.ts.t('parentDashboard.repasNonRenseigne');
    const map: Record<string, string> = {
      rien: this.ts.t('parentDashboard.repasRien'),
      peu: this.ts.t('parentDashboard.repasPeu'),
      bien: this.ts.t('parentDashboard.repasBien'),
      tout: this.ts.t('parentDashboard.repasTout'),
    };
    return map[item.repas] ?? item.repas;
  }

  presencePillClass(): string {
    const status = this.summary?.todayPresence?.status ?? 'unknown';
    const map: Record<string, string> = {
      present: 'good',
      cantine: 'good',
      justifie: 'warning',
      absent: 'critical',
      unknown: 'neutral',
    };
    return map[status] ?? 'neutral';
  }

  presencePillIcon(): string {
    const status = this.summary?.todayPresence?.status ?? 'unknown';
    const map: Record<string, string> = {
      present: '✓',
      cantine: '✓',
      justifie: 'ℹ️',
      absent: '✕',
      unknown: '•',
    };
    return map[status] ?? '•';
  }

  alertSeverityClass(alert: ParentAlert): string {
    return alert.priority === 'urgent'
      ? 'critical'
      : alert.priority === 'important'
        ? 'warning'
        : 'good';
  }

  formatDateDay(d: string): string {
    return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric' });
  }

  formatDateMonth(d: string): string {
    return new Date(d).toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
  }

  formatTime(d: string): string {
    return new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }

  initials(e?: Eleve): string {
    if (!e) return '';
    return `${e.prenom[0] ?? ''}${e.nom[0] ?? ''}`.toUpperCase();
  }

  openPhoto(url: string): void {
    this.lightboxPhotoUrl.set(url);
  }

  closePhoto(): void {
    this.lightboxPhotoUrl.set(null);
  }
}
