import { Component, inject, input, model } from '@angular/core';
import { TranslationService } from '../../core/services/translation.service';
import { Order } from './list-sort';

@Component({
  selector: 'dn-sort-menu',
  template: `
    <label
      >{{ ts.t('tri.par') }}
      <select [value]="order()?.key ?? ''" (change)="choose($any($event.target).value)">
        <option value="">{{ ts.t('tri.initial') }}</option>
        @for (key of fields(); track key) {
          <option [value]="key">{{ ts.t('tri.' + key) }}</option>
        }
      </select>
    </label>
    @if (order(); as current) {
      <button
        type="button"
        data-button-action-ignore
        [attr.aria-label]="ts.t('tri.inverser')"
        (click)="reverse(current)"
      >
        {{ current.direction === 'ascending' ? '↑' : '↓' }}
      </button>
    }
  `,
  styles: [
    `
      :host,
      label {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 0.5rem;
      }
      :host {
        margin-block: 0.75rem;
        font-size: 0.9rem;
      }
      select,
      button {
        min-height: 44px;
        min-width: 44px;
        color: inherit;
        background: var(--surface, transparent);
        border: 1px solid var(--border, currentColor);
        border-radius: 0.6rem;
        padding: 0 0.6rem;
        cursor: pointer;
      }
      button {
        font-size: 1.15rem;
      }
    `,
  ],
})
export class SortMenu {
  readonly ts = inject(TranslationService);
  readonly fields = input.required<readonly string[]>();
  readonly order = model<Order | null>(null);
  choose(key: string) {
    this.order.set(key ? { key, direction: 'ascending' } : null);
  }
  reverse(current: Order) {
    this.order.set({
      key: current.key,
      direction: current.direction === 'ascending' ? 'descending' : 'ascending',
    });
  }
}
