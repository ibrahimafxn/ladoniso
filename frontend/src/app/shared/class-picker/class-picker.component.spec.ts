import { TestBed } from '@angular/core/testing';
import { ClassPickerComponent } from './class-picker.component';

it('remplace le choix de classe par le nom du seul groupe attribué', () => {
  const fixture = TestBed.createComponent(ClassPickerComponent);
  const ref = fixture.componentRef;
  ref.setInput('label', 'Classe');
  ref.setInput('placeholder', 'Choisir');
  ref.setInput('teacher', true);
  ref.setInput('selected', 'a');
  const first = { _id: 'a', nom: 'CP1 A', niveau: 'CP1' };
  ref.setInput('classes', [first]);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  expect(el.querySelector('select')).toBeNull();
  expect(el.textContent).toContain('CP1 A');
  ref.setInput('classes', [first, { ...first, _id: 'b', nom: 'CP1 B' }]);
  fixture.detectChanges();
  const select = el.querySelector('select')!;
  expect(select.options.length).toBe(2);
  const onChange = jest.fn();
  fixture.componentInstance.changed.subscribe(onChange);
  select.value = 'b';
  select.dispatchEvent(new Event('change'));
  expect(onChange).toHaveBeenCalledWith('b');
});
