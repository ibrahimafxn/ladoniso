import { activeClasses, chooseClass, isSchoolClass } from './class-selection';
import type { Section } from './sections-api.service';

const cp: Section = {
  _id: 'cp', ecoleId: 'A', nom: 'CP', niveau: 'PS', active: true,
  capacite: 20, anneeScol: '2026-2027', enseignantId: 'T',
};

it('limite les classes à l’école, à l’année et au titulaire', () => {
  const rows = [
    cp, { ...cp, ecoleId: 'B' }, { ...cp, active: false },
    { ...cp, enseignantId: 'X' }, { ...cp, anneeScol: '2025-2026' },
  ];
  expect(activeClasses(rows, 'A', cp.anneeScol, 'T')).toEqual([cp]);
  expect(activeClasses(rows, 'A', cp.anneeScol, '')).toEqual([]);
});

it('conserve une sélection valide et abandonne la classe retirée', () => {
  const second = { ...cp, _id: 'second' };
  expect(chooseClass([cp, second], 'second')).toBe(second);
  expect(chooseClass([cp], 'second')).toBe(cp);
  expect(chooseClass([], 'second')).toBeNull();
});

it('écarte les classes de démonstration avant la sélection automatique', () => {
  const demo = { ...cp, _id: 'demo', sourceDemo: 'cossef-college-2026-t1-v1' };
  const synthetic = { ...cp, _id: 'test', isSynthetic: true };
  const rows = activeClasses([demo, synthetic, cp], 'A').filter(isSchoolClass);
  expect(rows).toEqual([cp]);
  expect(chooseClass(rows, demo._id)).toBe(cp);
  expect(chooseClass([demo].filter(isSchoolClass))).toBeNull();
});
