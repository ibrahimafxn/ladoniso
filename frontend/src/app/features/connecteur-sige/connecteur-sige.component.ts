import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import {
  ApercuSige,
  ConnecteurSigeApiService,
  QualiteSige,
} from '../../core/services/connecteur-sige-api.service';
import { LogsApiService } from '../../core/services/logs-api.service';
import { TokenStorageService } from '../../core/auth/token-storage.service';
import { currentSchoolYear } from '../../shared/utils/school-year';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

/**
 * Connecteur SIGE — page concepteur permettant de prévisualiser puis
 * d'exporter les indicateurs nationaux au format attendu par le SIGE/DSPS.
 *
 * Argumentaire ministériel : "Les écoles connectées à DONISO remontent
 * automatiquement leurs données au SIGE, en temps réel, dans le format
 * officiel — fin du double encodage, fin des formulaires papier."
 */
@Component({
  selector: 'app-connecteur-sige',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './connecteur-sige.component.html',
  styleUrls: ['./connecteur-sige.component.scss'],
})
export class ConnecteurSigeComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }
  private api = inject(ConnecteurSigeApiService);
  private logsApi = inject(LogsApiService);
  private tokens = inject(TokenStorageService);

  anneeScol = signal(currentSchoolYear());
  apercu = signal<ApercuSige | null>(null);
  qualite = signal<QualiteSige | null>(null);
  qualiteLoading = signal(false);
  loading = signal(false);
  exporting = signal<'csv' | 'xml' | 'json' | null>(null);
  auditExporting = signal<'csv' | 'json' | null>(null);
  error = signal<string | null>(null);
  success = signal<string | null>(null);

  /** Échantillon des 10 premières lignes pour la prévisualisation. */
  echantillon = computed(() => this.apercu()?.etablissements.slice(0, 10) ?? []);

  /** Colonnes affichées (sous-ensemble des plus parlantes). */
  readonly colonnes = [
    'CODE_ETAB',
    'NOM_ETAB',
    'VILLE',
    'REGION_DRENA',
    'TYPE_GESTION',
    'CYCLES_COUVERTS',
    'NB_ELEVES_TOTAL',
    'TAUX_FILLES_PCT',
    'NB_ENSEIGNANTS',
    'RATIO_E_M',
    'MOYENNE_GENERALE',
    'TAUX_RECOUVREMENT_PCT',
  ] as const;

  /** 12 établissements à relancer en priorité (score global le plus faible). */
  topRelance = computed(() => (this.qualite()?.etablissements ?? []).slice(0, 12));

  ngOnInit(): void {
    this.charger();
  }

  charger(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .getApercu(this.anneeScol())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => this.apercu.set(data),
        error: (err) => {
          this.apercu.set(null);
          this.error.set(err?.error?.message ?? "Impossible de charger l'aperçu SIGE.");
        },
      });
    this.chargerQualite();
  }

  chargerQualite(): void {
    this.qualiteLoading.set(true);
    this.api
      .getQualite(this.anneeScol())
      .pipe(finalize(() => this.qualiteLoading.set(false)))
      .subscribe({
        next: (data) => this.qualite.set(data),
        error: () => this.qualite.set(null),
      });
  }

  /** Classe CSS de pastille selon un score /100 (scan visuel rapide). */
  scoreClasse(v: number): 'score-good' | 'score-warn' | 'score-bad' {
    return v >= 80 ? 'score-good' : v >= 60 ? 'score-warn' : 'score-bad';
  }

  async telecharger(format: 'csv' | 'xml' | 'json'): Promise<void> {
    const token = this.tokens.getAccessToken();
    if (!token) {
      this.error.set(this.ts.t('importEleves.erreurSession'));
      return;
    }
    this.exporting.set(format);
    this.error.set(null);
    this.success.set(null);
    try {
      await this.api.telecharger(this.anneeScol(), format, token);
      this.success.set(
        `Export ${format.toUpperCase()} généré et téléchargé. Trace consignée dans l'audit log.`,
      );
    } catch (err) {
      this.error.set((err as Error).message);
    } finally {
      this.exporting.set(null);
    }
  }

  async telechargerAuditDisi(format: 'csv' | 'json'): Promise<void> {
    const token = this.tokens.getAccessToken();
    if (!token) {
      this.error.set(this.ts.t('importEleves.erreurSession'));
      return;
    }
    this.auditExporting.set(format);
    this.error.set(null);
    this.success.set(null);
    try {
      await this.logsApi.telechargerAuditDisi(format, token);
      this.success.set(`Journal d'audit DISI exporté en ${format.toUpperCase()}.`);
    } catch (err) {
      this.error.set((err as Error).message);
    } finally {
      this.auditExporting.set(null);
    }
  }

  formatNumber(n: number): string {
    return n.toLocaleString('fr-FR');
  }
  formatDate(iso: string): string {
    return new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
  }
  valeur(row: Record<string, unknown>, col: string): string {
    const v = row[col];
    if (v === null || v === undefined || v === '') return '—';
    return String(v);
  }
}
