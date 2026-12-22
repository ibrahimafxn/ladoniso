import { runInThisContext } from 'node:vm';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService } from '../../core/services/eleves-api.service';
import { AideMaisonApiService } from '../../core/services/aide-maison-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';
import { ParentAideMaisonComponent } from '../parent-aide-maison/parent-aide-maison.component';
import { StaffAideMaisonComponent } from './staff-aide-maison.component';

globalThis.structuredClone ??= runInThisContext('structuredClone');

describe('Bandeau Aide à la maison', () => {
  const api = {
    listGuides: jest.fn(() => of([])),
    listRecommendations: () => of([]),
    getForParent: jest.fn(() => of([])),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [StaffAideMaisonComponent, ParentAideMaisonComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { currentUser: () => ({ ecoleId: 'test' }), hasRole: () => false },
        },
        { provide: TranslationService, useValue: translationStub() },
        { provide: AideMaisonApiService, useValue: api },
        {
          provide: ElevesApiService,
          useValue: {
            getEleves: () =>
              of([
                { _id: 'a', prenom: 'Aya', nom: 'K.' },
                { _id: 'b', prenom: 'Ali', nom: 'T.' },
              ]),
          },
        },
      ],
    });
  });

  function banner(root: HTMLElement) {
    const bar = root.querySelector('header[dnModuleBar]')!;
    const hero = root.querySelector('header[dnModuleBar] + .premium-page-header.module-banner')!;
    expect(bar.querySelector('.np-appbar__back')).not.toBeNull();
    expect(bar.querySelector('h1')?.textContent).toBe('Activités à la maison');
    expect(hero.querySelector('h2')?.textContent).not.toBe(bar.querySelector('h1')?.textContent);
    return hero;
  }

  it('conserve l’actualisation pour le personnel', () => {
    const fixture = TestBed.createComponent(StaffAideMaisonComponent);
    fixture.detectChanges();
    const hero = banner(fixture.nativeElement);
    hero.querySelector('button')!.click();
    expect(api.listGuides).toHaveBeenCalledTimes(2);
  });

  it('adapte le titre à l’enfant choisi par le parent', async () => {
    const fixture = TestBed.createComponent(ParentAideMaisonComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const hero = banner(fixture.nativeElement);
    expect(hero.querySelector('h2')?.textContent).toContain('Aya');
    const select = hero.querySelector('select')!;
    select.value = 'b';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(hero.querySelector('h2')?.textContent).toContain('Ali');
    expect(api.getForParent).toHaveBeenLastCalledWith('b');
  });
});
