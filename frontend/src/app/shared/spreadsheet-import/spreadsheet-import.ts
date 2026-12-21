import { Location } from '@angular/common';
import { computed, Directive, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { TokenStorageService } from '../../core/auth/token-storage.service';
import { messageErreurApi } from '../../core/http/message-erreur';
import { SpreadsheetImportApi, SpreadsheetResult } from '../../core/services/spreadsheet-import-api';
import { TranslationService } from '../../core/services/translation.service';
import { paginate } from '../utils/smart-filter';

@Directive()
export abstract class SpreadsheetImport<
  Row extends { valide: boolean },
  Result extends SpreadsheetResult<Row>,
> {
  protected abstract readonly api: Pick<SpreadsheetImportApi<Result>, 'analyser' | 'telechargerTemplate'>;
  protected abstract readonly prefix: 'importEleves' | 'importEnseignants';
  protected readonly router = inject(Router);
  private readonly tokens = inject(TokenStorageService);
  private readonly location = inject(Location);
  readonly ts = inject(TranslationService);

  readonly etape = signal<'choix' | 'apercu' | 'termine'>('choix');
  private readonly selection = signal<File | null>(null);
  readonly fichier = this.selection.asReadonly();
  readonly resultat = signal<Result | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly dragSurvol = signal(false);
  readonly filtreErreurs = signal(false);
  readonly page = signal(1);
  readonly pageSize = 25;
  readonly lignesAffichees = computed<Row[]>(() => {
    const rows = this.resultat()?.lignes ?? [];
    return this.filtreErreurs() ? rows.filter((row) => !row.valide) : rows;
  });
  readonly lignesPage = computed(() => paginate(this.lignesAffichees(), this.page(), this.pageSize));

  goBack(): void {
    this.location.back();
  }

  filtrer(erreurs: boolean): void {
    this.page.set(1);
    this.filtreErreurs.set(erreurs);
  }

  private choisir(file?: File): void {
    if (!file || this.loading() || this.etape() !== 'choix') return;
    this.error.set(null);
    this.selection.set(file);
  }

  onFichierChoisi(event: Event): void {
    this.choisir((event.target as HTMLInputElement).files?.[0]);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragSurvol.set(false);
    this.choisir(event.dataTransfer?.files?.[0]);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragSurvol.set(!this.loading());
  }

  async telechargerModele(): Promise<void> {
    const token = this.tokens.getAccessToken();
    if (!token) {
      this.error.set(this.ts.t(this.prefix + '.erreurSession'));
      return;
    }
    try {
      await this.api.telechargerTemplate(token);
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }

  analyser(): void {
    if (this.etape() === 'choix') this.submit(false);
  }

  confirmer(): void {
    if (this.etape() === 'apercu' && (this.resultat()?.valides ?? 0) > 0) this.submit(true);
  }

  private submit(commit: boolean): void {
    if (this.loading()) return;
    const file = this.fichier();
    if (!file) {
      this.error.set(this.ts.t(this.prefix + '.erreurAucunFichier'));
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.api.analyser(file, commit)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (result) => {
          this.resultat.set(result);
          this.filtrer(!commit && result.enErreur > 0);
          this.etape.set(commit ? 'termine' : 'apercu');
        },
        error: (err) => {
          const key = commit ? '.erreurImport' : '.erreurAnalyse';
          this.error.set(messageErreurApi(err, this.ts.t(this.prefix + key)));
        },
      });
  }

  recommencer(): void {
    if (this.loading()) return;
    this.selection.set(null);
    this.resultat.set(null);
    this.error.set(null);
    this.dragSurvol.set(false);
    this.filtrer(false);
    this.etape.set('choix');
  }
}
