import { TestBed } from '@angular/core/testing';
import { version } from '../../../../package.json';
import { FooterComponent } from './footer.component';

describe('FooterComponent — connexion passive', () => {
  it('affiche la version publiée à côté de la connexion', () => {
    const fixture = TestBed.createComponent(FooterComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.footer-version').textContent).toBe('v' + version);
  });

  it('ne télécharge aucun fichier et ne lance aucun polling pour mesurer le débit', () => {
    const previousFetch = globalThis.fetch;
    const fetch = jest.fn();
    globalThis.fetch = fetch;
    const interval = jest.spyOn(globalThis, 'setInterval');
    const footer = new FooterComponent();
    footer.ngOnInit();
    expect(footer.speed()).toBe('En ligne');
    expect(fetch).not.toHaveBeenCalled();
    expect(interval).not.toHaveBeenCalled();
    footer.ngOnDestroy();
    globalThis.fetch = previousFetch;
    interval.mockRestore();
  });

  it('écoute les changements de connexion et retire ses écouteurs à la destruction', () => {
    const footer = new FooterComponent();
    footer.ngOnInit();
    const online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    expect(footer.speed()).toBe('Hors ligne');
    expect(footer.speedBad()).toBe(true);
    footer.ngOnDestroy();
    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    expect(footer.speed()).toBe('Hors ligne');
    online.mockRestore();
  });
});
