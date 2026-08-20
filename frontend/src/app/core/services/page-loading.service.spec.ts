import { TestBed } from '@angular/core/testing';
import { effect } from '@angular/core';
import { PageLoadingService } from './page-loading.service';

describe('PageLoadingService', () => {
  let service: PageLoadingService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(PageLoadingService);
  });

  afterEach(() => {
    // Le cycle laisse un intervalle et des minuteries derrière lui.
    service.start()();
  });

  it('compte les requêtes en vol', () => {
    const fin1 = service.start();
    const fin2 = service.start();
    expect(service.activeCount()).toBe(2);
    fin1();
    expect(service.activeCount()).toBe(1);
    fin2();
    expect(service.activeCount()).toBe(0);
  });

  it('ignore une fermeture rejouée', () => {
    const fin = service.start();
    fin();
    fin();
    expect(service.activeCount()).toBe(0);
  });

  /**
   * La régression qui tuait l'onglet.
   *
   * `loadingInterceptor` appelle `start()` au moment où la requête part, donc
   * dans le contexte de qui l'a déclenchée. Quand c'était un `effect()`, le
   * compteur lu par `start()` devenait une dépendance de cet effet, que
   * l'incrément de la ligne suivante faisait aussitôt changer : l'effet se
   * relançait, repartait en requête, relisait le compteur. Rien en console,
   * et le processus de rendu y passait en une quinzaine de secondes.
   *
   * Le garde-fou à 50 passages n'est pas une tolérance : sans lui, ce test ne
   * finirait pas.
   */
  it('ne rend pas son compteur dépendant de qui déclenche la requête', () => {
    let passages = 0;

    TestBed.runInInjectionContext(() => {
      effect(() => {
        passages += 1;
        if (passages <= 50) service.start();
      });
    });
    TestBed.tick();

    expect(passages).toBe(1);
  });
});
