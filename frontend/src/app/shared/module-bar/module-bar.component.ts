import { Component, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslationService } from '../../core/services/translation.service';

/** La page conserve sa destination et ses actions. La barre gère la présentation. */
@Component({
  selector: 'header[dnModuleBar]',
  standalone: true,
  imports: [RouterLink],
  host: { class: 'np-appbar no-print' },
  template: `
    <div class="np-appbar__row">
      @if (!hideBack()) {
        @if (backLink(); as link) {
          <a class="np-appbar__back" [routerLink]="link" [attr.aria-label]="backText()"
            data-button-action-ignore>{{ backText() }}</a>
        } @else {
          <button type="button" class="np-appbar__back" [attr.aria-label]="backText()"
            data-button-action-ignore (click)="back.emit()">{{ backText() }}</button>
        }
      }
      @if (primaryHeading()) {
        <h1 class="np-appbar__title">{{ caption() }}</h1>
      } @else {
        <span class="np-appbar__title">{{ caption() }}</span>
      }
      <ng-content />
    </div>
  `,
})
export class ModuleBarComponent {
  private readonly ts = inject(TranslationService);
  readonly caption = input.required<string>();
  readonly backLink = input<string>();
  readonly backLabel = input<string>();
  readonly primaryHeading = input(false);
  readonly hideBack = input(false);
  readonly back = output<void>();

  backText(): string {
    return this.backLabel() || this.ts.t('common.back');
  }
}
