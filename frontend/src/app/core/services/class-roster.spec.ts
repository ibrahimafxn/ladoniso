import { signal } from '@angular/core';
import type { User } from '../auth/auth.models';
import type { Eleve } from './eleves-api.service';
import type { Section } from './sections-api.service';
import { createClassRoster } from './class-roster';

const cp: Section = {
  _id: 'cp', ecoleId: 'A', nom: 'CP', niveau: 'PS', active: true,
  capacite: 20, anneeScol: '2026-2027', enseignantId: 'T',
};
const child: Eleve = {
  _id: '1', ecoleId: 'A', prenom: 'Aya', nom: 'Koné', dateNaissance: '2021-01-01',
  genre: 'Fille', sectionId: 'cp', actif: true, inscritCantine: false, nationalite: 'CI',
};

function setup() {
  const user: User = {
    userId: 'T', roles: ['ENSEIGNANT'], ecoleId: 'A', mfaVerified: true,
    email: 'classe@example.test', nom: null, prenom: null,
  };
  const currentUser = signal<User | null>(user);
  const sections = signal([cp, { ...cp, _id: 'other', enseignantId: 'X' }]);
  const pupils = signal([child, { ...child, _id: '2', actif: false }, { ...child, _id: '3', ecoleId: 'B' }]);
  const selected = signal('cp');
  const year = signal(cp.anneeScol);
  const roster = createClassRoster({
    auth: { currentUser, hasRole: (r) => currentUser()?.roles.some((role) => role === r) ?? false },
    school: 'A', year, sections, pupils, selected, compare: (a, b) => a.nom.localeCompare(b.nom),
  });
  return { roster, user, currentUser, selected, sections, year };
}

it('borne les effectifs et les libellés à la classe active du titulaire', () => {
  const { roster, sections } = setup();
  expect(roster.currentPupils()).toEqual([child]);
  expect(roster.counts().get('cp')).toBe(1);
  expect(roster.pupilLabel('1')).toBe('Aya Koné');
  sections.set([{ ...cp, enseignantId: 'X' }]);
  expect(roster.visibleSections()).toEqual([]);
  expect(roster.validPupil('1')).toBe('');
  expect(roster.sectionLabel('1')).toBe('—');
});

it('invalide la sélection si l’année ou l’école change', () => {
  const { roster, year, currentUser, user } = setup();
  year.set('2027-2028');
  expect(roster.validPupil('1')).toBe('');
  year.set(cp.anneeScol);
  expect(roster.validPupil('1')).toBe('1');
  currentUser.set({ ...user, ecoleId: 'B' });
  expect(roster.currentPupils()).toEqual([]);
  expect(roster.counts().size).toBe(0);
});

it('préfère une classe peuplée uniquement si le choix précédent est indisponible', () => {
  const { roster, sections, selected } = setup();
  sections.set([{ ...cp, _id: 'vide' }, cp]);
  selected.set('');
  expect(roster.initialClass()).toBe('vide');
  expect(roster.initialClass(true)).toBe('cp');
  selected.set('vide');
  expect(roster.initialClass(true)).toBe('vide');
});

it('refuse une classe hors affectation même si elle figure dans la réponse', () => {
  const { roster, selected, currentUser } = setup();
  selected.set('other');
  expect(roster.validClass('other')).toBe('');
  expect(roster.currentClass()).toBeUndefined();
  expect(roster.initialClass()).toBe('cp');
  currentUser.set(null);
  expect(roster.initialClass()).toBe('');
  expect(roster.validClass('cp')).toBe('');
});
