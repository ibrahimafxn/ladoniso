import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService } from '../../core/services/eleves-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { CahierComponent } from './cahier.component';

describe('Cahier — navigation commune', () => {
  it.each([
    ['PARENT', 'Enfant'],
    ['ENSEIGNANT', 'Classe'],
  ])('conserve le titre et les accès pour %s', (role, label) => {
    TestBed.configureTestingModule({
      imports: [CahierComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: AuthService,
          useValue: {
            currentUser: () => ({ ecoleId: 'ecole' }),
            hasRole: (value: string) => value === role,
          },
        },
        { provide: ElevesApiService, useValue: { getEleves: () => NEVER } },
        { provide: TranslationService, useValue: { t: () => 'Retour' } },
      ],
    });
    const back = jest.spyOn(TestBed.inject(Location), 'back').mockImplementation(() => {});
    const fixture = TestBed.createComponent(CahierComponent);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const bar = root.querySelector('[data-module-page] > header[dnModuleBar]')!;
    expect(root.querySelectorAll('h1')).toHaveLength(1);
    expect(bar.querySelector('h1.np-appbar__title')?.textContent).toBe('Cours et devoirs');
    const banner = root.querySelector('header[dnModuleBar] + .premium-page-header.module-banner')!;
    expect(banner.querySelector('h2')?.textContent).toBe('Cahier de textes');
    expect(banner.querySelector('a')?.getAttribute('href')).toBe('/emploi-du-temps');
    expect(banner.querySelector('label')?.textContent).toContain(label);
    expect(banner.querySelectorAll('select')).toHaveLength(1);
    bar.querySelector<HTMLButtonElement>('button.np-appbar__back')!.click();
    expect(back).toHaveBeenCalledTimes(1);
  });
});
