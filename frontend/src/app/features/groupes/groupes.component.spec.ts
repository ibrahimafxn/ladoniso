import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ConfirmService } from '../../core/services/confirm.service';
import { TranslationService } from '../../core/services/translation.service';
import { GroupesComponent } from './groupes.component';

describe('Élèves et groupes', () => {
  const put = jest.fn();
  const confirm = jest.fn();
  const eleves = [
    'Alice',
    'Bintou',
    'Camille',
    'David',
    'Emma',
    'Fatou',
    'Gabriel',
    'Hélène',
    'Idriss',
    'Jules',
    'Lina',
    'Moussa',
  ].map((prenom, i) => ({ _id: String(i), prenom }));
  function ouvrir() {
    const anneeScol = '2026-2027';
    const get = jest
      .fn()
      .mockReturnValueOnce(
        of({
          anneeScol,
          classes: [
            { _id: 'a', nom: '3e année A' },
            { _id: 'b', nom: '3e année B', demo: true, effectif: 0 },
          ],
        }),
      )
      .mockReturnValue(
        of({
          anneeScol,
          revision: 1,
          eleves,
          groupes: [
            { nom: 'Groupe bleu', type: 'fixe', membres: ['0', '2', '4'] },
            { nom: 'Groupe soleil', type: 'fixe', membres: ['1', '3'] },
            { nom: 'Lecture', type: 'besoin', membres: ['0', '1'] },
            { nom: 'Calcul', type: 'besoin', membres: ['1', '2'] },
          ],
        }),
      );
    TestBed.configureTestingModule({
      imports: [GroupesComponent],
      providers: [
        provideRouter([]),
        { provide: HttpClient, useValue: { get, put } },
        { provide: ConfirmService, useValue: { confirm } },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
      ],
    });
    const fixture = TestBed.createComponent(GroupesComponent);
    fixture.detectChanges();
    return { fixture, page: fixture.componentInstance };
  }
  it('affiche les effectifs et conserve la classe de démonstration vide dans le choix', () => {
    const { fixture } = ouvrir();
    const options = fixture.nativeElement.querySelectorAll('.hero option');
    expect(options).toHaveLength(2);
    expect(options[0].textContent).toContain('3e année A — 12 élèves');
    expect(options[1].textContent).toContain('3e année B · Démo — 0 élèves');
  });
  it('équilibre les groupes sans déplacer les élèves déjà répartis', async () => {
    const { fixture, page } = ouvrir();
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.auto').click();
    expect(page.fixes().map((g) => g.membres.length)).toEqual([6, 6]);
    expect(page.fixes()[0].membres).toEqual(expect.arrayContaining(['0', '2', '4']));
    expect(page.restants()).toHaveLength(0);
    page.affecter('0', 1);
    expect(page.fixes()[0].membres).not.toContain('0');
    expect(page.fixes()[1].membres).toContain('0');
    expect(page.besoins().every((g) => g.membres.includes('1'))).toBe(true);
    page.basculer('1', 2);
    expect(page.besoins()[0].membres).not.toContain('1');
    expect(page.besoins()[1].membres).toContain('1');
    put.mockReturnValueOnce(of({ revision: 2 }));
    page.sauver();
    expect(put).toHaveBeenCalledWith(
      expect.stringContaining('/groupes/a'),
      expect.objectContaining({ revision: 1, groupes: page.groupes() }),
    );
    expect(page.modifie()).toBe(false);
  });
  it('ajoute un atelier, filtre et garde les modifications en cas de conflit', async () => {
    const { fixture, page } = ouvrir();
    const champ = fixture.nativeElement.querySelectorAll('.ajout input')[1];
    champ.value = 'Musique';
    fixture.nativeElement.querySelectorAll('.ajout button')[1].click();
    expect(page.besoins()).toHaveLength(3);
    page.filtre.set(-2);
    expect(page.visibles()).toHaveLength(7);
    page.recherche.set('Lina');
    expect(page.visibles().map((e) => e.prenom)).toEqual(['Lina']);
    put.mockReturnValueOnce(throwError(() => ({ status: 409 })));
    page.sauver();
    expect(page.conflit()).toBe(true);
    expect(page.modifie()).toBe(true);
    confirm.mockResolvedValueOnce(false);
    expect(await page.peutQuitter()).toBe(false);
  });
});
