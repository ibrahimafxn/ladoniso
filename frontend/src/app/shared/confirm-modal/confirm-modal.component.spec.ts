import { TestBed } from '@angular/core/testing';
import { ConfirmModalComponent } from './confirm-modal.component';
import { ConfirmService } from '../../core/services/confirm.service';

describe('ConfirmModalComponent', () => {
  let svc: ConfirmService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ConfirmModalComponent],
    }).compileComponents();
    svc = TestBed.inject(ConfirmService);
  });

  function monter() {
    const fixture = TestBed.createComponent(ConfirmModalComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('n’affiche rien tant qu’aucune question n’est posée', () => {
    const fixture = monter();

    expect(fixture.nativeElement.querySelector('.modal-dialog')).toBeNull();
  });

  it('affiche la question et ses conséquences', async () => {
    const fixture = monter();
    void svc.confirm({
      title: 'Inscrire Awa ?',
      message: 'Dossier INS-2026-00042.',
      details: ['La fiche élève est créée.', 'Un courriel part à la famille.'],
      confirmLabel: 'Inscrire l’enfant',
    });
    fixture.detectChanges();

    const texte = fixture.nativeElement.textContent as string;
    expect(texte).toContain('Inscrire Awa ?');
    expect(texte).toContain('La fiche élève est créée.');
    expect(texte).toContain('Un courriel part à la famille.');
    expect(
      fixture.nativeElement.querySelectorAll('.modal-consequences li'),
    ).toHaveLength(2);
  });

  it('annule sur la touche Échap', async () => {
    const fixture = monter();
    const reponse = svc.confirm({ title: 'Refuser ?', message: '…' });
    fixture.detectChanges();

    // La sortie clavier doit exister : une modale qu'on ne peut fermer
    // qu'à la souris piège la direction sur un téléphone.
    fixture.componentInstance.surEchap();

    await expect(reponse).resolves.toBe(false);
  });

  it('donne le clavier au bouton de confirmation', async () => {
    const fixture = monter();
    void svc.confirm({ title: 'Enregistrer ?', message: '…' });
    fixture.detectChanges();
    await new Promise((r) => queueMicrotask(() => r(null)));

    const confirmer = fixture.nativeElement.querySelector(
      '.modal-footer button:last-child',
    ) as HTMLButtonElement;
    expect(document.activeElement).toBe(confirmer);
  });
});
