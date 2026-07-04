import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { finalize } from 'rxjs';
import {
  DataResidencyApiService,
  TableauResidence,
  ZoneDonnees,
} from '../../core/services/data-residency-api.service';

/**
 * Résidence & souveraineté des données (US-SEC-06).
 * Vue DISI / DPO : preuve d'hébergement CEDEAO sans transfert hors-zone,
 * avec attestation imprimable à transmettre à l'ARTCI / au MENA.
 */
@Component({
  selector: 'app-data-residency',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './data-residency.component.html',
  styleUrls: ['./data-residency.component.scss'],
})
export class DataResidencyComponent implements OnInit {
  private api = inject(DataResidencyApiService);

  tableau = signal<TableauResidence | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);

  readonly zoneLabel: Record<ZoneDonnees, string> = {
    CI: "Côte d'Ivoire",
    CEDEAO: 'CEDEAO',
    HORS_ZONE: 'Hors zone',
    INCONNU: 'Non déclarée',
  };
  readonly categorieLabel: Record<string, string> = {
    stockage: 'Stockage',
    sous_traitant: 'Sous-traitant',
  };

  ngOnInit(): void {
    this.loading.set(true);
    this.api
      .getTableauBord()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (t) => this.tableau.set(t),
        error: () => this.error.set('Tableau de résidence indisponible.'),
      });
  }

  imprimer(): void {
    window.print();
  }
}
