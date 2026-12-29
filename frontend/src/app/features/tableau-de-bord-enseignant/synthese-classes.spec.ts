import { syntheseClasses } from './synthese-classes';
import type { ProgrammeCours } from '../../core/services/evaluations-api.service';
import type { Section } from '../../core/services/sections-api.service';
import type { Eleve } from '../../core/services/eleves-api.service';

const classe = (_id: string, ecoleId = 'A', anneeScol = '2026-2027', active = true) =>
  ({ _id, nom: _id, ecoleId, anneeScol, active }) as Section;
const eleve = (_id: string, sectionId: string, ecoleId = 'A') =>
  ({ _id, sectionId, ecoleId, actif: true }) as Eleve;
const programme = {
  sections: [
    classe('7e A'),
    classe('8e A'),
    classe('9e A'),
    classe('B', 'B'),
    classe('ancienne', 'A', '2025-2026'),
    classe('fermée', 'A', '2026-2027', false),
  ],
  cours: ['7e A', '8e A', '9e A'].map((sectionId) => ({ sectionId, libelle: 'Mathématiques' })),
  eleves: [eleve('1', '7e A'), eleve('2', '8e A'), eleve('3', '7e A', 'B'), eleve('4', 'B')],
} as ProgrammeCours;

it('compte les classes du professeur sans titulariat et isole école et année', () => {
  const bilan = syntheseClasses('A', '2026-2027', [], [], programme);
  expect(bilan.classes.map((c) => c.nom)).toEqual(['7e A', '8e A', '9e A']);
  expect(bilan.classes.map((c) => c.effectif)).toEqual([1, 1, 0]);
  expect(bilan.effectif).toBe(2);
});
it('ne double ni une classe ni un élève du titulaire qui enseigne plusieurs matières', () => {
  const bilan = syntheseClasses('A', '2026-2027', [classe('7e A')], [eleve('1', '7e A')], {
    ...programme,
    cours: [...programme.cours, { ...programme.cours[0], libelle: 'Sciences' }],
  });
  expect(bilan.classes).toHaveLength(3);
  expect(bilan.classes[0].matieres).toBe('Mathématiques · Sciences');
  expect(bilan.effectif).toBe(2);
});
it('conserve le parcours sans programme de cours', () => {
  expect(
    syntheseClasses('A', '2026-2027', [classe('CP1')], [eleve('1', 'CP1')], null).effectif,
  ).toBe(1);
});
