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

// Une seule situation par élève pour le tableau du jour, quel que soit
// l’ordre de retour des deux appels. Les statistiques annuelles restent par séance.
export function bilanAppel(
  inscrits: ReadonlySet<string>,
  ecoleId: string,
  records: readonly Pick<import('../../core/services/presences-api.service').PresenceRecord,
    'eleveId' | 'ecoleId' | 'statut' | 'session'>[],
) {
  const dernier = new Map<string, (typeof records)[number]>();
  for (const r of records) {
    if (r.ecoleId !== ecoleId || !inscrits.has(r.eleveId)) continue;
    if (dernier.get(r.eleveId)?.session !== 'apres_midi') dernier.set(r.eleveId, r);
  }
  const present = [...dernier.values()].filter(r => r.statut === 'present' || r.statut === 'cantine').length;
  return { present, absent: dernier.size - present, nonSaisi: inscrits.size - dernier.size, total: inscrits.size };
}
