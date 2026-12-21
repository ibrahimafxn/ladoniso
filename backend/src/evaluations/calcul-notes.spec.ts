import { calculerMoyennes, classerEleves } from './calcul-notes';

const note = (eleveId: string, valeur: number, bareme = 20, coefficient = 1, matiere = 'Maths') =>
  ({ eleveId, matiere, note: valeur, bareme, coefficient });

describe('Calcul des notes', () => {
  it('pondère les notes sur 20 puis les matières avec leur coefficient maximal', () => {
    const notes = [note('a', 8, 10, 2), note('a', 10), note('a', 12, 20, 3, 'Arts')];
    const bulletin = calculerMoyennes(notes);
    expect(bulletin.parMatiere).toEqual([
      { matiere: 'Arts', moyenne: 12, coefficient: 3, notes: 1 },
      { matiere: 'Maths', moyenne: 14, coefficient: 2, notes: 2 },
    ]);
    expect(bulletin.moyenneGenerale).toBe(12.8);
    expect(classerEleves(['a'], notes)[0].moyenne).toBe(bulletin.moyenneGenerale);
  });

  it('arrondit chaque matière avant le calcul général', () => {
    const notes = [note('a', 1, 3), note('a', 10, 20, 1, 'Arts')];
    expect(calculerMoyennes(notes).moyenneGenerale).toBe(8.34);
  });

  it('classe les ex æquo et le zéro en excluant les notes hors classe', () => {
    const notes = [note('c', 0), note('b', 8, 10), note('a', 16), note('x', 20)];
    expect(classerEleves(['d', 'c', 'b', 'a'], notes)).toEqual([
      { eleveId: 'a', moyenne: 16, nbNotes: 1, rang: 1 },
      { eleveId: 'b', moyenne: 16, nbNotes: 1, rang: 1 },
      { eleveId: 'c', moyenne: 0, nbNotes: 1, rang: 2 },
      { eleveId: 'd', moyenne: 0, nbNotes: 0, rang: null },
    ]);
  });

  it('conserve une moyenne finie sans note ou avec un poids nul', () => {
    expect(calculerMoyennes([])).toEqual({ parMatiere: [], moyenneGenerale: 0 });
    expect(calculerMoyennes([note('a', 15, 20, 0)]).moyenneGenerale).toBe(0);
  });
});
