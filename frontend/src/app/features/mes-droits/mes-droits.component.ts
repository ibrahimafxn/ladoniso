import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { RgpdApiService, RectificationReponse } from '../../core/services/rgpd-api.service';

/**
 * Portail des droits des personnes (US-SEC-04) — espace self-service parent.
 * Permet d'exercer ses droits (loi n°2013-450 / RGPD) sur les données de
 * son enfant : accès/portabilité (JSON, PDF), rectification, opposition.
 */
@Component({
  selector: 'app-mes-droits',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './mes-droits.component.html',
  styleUrls: ['./mes-droits.component.scss'],
})
export class MesDroitsComponent implements OnInit {
  private auth = inject(AuthService);
  private elevesApi = inject(ElevesApiService);
  private rgpd = inject(RgpdApiService);

  private readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  enfants = signal<Eleve[]>([]);
  enfantId = signal<string>('');
  loading = signal(false);
  busy = signal<string | null>(null);
  message = signal<string | null>(null);
  error = signal<string | null>(null);

  /** Formulaire de rectification. */
  champ = signal('');
  valeurSouhaitee = signal('');
  motifRectif = signal('');
  rectifReponse = signal<RectificationReponse | null>(null);

  /** Formulaire d'opposition. */
  moduleOpposition = signal('presences');
  motifOpposition = signal('');

  readonly modules = ['presences', 'sante', 'famille', 'galerie', 'messages'];

  ngOnInit(): void {
    if (!this.ecoleId) return;
    this.loading.set(true);
    this.elevesApi
      .getEleves(this.ecoleId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (enfants) => {
          this.enfants.set(enfants);
          if (enfants.length > 0) this.enfantId.set(enfants[0]._id);
        },
        error: () => this.error.set('Impossible de charger vos enfants.'),
      });
  }

  private reset(): void {
    this.message.set(null);
    this.error.set(null);
  }

  exporterJson(): void {
    const id = this.enfantId();
    if (!id) return;
    this.reset();
    this.busy.set('json');
    this.rgpd
      .exportPortabilite(id)
      .pipe(finalize(() => this.busy.set(null)))
      .subscribe({
        next: (data) => {
          this.telecharger(
            new Blob([JSON.stringify(data, null, 2)], {
              type: 'application/json;charset=utf-8',
            }),
            `mes-donnees-${id}.json`,
          );
          this.message.set('Export JSON généré.');
        },
        error: () => this.error.set('Export JSON impossible.'),
      });
  }

  exporterPdf(): void {
    const id = this.enfantId();
    if (!id) return;
    this.reset();
    this.busy.set('pdf');
    this.rgpd
      .exportPortabilitePdf(id)
      .pipe(finalize(() => this.busy.set(null)))
      .subscribe({
        next: (blob) => {
          this.telecharger(blob, `mes-donnees-${id}.pdf`);
          this.message.set('Export PDF généré.');
        },
        error: () => this.error.set('Export PDF impossible.'),
      });
  }

  soumettreRectification(): void {
    const id = this.enfantId();
    if (!id || !this.champ() || !this.valeurSouhaitee() || !this.motifRectif()) {
      this.error.set('Renseignez le champ, la valeur souhaitée et le motif.');
      return;
    }
    this.reset();
    this.busy.set('rectif');
    this.rgpd
      .rectification({
        eleveId: id,
        champ: this.champ(),
        valeurSouhaitee: this.valeurSouhaitee(),
        motif: this.motifRectif(),
      })
      .pipe(finalize(() => this.busy.set(null)))
      .subscribe({
        next: (r) => {
          this.rectifReponse.set(r);
          this.message.set(r.message);
          this.champ.set('');
          this.valeurSouhaitee.set('');
          this.motifRectif.set('');
        },
        error: () => this.error.set('Demande de rectification impossible.'),
      });
  }

  soumettreOpposition(): void {
    const id = this.enfantId();
    if (!id || !this.motifOpposition()) {
      this.error.set("Indiquez le motif de l'opposition.");
      return;
    }
    this.reset();
    this.busy.set('oppo');
    this.rgpd
      .opposition(id, this.moduleOpposition(), this.motifOpposition())
      .pipe(finalize(() => this.busy.set(null)))
      .subscribe({
        next: (r) => {
          this.message.set(r.message);
          this.motifOpposition.set('');
        },
        error: () => this.error.set('Opposition impossible.'),
      });
  }

  private telecharger(blob: Blob, nom: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nom;
    a.click();
    URL.revokeObjectURL(url);
  }

  formatEcheance(iso: string): string {
    return new Date(iso).toLocaleDateString('fr-FR', { dateStyle: 'long' });
  }
}
