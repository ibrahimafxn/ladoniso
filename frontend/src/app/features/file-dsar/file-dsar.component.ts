import { ModuleBannerComponent } from '../../shared/module-banner/module-banner.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import {
  DsarApiService,
  FileDsar,
  DemandeDsar,
  TypeDemandeDsar,
} from '../../core/services/dsar-api.service';
import { TranslationService } from '../../core/services/translation.service';

/**
 * File de traitement DPO des demandes de droits (DSAR) — US-SEC-04.
 * Vue direction / DPO : instruction des rectifications, oppositions, etc.,
 * avec suivi du délai légal (< 30 j), retard et urgence.
 */
@Component({
  selector: 'app-file-dsar',
  standalone: true,
  imports: [ModuleBarComponent, ModuleBannerComponent, CommonModule, FormsModule],
  templateUrl: './file-dsar.component.html',
  styleUrls: ['./file-dsar.component.scss'],
})
export class FileDsarComponent implements OnInit {
  readonly ts = inject(TranslationService);

  private api = inject(DsarApiService);

  file = signal<FileDsar | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  traitementId = signal<string | null>(null);
  reponses: Record<string, string> = {};

  typeLabel(t: TypeDemandeDsar): string {
    return this.ts.t(`fileDsar.types.${t}`);
  }

  ngOnInit(): void {
    this.charger();
  }

  charger(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .getFile()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (f) => this.file.set(f),
        error: () => this.error.set(this.ts.t('fileDsar.errFile')),
      });
  }

  traiter(d: DemandeDsar, statut: 'TRAITEE' | 'REFUSEE'): void {
    if (this.traitementId()) return;
    this.traitementId.set(d.id);
    this.api
      .traiter(d.id, statut, this.reponses[d.id] ?? '')
      .pipe(finalize(() => this.traitementId.set(null)))
      .subscribe({
        next: () => this.charger(),
        error: () => this.error.set(this.ts.t('fileDsar.errTraitement')),
      });
  }

  /** Classe CSS de l'échéance selon retard/urgence. */
  echeanceClasse(d: DemandeDsar): string {
    if (d.statut !== 'EN_ATTENTE') return 'neutre';
    if (d.enRetard) return 'retard';
    if (d.urgent) return 'urgent';
    return 'ok';
  }

  echeanceTexte(d: DemandeDsar): string {
    if (d.statut !== 'EN_ATTENTE') return '—';
    if (d.enRetard)
      return `${this.ts.t('fileDsar.enRetardDe')} ${Math.abs(d.joursRestants)} ${this.ts.t('fileDsar.jours')}`;
    return `${d.joursRestants} ${this.ts.t('fileDsar.joursRestants')}`;
  }
}
