import { TranslationService } from '../../core/services/translation.service';
import { Component, computed, Directive, inject, input, output, signal } from '@angular/core';

export interface Order {
  key: string;
  direction: 'ascending' | 'descending';
}

const natural = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });

// Les chemins sont définis par les colonnes du modèle Angular, jamais par une requête.
function readField(row: unknown, key: string): unknown {
  let value = row;
  for (const field of key.split('.')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, field)) return null;
    value = Reflect.get(value, field);
  }
  return value;
}

function comparable(value: unknown): string | number | null {
  if (value == null || value === '') return null;
  if (value instanceof Date) return comparable(value.getTime());
  if (typeof value === 'boolean') return Number(value);
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value).trim();
  if (!text || text === '—') return null;
  const date = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(text);
  if (date) return comparable(Date.UTC(+date[3], +date[2] - 1, +date[1]));
  if (/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(text)) return comparable(Date.parse(text));
  return text;
}

export function orderRows<T>(
  rows: readonly T[],
  order: Order | null,
  values: Record<string, (row: T) => unknown> = {},
): readonly T[] {
  if (!order) return rows;
  const { key, direction } = order;
  const keys = key.split(' ');
  const sign = direction === 'ascending' ? 1 : -1;
  return rows
    .map((row, index) => ({
      row,
      fields: keys.map((k) =>
        comparable(
          k === '@index' ? index : Object.hasOwn(values, k) ? values[k](row) : readField(row, k),
        ),
      ),
    }))
    .sort((a, b) => {
      for (let i = 0; i < keys.length; i++) {
        const x = a.fields[i],
          y = b.fields[i];
        if (x === y) continue;
        if (x === null) return 1;
        if (y === null) return -1;
        const diff =
          typeof x === 'number' && typeof y === 'number'
            ? x - y
            : natural.compare(String(x), String(y));
        if (diff) return diff * sign;
      }
      return 0;
    })
    .map((item) => item.row);
}

// Une instance par liste, sans stockage partagé, même pour deux classes affichées ensemble.
@Directive({ selector: '[dnSort]', exportAs: 'dnSort' })
export class ListSort<T> {
  readonly dnSort = input.required<readonly T[]>();
  readonly dnSortValues = input<Record<string, (row: T) => unknown>>({});
  readonly dnSortPage = input(1);
  readonly dnSortSize = input(0);
  readonly dnSortChange = output<void>();
  readonly order = signal<Order | null>(null);
  readonly sorted = computed(() => orderRows(this.dnSort(), this.order(), this.dnSortValues()));
  readonly rows = computed(() => {
    const size = this.dnSortSize();
    const start = (this.dnSortPage() - 1) * size;
    return size ? this.sorted().slice(start, start + size) : this.sorted();
  });

  toggle(key: string) {
    const previous = this.order();
    this.order.set({
      key,
      direction:
        previous?.key === key && previous.direction === 'ascending' ? 'descending' : 'ascending',
    });
    this.dnSortChange.emit();
  }
}

@Component({
  selector: 'th[dnSortKey], span[dnSortKey]',
  host: { '[attr.aria-sort]': 'direction()' },
  template: `
    <button
      type="button"
      data-button-action-ignore
      [title]="hint()"
      [attr.aria-description]="hint()"
      (click)="table.toggle(dnSortKey())"
    >
      <ng-content />
      <span aria-hidden="true">{{
        direction() === 'ascending' ? '↑' : direction() === 'descending' ? '↓' : '↕'
      }}</span>
    </button>
  `,
  styles: [
    `
      button {
        display: inline-flex;
        gap: 0.35rem;
        align-items: center;
        min-height: 44px;
        color: inherit;
        background: none;
        border: 0;
        padding: 0;
        cursor: pointer;
        font: inherit;
        text-align: inherit;
        text-transform: inherit;
        letter-spacing: inherit;
      }
      button:focus-visible {
        outline: 2px solid currentColor;
        outline-offset: 2px;
      }
      span {
        font-size: 1rem;
        opacity: 0.65;
      }
      :host([aria-sort]) span {
        opacity: 1;
      }
      @media print {
        span {
          display: none;
        }
        button {
          min-height: 0;
        }
      }
    `,
  ],
})
export class SortHeader {
  readonly table = inject(ListSort);
  private readonly ts = inject(TranslationService);
  readonly kind = computed(() => {
    const key = this.dnSortKey().split(' ')[0];
    if (
      /(^|\.)date|^(createdAt|sentAt|timestamp|derniereActivite|heureArrivee|heureDepart)$/i.test(
        key,
      )
    )
      return 'date';
    if (key === '@index') return 'number';
    const values = this.table.dnSortValues();
    for (const row of this.table.dnSort()) {
      const value = Object.hasOwn(values, key) ? values[key](row) : readField(row, key);
      if (value != null)
        return typeof value === 'number' ? 'number' : value instanceof Date ? 'date' : 'text';
    }
    return 'text';
  });
  readonly hint = computed(() =>
    this.ts.t('tri.' + this.kind() + (this.direction() === 'ascending' ? 'Desc' : 'Asc')),
  );
  readonly dnSortKey = input.required<string>();
  readonly direction = computed(() => {
    const order = this.table.order();
    return order?.key === this.dnSortKey() ? order.direction : null;
  });
}
