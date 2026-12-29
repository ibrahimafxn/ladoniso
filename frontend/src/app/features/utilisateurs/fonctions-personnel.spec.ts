import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { UtilisateursComponent } from './utilisateurs.component';
import { AuthService } from '../../core/auth/auth.service';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { UtilisateursApiService } from '../../core/services/utilisateurs-api.service';

describe('Fonctions du personnel par école', () => {
  const update = jest.fn((_id: string, _dto: object) => of({ _id: 'u', fonctionPersonnel: 'CUISINE' }));
  const school = jest.fn();
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [UtilisateursComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser: () => ({ ecoleId: 'a' }), hasRole: (r: string) => r === 'DIRECTEUR' } },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
        { provide: SchoolsApiService, useValue: { getMonEcole: school } },
        { provide: UtilisateursApiService, useValue: { update, list: () => of([
          { _id: 'u', email: 'test@example.test', roles: ['GESTIONNAIRE_CANTINE'], fonctionPersonnel: 'RESPONSABLE_CANTINE' },
          { _id: 'v', email: 'autre@example.test', roles: ['ENSEIGNANT'] },
        ]) } },
      ],
    });
  });
  const fonctionsPersonnel = [
    { code: 'CUISINE', libelle: 'Cuisinière', groupe: 'Cantine' },
    { code: 'RESPONSABLE_CANTINE', libelle: 'Responsable cantine', groupe: 'Cantine' },
  ];
  it('filtre et modifie le poste sans réécrire les droits', async () => {
    school.mockReturnValue(of({ _id: 'a', fonctionsPersonnel }));
    const fixture = TestBed.createComponent(UtilisateursComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.filtreFonction.set('RESPONSABLE_CANTINE');
    expect(page.filteredUsers().map(u => u._id)).toEqual(['u']);
    page.startEdit(page.filteredUsers()[0]);
    fixture.detectChanges();
    expect(page.formRole()).toBe('GESTIONNAIRE_CANTINE');
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('.user-card .poste select');
    expect(select.value).toBe('RESPONSABLE_CANTINE');
    select.value = 'CUISINE';
    select.dispatchEvent(new Event('change'));
    await page.saveEdit();
    expect(update.mock.calls[0]).toEqual(['u', expect.objectContaining({ fonctionPersonnel: 'CUISINE' })]);
    expect(update.mock.calls[0]?.[1]).not.toHaveProperty('roles');
    expect(page.filteredUsers()).toHaveLength(0);
  });
  it('ignore le catalogue d’une autre école', () => {
    school.mockReturnValue(of({ _id: 'b', fonctionsPersonnel }));
    const fixture = TestBed.createComponent(UtilisateursComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.fonctions()).toEqual([]);
  });
});
