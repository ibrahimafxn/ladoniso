import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { acquisPeriodesAnnee } from '../../shared/utils/acquis-periode';
import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnInit,
  inject,
  signal,
  computed,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { forkJoin } from 'rxjs';
import { AcquisApiService, Acquis } from '../../core/services/acquis-api.service';
import {
  AppreciationsApiService,
  Appreciation,
} from '../../core/services/appreciations-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

export interface PasseportPeriodStats {
  key: string;
  label: string;
  range: string;
  total: number;
  acquis: number;
  enCours: number;
}

export interface PasseportDomaine {
  domaine: string;
  items: Acquis[];
}

@Component({
  selector: 'app-passeport-eleve',
  standalone: true,
  imports: [CommonModule, ActionButtonDirective],
  templateUrl: './passeport-eleve.component.html',
  styleUrls: ['./passeport-eleve.component.scss'],
})
export class PasseportEleveComponent implements OnInit {
  @Input({ required: true }) eleveId!: string;
  @Input({ required: true }) ecoleId!: string;
  @Input({ required: true }) prenom!: string;
  @Input({ required: true }) nom!: string;
  @Input() sectionNom: string | null = null;
  @Input() genre: string = '';
  @Input() dateNaissance: string = '';
  @Output() closed = new EventEmitter<void>();

  readonly ts = inject(TranslationService);
  private acquisApi = inject(AcquisApiService);
  private apprecApi = inject(AppreciationsApiService);

  loading = signal(true);
  error = signal(false);
  printing = signal(false);

  allAcquis = signal<Acquis[]>([]);
  appreciations = signal<Appreciation[]>([]);

  private anneeActive = inject(AnneeScolaireActiveService);
  private anneeScol = signal(this.anneeActive.fallback());

  get periods() {
    const [debut, fin] = this.anneeScol().split('-');
    const ranges = [`sep. – nov. ${debut}`, `déc. ${debut} – fév. ${fin}`, `mars – mai ${fin}`];
    return acquisPeriodesAnnee(this.anneeScol()).map((key, index) => ({
      key,
      i18n: `T${index + 1}`,
      range: ranges[index],
    }));
  }

  private locale(): string {
    return { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[this.ts.lang()];
  }

  /** Getter : la locale dépend de la langue, qui peut changer après l'init. */
  get today(): string {
    return new Date().toLocaleDateString(this.locale(), {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  /** Libellé de trimestre traduit (T1/T2/T3). */
  periodLabel(key: string): string {
    const period = this.periods.find((p) => p.key === key);
    return period ? this.ts.t(`trimestres.${period.i18n}`) : key;
  }

  get anneeLabel(): string {
    return this.anneeScol().replace('-', ' – ');
  }

  periodStats = computed((): PasseportPeriodStats[] => {
    const all = this.allAcquis();
    return this.periods.map((p) => {
      const list = all.filter((a) => a.periode === p.key);
      return {
        key: p.key,
        label: this.periodLabel(p.key),
        range: p.range,
        total: list.length,
        acquis: list.filter((a) => a.niveau === 'acquis').length,
        enCours: list.filter((a) => a.niveau === 'en_cours').length,
      };
    });
  });

  acquisTotal = computed(() => {
    const all = this.allAcquis();
    const seen = new Set<string>();
    return all.filter((a) => {
      if (seen.has(a._id)) return false;
      seen.add(a._id);
      return a.niveau === 'acquis';
    }).length;
  });

  byDomaine = computed((): PasseportDomaine[] => {
    const all = this.allAcquis();
    const seen = new Set<string>();
    const map = new Map<string, Acquis[]>();
    for (const a of all) {
      if (a.niveau !== 'acquis' || seen.has(a._id)) continue;
      seen.add(a._id);
      const d = a.domaine ?? this.ts.t('bulletin.domaineGeneral');
      if (!map.has(d)) map.set(d, []);
      map.get(d)!.push(a);
    }
    return [...map.entries()]
      .map(([domaine, items]) => ({ domaine, items }))
      .sort((a, b) => b.items.length - a.items.length);
  });

  age = computed((): number | null => {
    if (!this.dateNaissance) return null;
    const dob = new Date(this.dateNaissance);
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
    return age;
  });

  initiales = computed(() => `${this.prenom[0] ?? ''}${this.nom[0] ?? ''}`.toUpperCase());

  avatarColor = computed(() => {
    if (this.genre === 'Fille') return { bg: '#fce7f3', fg: '#be185d' };
    return { bg: '#dbeafe', fg: '#1d4ed8' };
  });

  ngOnInit(): void {
    this.anneeActive.resolve().subscribe((annee) => {
      this.anneeScol.set(annee);
      this.charger();
    });
  }

  private charger(): void {
    const periods = acquisPeriodesAnnee(this.anneeScol());
    forkJoin({
      s1: this.acquisApi.getByEleve(this.eleveId, periods[0]),
      s2: this.acquisApi.getByEleve(this.eleveId, periods[1]),
      s3: this.acquisApi.getByEleve(this.eleveId, periods[2]),
      appreciations: this.apprecApi.getByEleve(this.eleveId),
    }).subscribe({
      next: ({ s1, s2, s3, appreciations }) => {
        this.allAcquis.set([...s1, ...s2, ...s3]);
        this.appreciations.set(appreciations);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }

  apprecForPeriod(periodKey: string): Appreciation | null {
    return this.appreciations().find((a) => a.periode === periodKey) ?? null;
  }

  pctFor(stats: PasseportPeriodStats): number {
    return stats.total > 0 ? Math.round((stats.acquis / stats.total) * 100) : 0;
  }

  print(): void {
    this.printing.set(true);
    const content = document.querySelector('.pe-book');
    if (!content) {
      this.printing.set(false);
      return;
    }

    const styles = Array.from(document.styleSheets)
      .flatMap((ss) => {
        try {
          return Array.from(ss.cssRules).map((r) => r.cssText);
        } catch {
          return [];
        }
      })
      .join('\n');

    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      this.printing.set(false);
      return;
    }

    win.document.write(`<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<style>
${styles}
@page { margin: 0; size: A4; }
body { background: white !important; margin: 0; }
.pe-overlay { position: static !important; overflow: visible !important; background: white !important; display: block !important; }
.pe-modal { width: 100% !important; max-width: none !important; max-height: none !important; border-radius: 0 !important; box-shadow: none !important; overflow: visible !important; }
.pe-toolbar { display: none !important; }
.pe-page { page-break-after: always; }
.pe-page:last-child { page-break-after: avoid; }
</style>
</head><body>
<div class="pe-overlay"><div class="pe-modal"><div class="pe-book">
${content.innerHTML}
</div></div></div>
<script>window.onload=function(){ window.print(); setTimeout(()=>window.close(),500); }<\/script>
</body></html>`);
    win.document.close();
    this.printing.set(false);
  }

  closeOverlay(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('pe-overlay')) {
      this.closed.emit();
    }
  }
}
