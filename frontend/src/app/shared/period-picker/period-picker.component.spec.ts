import { TestBed } from '@angular/core/testing';
import { TranslationService } from '../../core/services/translation.service';
import { PeriodPickerComponent } from './period-picker.component';

function render(locked: boolean) {
  TestBed.configureTestingModule({
    imports: [PeriodPickerComponent],
    providers: [{ provide: TranslationService, useValue: { t: (key: string) => key } }],
  });
  const fixture = TestBed.createComponent(PeriodPickerComponent);
  fixture.componentRef.setInput('year', '2026-2027');
  fixture.componentRef.setInput('term', 'T2');
  fixture.componentRef.setInput('yearLabel', 'Année');
  fixture.componentRef.setInput('locked', locked);
  fixture.detectChanges();
  const el: HTMLElement = fixture.nativeElement;
  const changed = jest.fn();
  fixture.componentInstance.yearChange.subscribe(changed);
  return {
    field: el.querySelector('input')!,
    picker: el.querySelector('select')!,
    component: fixture.componentInstance,
    changed,
  };
}

it('garde le trimestre modifiable quand l’année est verrouillée', () => {
  const { field, picker, component, changed } = render(true);
  expect(field.readOnly).toBe(true);
  field.value = '2024-2025';
  field.dispatchEvent(new Event('change'));
  expect(field.value).toBe('2026-2027');
  expect(changed).not.toHaveBeenCalled();
  expect(picker.value).toBe('T2');
  expect(picker.options[1].textContent).toContain('2e Trimestre');
  const term = jest.fn();
  component.termChange.subscribe(term);
  picker.value = 'T3';
  picker.dispatchEvent(new Event('change'));
  expect(term).toHaveBeenCalledWith('T3');
});

it('rétablit une année effacée et émet uniquement un nouveau choix', () => {
  const { field, changed } = render(false);
  for (const value of ['   ', '2026-2027', ' 2027-2028 ']) {
    field.value = value;
    field.dispatchEvent(new Event('change'));
  }
  expect(changed.mock.calls).toEqual([['2027-2028']]);
});
