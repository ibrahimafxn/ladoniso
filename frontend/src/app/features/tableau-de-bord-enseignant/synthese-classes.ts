import { activeClasses } from '../../core/services/class-selection';
import type { ProgrammeCours } from '../../core/services/evaluations-api.service';
import type { Section } from '../../core/services/sections-api.service';
import type { Eleve } from '../../core/services/eleves-api.service';

// Les cours donnent accès à la synthèse, sans étendre les droits de saisie du titulaire.
export function syntheseClasses(
  ecole: string,
  annee: string,
  titulaires: Section[],
  eleves: Eleve[],
  programme: ProgrammeCours | null,
) {
  const sections = activeClasses([...(programme?.sections ?? []), ...titulaires], ecole, annee);
  const classes = new Map(
    sections.map((s) => [
      s._id,
      {
        id: s._id,
        nom: s.nom,
        effectif: 0,
        matieres: new Set<string>(),
      },
    ]),
  );
  const inscrits = new Set<string>();
  for (const e of [...eleves, ...(programme?.eleves ?? [])]) {
    const classe = classes.get(e.sectionId ?? '');
    if (classe && e.actif && e.ecoleId === ecole && !inscrits.has(e._id)) {
      inscrits.add(e._id);
      classe.effectif++;
    }
  }
  for (const c of programme?.cours ?? []) classes.get(c.sectionId)?.matieres.add(c.libelle);
  return {
    classes: [...classes.values()].map((c) => ({ ...c, matieres: [...c.matieres].join(' · ') })),
    effectif: inscrits.size,
  };
}
