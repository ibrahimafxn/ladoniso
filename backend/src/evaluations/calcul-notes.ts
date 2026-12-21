import type { Evaluation } from './evaluation.schema';

type Note = Pick<Evaluation, 'matiere' | 'note' | 'bareme' | 'coefficient'>;
type NoteEleve = Note & { eleveId: { toString(): string } };

export interface MoyenneMatiere {
  matiere: string;
  moyenne: number;
  coefficient: number;
  notes: number;
}

export interface LigneClassement {
  eleveId: string;
  moyenne: number;
  nbNotes: number;
  rang: number | null;
}

export function arrondirNote(valeur: number): number {
  return Math.round(valeur * 100) / 100;
}

function moyennePonderee(points: number, poids: number): number {
  return poids > 0 ? arrondirNote(points / poids) : 0;
}

/** Chaque matière conserve le coefficient le plus élevé de ses évaluations. */
export function calculerMoyennes(notes: readonly Note[]) {
  const groupes = new Map<string, {
    points: number;
    poids: number;
    coefficient: number;
    notes: number;
  }>();
  for (const { matiere, note, bareme, coefficient } of notes) {
    let groupe = groupes.get(matiere);
    if (!groupe) {
      groupe = { points: 0, poids: 0, coefficient: 0, notes: 0 };
      groupes.set(matiere, groupe);
    }
    groupe.points += (note / bareme) * 20 * coefficient;
    groupe.poids += coefficient;
    groupe.coefficient = Math.max(groupe.coefficient, coefficient);
    groupe.notes++;
  }

  const parMatiere: MoyenneMatiere[] = Array.from(groupes, ([matiere, g]) => ({
    matiere,
    moyenne: moyennePonderee(g.points, g.poids),
    coefficient: g.coefficient,
    notes: g.notes,
  })).sort((a, b) => a.matiere.localeCompare(b.matiere));

  // Le classement utilise les mêmes moyennes arrondies que le bulletin.
  let points = 0;
  let poids = 0;
  for (const m of parMatiere) {
    points += m.moyenne * m.coefficient;
    poids += m.coefficient;
  }
  return { parMatiere, moyenneGenerale: moyennePonderee(points, poids) };
}

/** Seuls les élèves de la liste fournie participent au classement dense. */
export function classerEleves(
  eleveIds: readonly string[],
  notes: readonly NoteEleve[],
): LigneClassement[] {
  const groupes = new Map<string, Note[]>();
  for (const id of eleveIds) groupes.set(id, []);
  for (const note of notes) groupes.get(note.eleveId.toString())?.push(note);

  const lignes = eleveIds.map((eleveId) => {
    const evaluations = groupes.get(eleveId) ?? [];
    const { moyenneGenerale } = calculerMoyennes(evaluations);
    return { eleveId, moyenne: moyenneGenerale, nbNotes: evaluations.length };
  });
  lignes.sort((a, b) =>
    Number(b.nbNotes > 0) - Number(a.nbNotes > 0) ||
    b.moyenne - a.moyenne || a.eleveId.localeCompare(b.eleveId),
  );

  let precedente: number | null = null;
  let rang = 0;
  return lignes.map((ligne) => {
    if (!ligne.nbNotes) return { ...ligne, rang: null };
    if (ligne.moyenne !== precedente) {
      rang++;
      precedente = ligne.moyenne;
    }
    return { ...ligne, rang };
  });
}
