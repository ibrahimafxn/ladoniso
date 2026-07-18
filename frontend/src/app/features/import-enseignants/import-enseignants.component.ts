import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import {
  EnseignantsImportApiService,
  ResultatImportEnseignants,
} from '../../core/services/enseignants-import-api.service';
import { TokenStorageService } from '../../core/auth/token-storage.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

type Etape = 'choix' | 'apercu' | 'termine';

/**
 * Import en masse des enseignants. Chaque ligne crée un compte de
 * connexion (rôle ENSEIGNANT). Les mots de passe — saisis ou générés —
 * sont affichés après import pour distribution sécurisée.
 */
@Component({
  selector: 'app-import-enseignants',
  standalone: true,
  imports: [CommonModule, ActionButtonDirective],
  templateUrl: './import-enseignants.component.html',
  styleUrls: ['./import-enseignants.component.scss'],
})
export class ImportEnseignantsComponent {
  private api = inject(EnseignantsImportApiService);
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
  resultat = signal<ResultatImportEnseignants | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  dragSurvol = signal(false);
  filtreErreurs = signal(false);

  lignesAffichees = computed(() => {
    const r = this.resultat();
    if (!r) return [];
    return this.filtreErreurs() ? r.lignes.filter((l) => !l.valide) : r.lignes;
  });

  /** Lignes effectivement importées (avec mot de passe) — étape finale. */
  comptesCrees = computed(() => this.resultat()?.lignes.filter((l) => l.motDePasse) ?? []);

  onFichierChoisi(event: Event): void {
    const f = (event.target as HTMLInputElement).files?.[0];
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

  async telechargerModele(): Promise<void> {
    const token = this.tokens.getAccessToken();
    if (!token) {
      this.error.set(this.ts.t('importEnseignants.erreurSession'));
      return;
    }
    try {
      await this.api.telechargerTemplate(token);
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }

  analyser(): void {
    const f = this.fichier();
    if (!f) {
      this.error.set(this.ts.t('importEnseignants.erreurAucunFichier'));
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
          this.error.set(err?.error?.message ?? this.ts.t('importEnseignants.erreurAnalyse')),
      });
  }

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
          this.error.set(err?.error?.message ?? this.ts.t('importEnseignants.erreurImport')),
      });
  }

  /** Copie la liste des accès dans le presse-papiers (pour distribution). */
  copierAcces(): void {
    const lignes = this.comptesCrees()
      .map((l) => `${l.prenom} ${l.nom}\t${l.email}\t${l.motDePasse}`)
      .join('\n');
    void navigator.clipboard.writeText(`Prénom Nom\tEmail\tMot de passe\n${lignes}`);
  }

  recommencer(): void {
    this.fichier.set(null);
    this.resultat.set(null);
    this.error.set(null);
    this.etape.set('choix');
  }

  versUtilisateurs(): void {
    void this.router.navigate(['/utilisateurs']);
  }
}
