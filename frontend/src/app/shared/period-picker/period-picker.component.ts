import { Component, inject, input, output } from '@angular/core';
import { TRIMESTRE_LABELS, type Trimestre } from '../../core/services/evaluations-api.service';
import { TranslationService } from '../../core/services/translation.service';

const terms: readonly Trimestre[] = ['T1', 'T2', 'T3'];

export function termLabel(ts: Pick<TranslationService, 't'>, term: Trimestre): string {
  const key = `trimestres.${term}`;
  const label = ts.t(key);
  return label === key ? TRIMESTRE_LABELS[term] : label;
}

@Component({
  selector: 'app-period-picker',
  standalone: true,
  template: `
    <label>
      <span>{{ ts.t('bulletinTrimestre.trimestre') }}</span>
      <select #picker (change)="chooseTerm(picker.value)">
        @for (t of options; track t) {
          <option [value]="t" [selected]="t === term()">{{ label(t) }}</option>
        }
      </select>
    </label>
    <label>
      <span>{{ yearLabel() }}</span>
      <input #field type="text" [readOnly]="locked()" [value]="year()"
        [placeholder]="year()" (change)="chooseYear(field)" />
    </label>
  `,
  styles: [`
    :host { display: contents; }
    label { display: grid; gap: .4rem; min-width: 0; flex: 1 1 11rem;
      font-size: .875rem; font-weight: 600; }
    select, input { box-sizing: border-box; width: 100%; min-width: 0; min-height: 46px;
      padding: .55rem; border: 1px solid var(--dark-border, #bbb); border-radius: .6rem;
      background: var(--dark-surface, Canvas); font: inherit; font-size: 1rem; color: inherit; }
    :focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  `],
})
export class PeriodPickerComponent {
  readonly ts = inject(TranslationService);
  readonly options = terms;
  readonly term = input.required<Trimestre>();
  readonly year = input.required<string>();
  readonly yearLabel = input.required<string>();
  readonly locked = input.required<boolean>();
  readonly termChange = output<Trimestre>();
  readonly yearChange = output<string>();

  label(t: Trimestre): string {
    return termLabel(this.ts, t);
  }

  chooseTerm(value: string): void {
    const term = terms.find((t) => t === value);
    if (term && term !== this.term()) this.termChange.emit(term);
  }

  chooseYear(field: HTMLInputElement): void {
    const year = field.value.trim();
    field.value = this.locked() || !year ? this.year() : year;
    if (field.value !== this.year()) this.yearChange.emit(field.value);
  }
}
