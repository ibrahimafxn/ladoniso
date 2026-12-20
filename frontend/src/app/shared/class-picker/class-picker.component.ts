import { Component, computed, input, output } from '@angular/core';
import type { Section } from '../../core/services/sections-api.service';

@Component({
  selector: 'app-class-picker',
  standalone: true,
  template: `
    <label>
      <span>{{ label() }}</span>
      @if (loading() && !classes().length) {
        <strong role="status">Chargement…</strong>
      } @else if (!classes().length) {
        <strong role="status">Aucune classe disponible</strong>
      } @else if (teacher() && classes().length === 1) {
        <strong>{{ classes()[0].nom }}</strong>
      } @else {
        <select [value]="selected()" (change)="changed.emit($any($event.target).value)">
          @if (!teacher()) { <option value="">{{ placeholder() }}</option> }
          @for (s of classes(); track s._id) {
            <option [value]="s._id">{{ s.nom }} ({{ s.niveau }}){{ counts().get(s._id) ?? '' }}</option>
          }
        </select>
      }
    </label>
  `,
  styles: [`
    :host { display:block; min-width:0; }
    label { display:grid; gap:.4rem; font-size:.875rem; font-weight:600; }
    strong { overflow-wrap:anywhere; padding-block:.65rem; }
    select { width:100%; min-width:0; min-height:46px; padding:.55rem;
      border:1px solid currentColor; border-radius:.6rem; font:inherit;
      font-size:1rem; color:inherit; background:var(--surface, Canvas); }
    select:focus-visible { outline:2px solid currentColor; outline-offset:2px; }
  `],
})
export class ClassPickerComponent {
  readonly classes = input.required<readonly Section[]>();
  readonly selected = input.required<string>();
  readonly label = input.required<string>();
  readonly placeholder = input.required<string>();
  readonly teacher = input(false);
  readonly loading = input(false);
  readonly pupils = input<readonly { actif: boolean; sectionId?: string | null }[]>();
  readonly changed = output<string>();
  readonly counts = computed(() => {
    const labels = new Map<string, string>();
    const pupils = this.pupils();
    if (!pupils) return labels;
    const totals = new Map<string, number>();
    for (const p of pupils) {
      if (p.actif && p.sectionId) totals.set(p.sectionId, (totals.get(p.sectionId) ?? 0) + 1);
    }
    for (const s of this.classes()) {
      const n = totals.get(s._id) ?? 0;
      labels.set(s._id, ' — ' + n + (n > 1 ? ' élèves' : ' élève'));
    }
    return labels;
  });
}
