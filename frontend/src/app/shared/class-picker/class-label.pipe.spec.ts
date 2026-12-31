import { classLabel } from './class-label.pipe';

it.each([
  ['7e année A · Démo', '7e année', '7e année A · Démo'],
  ['cp1 A', 'CP1', 'cp1 A'],
  ['CP1', 'CP', 'CP1 (CP)'],
  ['Baobab', 'GS', 'Baobab (GS)'],
  ['PS', 'PS', 'PS'],
])('présente %s sans perdre le niveau', (nom, niveau, expected) => {
  expect(classLabel({ nom, niveau })).toBe(expected);
});
