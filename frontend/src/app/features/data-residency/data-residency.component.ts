import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { ModuleBannerComponent } from '../../shared/module-banner/module-banner.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { finalize } from 'rxjs';
import {
  DataResidencyApiService,
  TableauResidence,
  ZoneDonnees,
} from '../../core/services/data-residency-api.service';
import { TranslationService } from '../../core/services/translation.service';

/**
 * Résidence & souveraineté des données (US-SEC-06).
 * Vue DISI / DPO : preuve d'hébergement CEDEAO sans transfert hors-zone,
 * avec attestation imprimable à transmettre à l'ARTCI / au MENA.
 */
@Component({
  selector: 'app-data-residency',
  standalone: true,
  imports: [ListSort, SortHeader, ModuleBarComponent, ModuleBannerComponent, CommonModule],
  templateUrl: './data-residency.component.html',
  styleUrls: ['./data-residency.component.scss'],
})
export class DataResidencyComponent implements OnInit {
  readonly ts = inject(TranslationService);

  private api = inject(DataResidencyApiService);

  tableau = signal<TableauResidence | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);

  zoneLabel(z: ZoneDonnees): string {
    return this.ts.t(`dataResidency.zones.${z}`);
  }

  categorieLabel(c: string): string {
    const key = `dataResidency.categories.${c}`;
    const label = this.ts.t(key);
    return label === key ? c : label;
  }

  ngOnInit(): void {
    this.loading.set(true);
    this.api
      .getTableauBord()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (t) => this.tableau.set(t),
        error: () => this.error.set(this.ts.t('dataResidency.erreur')),
      });
  }

  imprimer(): void {
    window.print();
  }
}
