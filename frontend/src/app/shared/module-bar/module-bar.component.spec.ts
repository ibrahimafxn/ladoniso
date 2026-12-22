import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslationService } from '../../core/services/translation.service';
import { ModuleBarComponent } from './module-bar.component';

describe('ModuleBarComponent', () => {
  function render(
    inputs: Record<string, string | boolean | string[] | Record<string, string>> = {},
  ) {
    TestBed.configureTestingModule({
      imports: [ModuleBarComponent],
      providers: [
        provideRouter([]),
        { provide: TranslationService, useValue: { t: () => 'Retour' } },
      ],
    });
    const fixture = TestBed.createComponent(ModuleBarComponent);
    fixture.componentRef.setInput('caption', 'Présences');
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    return fixture;
  }

  it('revient une seule fois dans l’historique par défaut', () => {
    const fixture = render();
    const historyBack = jest.spyOn(TestBed.inject(Location), 'back').mockImplementation(() => {});
    fixture.nativeElement.querySelector('button').click();
    expect(historyBack).toHaveBeenCalledTimes(1);
  });

  it('conserve le nom accessible du bouton compact et délègue le retour', () => {
    const fixture = render();
    const historyBack = jest.spyOn(TestBed.inject(Location), 'back');
    const back = jest.fn();
    fixture.componentInstance.back.subscribe(back);
    const button = fixture.nativeElement.querySelector('button');
    expect(button.getAttribute('aria-label')).toBe('Retour');
    button.click();
    expect(back).toHaveBeenCalledTimes(1);
    expect(historyBack).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('h1')).toBeNull();
  });

  it('préserve le chemin de l’école et le libellé de destination', () => {
    const fixture = render({ backLink: '/ecole-a/logiciel/eleves', backLabel: 'Élèves' });
    const link = fixture.nativeElement.querySelector('a');
    expect(link.getAttribute('href')).toBe('/ecole-a/logiciel/eleves');
    expect(link.getAttribute('aria-label')).toBe('Élèves');
  });

  it('conserve le niveau du dossier au retour des grilles tarifaires', () => {
    const fixture = render({
      backLink: ['/ecole/logiciel/inscriptions', 'dossier-1'],
      backQueryParams: { niveau: 'TPS' },
      backLabel: 'Revenir au dossier',
    });
    const link = fixture.nativeElement.querySelector('a');
    expect(link.getAttribute('href')).toBe('/ecole/logiciel/inscriptions/dossier-1?niveau=TPS');
    expect(link.getAttribute('aria-label')).toBe('Revenir au dossier');
  });

  it('affiche le titre principal sans retour sur une page d’accueil', () => {
    const fixture = render({ hideBack: true, primaryHeading: true });
    expect(fixture.nativeElement.querySelector('a, button')).toBeNull();
    expect(fixture.nativeElement.querySelector('h1').textContent).toBe('Présences');
  });
});
