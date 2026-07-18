import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import {
  ElevesImportApiService,
  ResultatImport,
} from '../../core/services/eleves-import-api.service';
import { TokenStorageService } from '../../core/auth/token-storage.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

type Etape = 'choix' | 'apercu' | 'termine';

/**
 * Import en masse des élèves depuis un fichier Excel.
 * Parcours : téléchargement du modèle → upload → aperçu validé
 * (dry-run) → confirmation → insertion.
 */
@Component({
  selector: 'app-import-eleves',
  standalone: true,
  imports: [CommonModule, ActionButtonDirective],
  templateUrl: './import-eleves.component.html',
  styleUrls: ['./import-eleves.component.scss'],
})
export class ImportElevesComponent {
  private api = inject(ElevesImportApiService);
  private tokens = inject(TokenStorageService);
  private router = inject(Router);
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }

  etape = signal<Etape>('choix');
  fichier = signal<File | null>(null);
  resultat = signal<ResultatImport | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  dragSurvol = signal(false);

  /** N'affiche d'abord que les lignes en erreur si elles existent. */
  filtreErreurs = signal(false);

  lignesAffichees = computed(() => {
    const r = this.resultat();
    if (!r) return [];
    return this.filtreErreurs() ? r.lignes.filter((l) => !l.valide) : r.lignes;
  });

  // ── Sélection du fichier ───────────────────────────────────────────────────
  onFichierChoisi(event: Event): void {
    const input = event.target as HTMLInputElement;
    const f = input.files?.[0];
    if (f) this.fichier.set(f);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragSurvol.set(false);
    const f = event.dataTransfer?.files?.[0];
    if (f) this.fichier.set(f);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragSurvol.set(true);
  }

  // ── Téléchargement du modèle ───────────────────────────────────────────────
  async telechargerModele(): Promise<void> {
    const token = this.tokens.getAccessToken();
    if (!token) {
      this.error.set(this.ts.t('importEleves.erreurSession'));
      return;
    }
    try {
      await this.api.telechargerTemplate(token);
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }

  // ── Étape 1 : aperçu (dry-run) ─────────────────────────────────────────────
  analyser(): void {
    const f = this.fichier();
    if (!f) {
      this.error.set(this.ts.t('importEleves.erreurAucunFichier'));
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.api
      .analyser(f, false)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.resultat.set(r);
          this.filtreErreurs.set(r.enErreur > 0);
          this.etape.set('apercu');
        },
        error: (err) =>
          this.error.set(err?.error?.message ?? this.ts.t('importEleves.erreurAnalyse')),
      });
  }

  // ── Étape 2 : confirmation (insertion) ─────────────────────────────────────
  confirmer(): void {
    const f = this.fichier();
    if (!f) return;
    this.loading.set(true);
    this.error.set(null);
    this.api
      .analyser(f, true)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.resultat.set(r);
          this.etape.set('termine');
        },
        error: (err) =>
          this.error.set(err?.error?.message ?? this.ts.t('importEleves.erreurImport')),
      });
  }

  recommencer(): void {
    this.fichier.set(null);
    this.resultat.set(null);
    this.error.set(null);
    this.etape.set('choix');
  }

  versListeEleves(): void {
    void this.router.navigate(['/eleves']);
  }
}
