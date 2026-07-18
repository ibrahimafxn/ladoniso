import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { finalize } from 'rxjs';
import {
  InclusionNationale,
  PilotageNationalApiService,
} from '../../../core/services/pilotage-national-api.service';
import { TranslationService } from '../../../core/services/translation.service';
import { ActionButtonDirective } from '../../../shared/action-button/action-button.directive';

const TYPE_HANDICAP_LABEL: Record<string, string | undefined> = {
  moteur: 'Moteur',
  visuel: 'Visuel',
  auditif: 'Auditif',
  intellectuel: 'Intellectuel',
  langage: 'Langage',
  multiple: 'Multiple',
  autre: 'Autre',
  'non précisé': 'Non précisé',
};

/**
 * Tableau de bord national de l'inclusion — engagements CI / UNESCO.
 * Lecture seule, comptages agrégés et anonymes.
 */
@Component({
  selector: 'app-inclusion-national',
  standalone: true,
  imports: [CommonModule, ActionButtonDirective],
  templateUrl: './inclusion-national.component.html',
  styleUrls: ['./inclusion-national.component.scss'],
})
export class InclusionNationalComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private api = inject(PilotageNationalApiService);

  typeHandicapLabel(h: string): string {
    const key = `inclusionNational.handicaps.${h}`;
    const label = this.ts.t(key);
    return label === key ? (TYPE_HANDICAP_LABEL[h] ?? h) : label;
  }

  data = signal<InclusionNationale | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);

  maxRegion = computed(() => {
    const d = this.data();
    if (!d || d.parRegion.length === 0) return 1;
    return Math.max(1, ...d.parRegion.map((r) => r.count));
  });

  maxTypeHandicap = computed(() => {
    const d = this.data();
    if (!d || d.handicap.parType.length === 0) return 1;
    return Math.max(1, ...d.handicap.parType.map((t) => t.count));
  });

  ngOnInit(): void {
    this.charger();
  }

  charger(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .getInclusion()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (d) => this.data.set(d),
        error: (err) => {
          this.error.set(
            err?.error?.message ?? "Impossible de charger les indicateurs d'inclusion.",
          );
          this.data.set(null);
        },
      });
  }

  formatCompact(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.', ',')} M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace('.', ',')} k`;
    return n.toString();
  }
}
