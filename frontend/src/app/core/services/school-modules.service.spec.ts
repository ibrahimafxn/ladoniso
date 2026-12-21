import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { SchoolModulesService } from './school-modules.service';

it('sépare les modules des écoles et ignore une réponse tardive de l’école précédente', () => {
  const currentUser = signal({ ecoleId: 'A' });
  TestBed.configureTestingModule({
    providers: [{ provide: AuthService, useValue: { currentUser } }],
  });
  const modules = TestBed.inject(SchoolModulesService);
  expect(modules.pointage()).toBe(false);
  modules.update('A', { _id: 'A', planningActif: false });
  expect(modules.pointage()).toBe(true);
  expect(modules.allows('/emploi-du-temps')).toBe(false);
  currentUser.set({ ecoleId: 'B' });
  expect(modules.pointage()).toBe(false);
  modules.update('B', { _id: 'B', pointageActif: false });
  modules.update('A', { _id: 'A' });
  expect(modules.planning()).toBe(true);
  expect(modules.allows('/pointage')).toBe(false);
  expect(modules.allows('/presences')).toBe(true);
  modules.update('B', null);
  expect(modules.planning()).toBe(false);
});
