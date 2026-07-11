import {
  Component,
  Input,
  OnChanges,
  SimpleChanges,
  inject,
  signal,
  computed,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { catchError, of } from 'rxjs';
import { AcquisApiService, SyntheseSection } from '../../core/services/acquis-api.service';
import { PresencesApiService } from '../../core/services/presences-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { currentSchoolYear } from '../../shared/utils/school-year';
import { TranslationService } from '../../core/services/translation.service';

export type NiveauAlerte = 'attention' | 'vigilance' | 'urgence';

export type SignalCode = 'non_evalue' | 'acquis_faibles' | 'absences' | 'decrochage';

const SIGNAL_LABELS: Record<SignalCode, string> = {
  non_evalue: 'Non évalué',
  acquis_faibles: 'Acquis < 40%',
  absences: '≥ 3 absences / mois',
  decrochage: 'Décrochage signalé',
};

export interface AlertePedagogique {
  eleveId: string;
  prenom: string;
  nom: string;
  pct: number;
  acquis: number;
  total: number;
  nbAbsences: number;
  moyenneClasse: number;
  signaux: SignalCode[];
  niveau: NiveauAlerte;
}

function toNiveau(count: number): NiveauAlerte {
  if (count >= 3) return 'urgence';
  if (count >= 2) return 'vigilance';
  return 'attention';
}

@Component({
  selector: 'app-alertes-pedagogiques',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './alertes-pedagogiques.component.html',
  styleUrls: ['./alertes-pedagogiques.component.scss'],
})
export class AlertesPedagogiquesComponent implements OnChanges {
  readonly ts = inject(TranslationService);
  @Input() sectionId?: string;
  @Input() periode: string = currentSchoolYear();

  private acquisApi = inject(AcquisApiService);
  private presencesApi = inject(PresencesApiService);
  private auth = inject(AuthService);

  private readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  loading = signal(false);
  private synthese = signal<SyntheseSection | null>(null);
  private absencesRaw = signal<{ eleveId: string; absences: number }[]>([]);

  alertes = computed<AlertePedagogique[]>(() => {
    const syn = this.synthese();
    const abs = this.absencesRaw();
    if (!syn) return [];

    const absMap = new Map(abs.map((a) => [a.eleveId, a.absences]));
    const moyenneClasse =
      syn.totaux.total > 0 ? Math.round((syn.totaux.acquis / syn.totaux.total) * 100) : 0;

    return syn.eleves
      .map((e) => {
        const nbAbsences = absMap.get(e.eleveId) ?? 0;
        const signaux: SignalCode[] = [];

        if (e.total === 0) {
          signaux.push('non_evalue');
        } else if (e.pct < 40) {
          signaux.push('acquis_faibles');
        }
        if (nbAbsences >= 3) signaux.push('absences');
        if (nbAbsences >= 2 && e.total > 0 && e.pct < moyenneClasse - 20) {
          signaux.push('decrochage');
        }

        return { ...e, nbAbsences, moyenneClasse, signaux, niveau: toNiveau(signaux.length) };
      })
      .filter((e) => e.signaux.length > 0)
      .sort((a, b) => b.signaux.length - a.signaux.length || a.pct - b.pct);
  });

  signalLabel(code: SignalCode): string {
    const key = `alertesPedagogiques.signaux.${code}`;
    const label = this.ts.t(key);
    return label === key ? SIGNAL_LABELS[code] : label;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['sectionId'] || changes['periode']) {
      this.load();
    }
  }

  load(): void {
    if (!this.periode) return;
    this.loading.set(true);

    forkJoin({
      synthese: this.acquisApi
        .getSyntheseSection(this.ecoleId, this.periode, this.sectionId)
        .pipe(catchError(() => of(null))),
      absences: this.presencesApi.getAlertes(this.ecoleId, 3, 30).pipe(catchError(() => of([]))),
    }).subscribe({
      next: ({ synthese, absences }) => {
        this.synthese.set(synthese);
        this.absencesRaw.set(absences);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  niveauIcon(n: NiveauAlerte): string {
    return { attention: '⚠️', vigilance: '🔶', urgence: '🔴' }[n];
  }
}
