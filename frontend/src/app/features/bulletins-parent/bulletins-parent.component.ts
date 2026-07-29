import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { AcquisApiService, Acquis } from '../../core/services/acquis-api.service';
import { AppreciationsApiService } from '../../core/services/appreciations-api.service';
import { currentSchoolYear, schoolYearOptions } from '../../shared/utils/school-year';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

interface EnfantBulletin {
  enfant: Eleve;
  acquis: Acquis[];
  appreciation: string | null;
  loading: boolean;
}

@Component({
  selector: 'app-bulletins-parent',
  standalone: true,
  imports: [CommonModule, RouterLink, ActionButtonDirective],
  templateUrl: './bulletins-parent.component.html',
  styleUrl: './bulletins-parent.component.scss',
})
export class BulletinsParentComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private elevesApi = inject(ElevesApiService);
  private acquisApi = inject(AcquisApiService);
  private appreciationsApi = inject(AppreciationsApiService);
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  rows = signal<EnfantBulletin[]>([]);
  loading = signal(true);
  periode = signal(currentSchoolYear());
  exportingId = signal<string | null>(null);

  readonly PERIODES = schoolYearOptions();

  ngOnInit(): void {
    this.elevesApi.getEleves(this.ecoleId).subscribe({
      next: (enfants) => {
        if (!enfants.length) {
          this.loading.set(false);
          return;
        }
        const rows: EnfantBulletin[] = enfants.map((e) => ({
          enfant: e,
          acquis: [],
          appreciation: null,
          loading: true,
        }));
        this.rows.set(rows);
        this.loading.set(false);
        this.loadAcquis();
      },
      error: () => this.loading.set(false),
    });
  }

  loadAcquis(): void {
    const p = this.periode();
    this.rows.update((rows) =>
      rows.map((r) => ({ ...r, acquis: [], appreciation: null, loading: true })),
    );
    this.rows().forEach((row, i) => {
      this.acquisApi.getByEleve(row.enfant._id, p).subscribe({
        next: (acquis) => {
          this.rows.update((rs) =>
            rs.map((r, j) => (j === i ? { ...r, acquis, loading: false } : r)),
          );
          if (acquis.length === 0) this.loadAppreciation(row.enfant._id, p, i);
        },
        error: () => {
          this.rows.update((rs) => rs.map((r, j) => (j === i ? { ...r, loading: false } : r)));
          this.loadAppreciation(row.enfant._id, p, i);
        },
      });
    });
  }

  private loadAppreciation(eleveId: string, periode: string, index: number): void {
    this.appreciationsApi.getByEleve(eleveId, periode).subscribe({
      next: (appreciations) => {
        const texte = appreciations[0]?.texte ?? null;
        this.rows.update((rs) =>
          rs.map((r, j) => (j === index ? { ...r, appreciation: texte } : r)),
        );
      },
      error: () => {},
    });
  }

  changePeriode(p: string): void {
    this.periode.set(p);
    this.loadAcquis();
  }

  pct(row: EnfantBulletin): number {
    const total = row.acquis.length;
    if (!total) return 0;
    const acquis = row.acquis.filter((a) => a.niveau === 'acquis').length;
    return Math.round((acquis / total) * 100);
  }

  totalAcquis(row: EnfantBulletin): number {
    return row.acquis.filter((a) => a.niveau === 'acquis').length;
  }

  initiales(e: Eleve): string {
    return (e.prenom[0] ?? '') + (e.nom[0] ?? '');
  }

  exportPdf(enfant: Eleve): void {
    this.exportingId.set(enfant._id);
    this.elevesApi
      .exportAcquisPdf(enfant._id, this.periode())
      .pipe(finalize(() => this.exportingId.set(null)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob as Blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `bulletin-${enfant.prenom.toLowerCase()}-${this.periode()}.pdf`;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: () => {},
      });
  }
}
