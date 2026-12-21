import { Component, input, output } from '@angular/core';

@Component({
  selector: 'label[dnModuleSearch]',
  standalone: true,
  template: `
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="2" stroke-linecap="round">
      <circle cx="10.5" cy="10.5" r="7" />
      <path d="m16 16 5 5" />
    </svg>
    <input #field type="search" enterkeyhint="search" [attr.aria-label]="label()"
      [placeholder]="label()" [value]="query()" (input)="queryChange.emit(field.value)" />
  `,
  styles: [`
    :host { position: relative; display: flex; flex: 1 1 18rem; min-width: 0; max-width: 100%; }
    svg { position: absolute; inset-inline-start: .9rem; top: 50%; transform: translateY(-50%);
      pointer-events: none; color: var(--color-text-light); }
    :host input[type=search] { box-sizing: border-box; width: 100%; min-width: 0; min-height: 46px;
      padding: .65rem .875rem; padding-inline-start: 2.75rem; border-radius: .8rem;
      border: 1px solid var(--color-border); background: var(--color-surface);
      color: var(--color-text); font: inherit; font-size: 1rem; text-align: start; }
    :host input:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
  `],
})
export class ModuleSearchComponent {
  readonly label = input.required<string>();
  readonly query = input.required<string>();
  readonly queryChange = output<string>();
}
