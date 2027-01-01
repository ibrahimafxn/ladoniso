import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslationService } from '../../core/services/translation.service';
import { ListSort, orderRows, SortHeader } from './list-sort';

@Component({
  imports: [ListSort, SortHeader],
  template: `
    @for (school of schools(); track school.id) {
      <table [dnSort]="school.rows" #sort="dnSort" [dnSortSize]="2">
        <thead>
          <tr>
            <th dnSortKey="amount">Montant</th>
          </tr>
        </thead>
        <tbody>
          @for (row of sort.rows(); track row.amount) {
            <tr>
              <td>{{ row.amount }}</td>
            </tr>
          }
        </tbody>
      </table>
    }
  `,
})
class Host {
  schools = signal([
    { id: 'a', rows: [10, 4, 2].map((amount) => ({ amount })) },
    { id: 'b', rows: [{ amount: 50 }, { amount: 20 }] },
  ]);
}

describe('Tri des listes', () => {
  it('respecte les accents, les nombres et les valeurs manquantes sans modifier la source', () => {
    const rows = ['École 10', null, 'École 2', 'Alpha'].map((name) => ({ name }));
    expect(orderRows(rows, { key: 'name', direction: 'ascending' }).map((r) => r.name)).toEqual([
      'Alpha',
      'École 2',
      'École 10',
      null,
    ]);
    expect(orderRows(rows, { key: 'name', direction: 'descending' }).map((r) => r.name)).toEqual([
      'École 10',
      'École 2',
      'Alpha',
      null,
    ]);
    expect(rows[1].name).toBeNull();
  });
  it('compare les dates selon leur instant et tient compte du fuseau', () => {
    const rows = ['2026-01-01T00:00:00Z', '31/12/2025', '2026-01-01T01:00:00+02:00'].map(
      (date) => ({ date }),
    );
    expect(orderRows(rows, { key: 'date', direction: 'ascending' })).toEqual([
      rows[1],
      rows[2],
      rows[0],
    ]);
    expect(orderRows(rows, { key: 'date', direction: 'descending' })).toEqual([
      rows[0],
      rows[2],
      rows[1],
    ]);
  });
  it('trie avant pagination et conserve chaque école dans sa propre liste', () => {
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [{ provide: TranslationService, useValue: { t: (key: string) => key } }],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const amounts = () => Array.from(root.querySelectorAll('td'), (el) => el.textContent?.trim());
    const button = root.querySelector('button')!;
    expect(button.title).toBe('tri.numberAsc');
    button.click();
    fixture.detectChanges();
    expect(amounts()).toEqual(['2', '4', '50', '20']);
    expect(root.querySelector('th')?.getAttribute('aria-sort')).toBe('ascending');
    expect(button.title).toBe('tri.numberDesc');
    button.click();
    fixture.detectChanges();
    expect(amounts()).toEqual(['10', '4', '50', '20']);
    fixture.componentInstance.schools.update((s) => s.slice(1));
    fixture.detectChanges();
    expect(amounts()).toEqual(['50', '20']);
  });
});
