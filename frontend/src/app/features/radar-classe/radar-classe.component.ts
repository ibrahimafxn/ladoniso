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
import { AcquisApiService, RadarSectionData } from '../../core/services/acquis-api.service';
import { currentSchoolYear } from '../../shared/utils/school-year';
import { TranslationService } from '../../core/services/translation.service';

interface AxisConfig {
  domaine: string;
  pct: number;
  x2: number;
  y2: number;
  labelX: number;
  labelY: number;
  anchor: string;
  lines: string[];
  color: string;
}

interface GridLevel {
  points: string;
  label: string;
}

interface SvgConfig {
  grids: GridLevel[];
  axes: AxisConfig[];
  dataPoints: string;
  avgPct: number;
  fillColor: string;
}

const CX = 160;
const CY = 160;
const MAX_R = 108;
const LABEL_PADDING = 26;

@Component({
  selector: 'app-radar-classe',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './radar-classe.component.html',
  styleUrls: ['./radar-classe.component.scss'],
})
export class RadarClasseComponent implements OnChanges {
  readonly ts = inject(TranslationService);
  @Input() sectionId?: string;
  @Input() periode: string = currentSchoolYear();

  /**
   * Données déjà calculées, quand l'appelant ne veut pas d'une section.
   *
   * La fiche d'un élève affiche le MÊME radar, sur ses seuls acquis : la
   * géométrie, les couleurs et les libellés sont identiques, seule la source
   * change. Dupliquer le composant aurait fait diverger deux dessins censés
   * se lire de la même façon.
   */
  @Input() donnees?: RadarSectionData | null;

  private acquisApi = inject(AcquisApiService);

  radarData = signal<RadarSectionData | null>(null);
  loading = signal(false);
  error = signal(false);

  svgConfig = computed<SvgConfig | null>(() => {
    const data = this.radarData();
    if (!data || data.domaines.length < 3) return null;

    const n = data.domaines.length;
    const angleOf = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / n;

    const gridLevels: GridLevel[] = [0.25, 0.5, 0.75, 1.0].map((level) => ({
      label: `${level * 100}%`,
      points: Array.from({ length: n }, (_, i) => {
        const a = angleOf(i);
        const r = MAX_R * level;
        return `${CX + r * Math.cos(a)},${CY + r * Math.sin(a)}`;
      }).join(' '),
    }));

    const axes: AxisConfig[] = data.domaines.map((d, i) => {
      const a = angleOf(i);
      const cx2 = Math.cos(a);
      const cy2 = Math.sin(a);
      return {
        domaine: d.domaine,
        pct: d.pct,
        x2: CX + MAX_R * cx2,
        y2: CY + MAX_R * cy2,
        labelX: CX + (MAX_R + LABEL_PADDING) * cx2,
        labelY: CY + (MAX_R + LABEL_PADDING) * cy2,
        anchor: cx2 > 0.15 ? 'start' : cx2 < -0.15 ? 'end' : 'middle',
        lines: this.toLines(d.domaine),
        color: this.pctColor(d.pct),
      };
    });

    const dataPoints = data.domaines
      .map((d, i) => {
        const a = angleOf(i);
        const r = MAX_R * (d.pct / 100);
        return `${CX + r * Math.cos(a)},${CY + r * Math.sin(a)}`;
      })
      .join(' ');

    const avgPct =
      data.domaines.length > 0
        ? Math.round(data.domaines.reduce((s, d) => s + d.pct, 0) / data.domaines.length)
        : 0;

    return { grids: gridLevels, axes, dataPoints, avgPct, fillColor: this.pctColor(avgPct) };
  });

  ngOnChanges(changes: SimpleChanges): void {
    // Données fournies : rien à charger, l'appelant fait autorité.
    if (changes['donnees']) {
      this.radarData.set(this.donnees ?? null);
      this.loading.set(false);
      this.error.set(false);
      return;
    }
    if (this.donnees !== undefined) return;
    if (changes['sectionId'] || changes['periode']) {
      this.load();
    }
  }

  load(): void {
    this.loading.set(true);
    this.error.set(false);
    this.acquisApi.getRadarSection(this.periode, this.sectionId).subscribe({
      next: (data) => {
        this.radarData.set(data);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }

  private toLines(text: string): string[] {
    const words = text.split(' ');
    if (words.length <= 2) return [text];
    const mid = Math.ceil(words.length / 2);
    return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }

  pctColor(pct: number): string {
    if (pct >= 70) return 'var(--intent-success, #2e7d32)';
    if (pct >= 40) return 'var(--intent-warning, #ef6c00)';
    return 'var(--intent-danger, #c62828)';
  }
}
