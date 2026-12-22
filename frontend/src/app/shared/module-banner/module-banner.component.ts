import { Component, input } from '@angular/core';

/** Chaque bloc @if projeté doit avoir une seule racine pour conserver son emplacement. */
@Component({
  selector: 'header[dnModuleBanner]',
  standalone: true,
  host: {
    class: 'premium-page-header module-banner',
    '[attr.data-page-icon]': 'icon()',
  },
  template: `
    <div class="module-banner__copy"><ng-content /></div>
    <ng-content select=".module-banner__actions" />
    <ng-content select="[dnBannerFooter]" />
  `,
})
export class ModuleBannerComponent {
  readonly icon = input.required<string>({ alias: 'dnModuleBanner' });
}
