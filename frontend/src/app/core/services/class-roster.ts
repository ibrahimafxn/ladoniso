import { computed, type Signal } from '@angular/core';
import type { AuthService } from '../auth/auth.service';
import type { Eleve } from './eleves-api.service';
import type { Section } from './sections-api.service';
import { activeClasses, chooseClass } from './class-selection';

interface ClassContext {
  auth: Pick<AuthService, 'currentUser' | 'hasRole'>;
  school: string;
  year: Signal<string>;
  sections: Signal<Section[]>;
  pupils: Signal<Eleve[]>;
  selected: Signal<string>;
  assignedCourses?: Signal<Set<string> | null>;
  family?: Signal<boolean>;
  compare: (a: Eleve, b: Eleve) => number;
}

/** Un seul regroupement par chargement. Les composants conservent leur ordre de tri. */
export function createClassRoster(ctx: ClassContext) {
  const teacherView = computed(() => ctx.auth.hasRole('ENSEIGNANT') &&
    !ctx.auth.hasRole('DIRECTEUR') && !ctx.auth.hasRole('ADMIN'));
  const bySection = computed(() => {
    const groups = new Map<string, Eleve[]>();
    for (const pupil of ctx.pupils()) {
      if (!pupil.actif || pupil.ecoleId !== ctx.school || !pupil.sectionId) continue;
      const group = groups.get(pupil.sectionId);
      if (group) group.push(pupil);
      else groups.set(pupil.sectionId, [pupil]);
    }
    return groups;
  });
  const visibleSections = computed(() => {
    const user = ctx.auth.currentUser();
    if (!user || user.ecoleId !== ctx.school) return [];
    const assigned = teacherView() ? ctx.assignedCourses?.() : null;
    const rows = assigned ? ctx.sections().filter(s => assigned.has(s._id)) : ctx.sections();
    const classes = activeClasses(rows, ctx.school, ctx.year(),
      teacherView() && !assigned ? (user.userId ?? '') : undefined);
    return ctx.family?.() ? classes.filter((s) => bySection().has(s._id)) : classes;
  });
  const classesById = computed(() => new Map(visibleSections().map((s) => [s._id, s] as const)));
  const validClass = (id: string) => classesById().has(id) ? id : '';
  const currentClass = computed(() => classesById().get(ctx.selected()));
  const currentPupils = computed(() => {
    const id = currentClass()?._id;
    if (!id) return [];
    return [...(bySection().get(id) ?? [])].sort(ctx.compare);
  });
  const counts = computed(() => new Map(visibleSections().map(
    (section) => [section._id, bySection().get(section._id)?.length ?? 0] as const,
  )));
  const byId = computed(() => new Map(currentPupils().map((pupil) => [pupil._id, pupil] as const)));
  const pupilLabel = (id: string) => {
    const pupil = byId().get(id);
    return pupil ? `${pupil.prenom} ${pupil.nom}` : '—';
  };
  const sectionLabel = (id: string) => {
    const section = currentClass();
    return section && byId().has(id) ? `${section.nom} (${section.niveau})` : '—';
  };
  const validPupil = (id: string) => byId().has(id) ? id : '';
  const initialClass = (preferPopulated = false) => chooseClass(
    visibleSections(), ctx.selected(),
    preferPopulated ? (s) => !!counts().get(s._id) : undefined,
  )?._id ?? '';
  return {
    teacherView, visibleSections, currentClass, initialClass, validClass,
    currentPupils, counts, pupilLabel, sectionLabel, validPupil,
  };
}
