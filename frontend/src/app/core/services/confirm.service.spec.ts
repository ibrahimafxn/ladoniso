import { ConfirmService } from './confirm.service';

describe('ConfirmService', () => {
  let svc: ConfirmService;

  beforeEach(() => {
    svc = new ConfirmService();
  });

  it('résout vrai quand on accepte, et referme la modale', async () => {
    const reponse = svc.confirm({ title: 'Inscrire ?', message: 'Awa Diallo' });

    expect(svc.modal()?.title).toBe('Inscrire ?');
    svc.accept();

    await expect(reponse).resolves.toBe(true);
    expect(svc.modal()).toBeNull();
  });

  it('résout faux quand on annule', async () => {
    const reponse = svc.confirm({ title: 'Refuser ?', message: 'Awa Diallo' });
    svc.cancel();

    await expect(reponse).resolves.toBe(false);
    expect(svc.modal()).toBeNull();
  });

  it('ne laisse aucune promesse pendante si une seconde demande arrive', async () => {
    // Deux boutons cliqués coup sur coup : sans ce refus, la première
    // promesse n'était jamais résolue et son action restait en suspens —
    // un enregistrement qui ne part jamais, sans message ni erreur.
    const premiere = svc.confirm({ title: 'Première', message: '…' });
    const seconde = svc.confirm({ title: 'Seconde', message: '…' });

    await expect(premiere).resolves.toBe(false);
    expect(svc.modal()?.title).toBe('Seconde');

    svc.accept();
    await expect(seconde).resolves.toBe(true);
  });

  it('ne lève pas si on accepte sans modale ouverte', () => {
    expect(() => svc.accept()).not.toThrow();
    expect(() => svc.cancel()).not.toThrow();
  });
});
