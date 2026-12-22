import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ConfirmService } from '../../core/services/confirm.service';
import { InscriptionsApiService } from '../../core/services/inscriptions-api.service';
import { TransfertClasseComponent } from './transfert-classe.component';

describe('Transfert de classe', () => {
  function render() {
    const api = {
      historiqueTransferts: jest.fn().mockReturnValue(of([])),
      changerSection: jest
        .fn()
        .mockReturnValue(of({ sectionId: 'b', message: 'Transféré en CP B' })),
    };
    const confirm = jest.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [TransfertClasseComponent],
      providers: [
        { provide: InscriptionsApiService, useValue: api },
        { provide: ConfirmService, useValue: { confirm } },
      ],
    });
    const fixture = TestBed.createComponent(TransfertClasseComponent);
    const section = {
      _id: 'a',
      nom: 'CP A',
      ecoleId: 'ecole',
      anneeScol: '2026-2027',
      active: true,
    };
    fixture.componentRef.setInput('eleve', {
      _id: 'e',
      sectionId: 'a',
      prenom: 'Awa',
      nom: 'Test',
      ecoleId: 'ecole',
      actif: true,
    });
    fixture.componentRef.setInput('sections', [
      section,
      { ...section, _id: 'b', nom: 'CP B' },
      { ...section, _id: 'c', ecoleId: 'autre' },
      { ...section, _id: 'd', active: false },
      { ...section, _id: 'f', anneeScol: '2025-2026' },
    ]);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.ouvrir').click();
    fixture.detectChanges();
    return { fixture, api, confirm, comp: fixture.componentInstance };
  }

  it('filtre les destinations et affiche la trace après confirmation', async () => {
    const { fixture, comp, api, confirm } = render();
    const update = jest.fn();
    comp.transfere.subscribe(update);
    expect(comp.destinations().map((s) => s._id)).toEqual(['b']);
    const select = fixture.nativeElement.querySelector('select');
    select.value = 'b';
    select.dispatchEvent(new Event('change'));
    comp.motif.set('  Rééquilibrage  ');
    api.historiqueTransferts.mockReturnValue(
      of([
        {
          _id: 't',
          source: 'CP A',
          destination: 'CP B',
          auteur: 'Alice',
          date: '2026-12-22T11:00:00Z',
        },
      ]),
    );
    await comp.transferer();
    fixture.detectChanges();
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('CP A → CP B') }),
    );
    expect(api.changerSection).toHaveBeenCalledWith({
      eleveId: 'e',
      sourceId: 'a',
      nouvelleSectionId: 'b',
      motif: 'Rééquilibrage',
    });
    expect(update).toHaveBeenCalledWith('b');
    expect(fixture.nativeElement.querySelector('li').textContent).toContain('Alice');
    expect(comp.cible()).toBe('');
  });

  it('préserve la sélection lors d’une annulation ou d’une classe complète', async () => {
    const { comp, api, confirm } = render();
    comp.cible.set('b');
    confirm.mockResolvedValueOnce(false);
    await comp.transferer();
    expect(api.changerSection).not.toHaveBeenCalled();
    api.changerSection.mockReturnValue(
      throwError(() => ({ error: { message: 'Classe complète' } })),
    );
    await comp.transferer();
    expect(comp.erreur()).toBe('Classe complète');
    expect(comp.cible()).toBe('b');
    expect(comp.occupe()).toBe(false);
  });
});
