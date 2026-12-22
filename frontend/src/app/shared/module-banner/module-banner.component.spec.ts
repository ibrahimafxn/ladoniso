import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ModuleBannerComponent } from './module-banner.component';

@Component({
  standalone: true,
  imports: [ModuleBannerComponent],
  template: `
    <header dnModuleBanner="🗓️">
      <h2 aria-live="polite">Semaine en cours</h2>
      @if (allowed()) {
        <div class="module-banner__actions">
          <button type="button" (click)="add()">Ajouter</button>
        </div>
      }
      @if (allowed()) {
        <div dnBannerFooter>Historique</div>
      }
    </header>
  `,
})
class BannerHost {
  readonly allowed = signal(false);
  readonly add = jest.fn();
}

describe('ModuleBannerComponent', () => {
  it('conserve le contexte sans réserver de colonne aux actions absentes', () => {
    const fixture = TestBed.createComponent(BannerHost);
    fixture.detectChanges();
    const header: HTMLElement = fixture.nativeElement.querySelector('header');
    expect(header.matches('.premium-page-header.module-banner[data-page-icon="🗓️"]')).toBe(true);
    expect(header.querySelector('.module-banner__copy > h2')?.textContent).toBe('Semaine en cours');
    expect(header.querySelector('.module-banner__actions, [dnBannerFooter]')).toBeNull();

    fixture.componentInstance.allowed.set(true);
    fixture.detectChanges();
    const button = header.querySelector<HTMLButtonElement>(':scope > .module-banner__actions > button');
    button!.click();
    expect(fixture.componentInstance.add).toHaveBeenCalledTimes(1);
    expect(header.querySelector(':scope > [dnBannerFooter]')?.textContent).toBe('Historique');
  });
});
