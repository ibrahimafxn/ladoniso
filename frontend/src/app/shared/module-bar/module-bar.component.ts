import { Location } from '@angular/common';
import { Component, EventEmitter, inject, input, Output } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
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
          <a
            class="np-appbar__back"
            [routerLink]="link"
            [queryParams]="backQueryParams()"
            [attr.aria-label]="backText()"
            data-button-action-ignore
            >{{ backText() }}</a
          >
        } @else {
          <button
            type="button"
            class="np-appbar__back"
            [attr.aria-label]="backText()"
            data-button-action-ignore
            (click)="navigateBack()"
          >
            {{ backText() }}
          </button>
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
  readonly backLink = input<string | string[]>();
  readonly backQueryParams = input<Params | null>(null);
  readonly backLabel = input<string>();
  readonly primaryHeading = input(false);
  readonly hideBack = input(false);
  private readonly location = inject(Location);
  @Output() readonly back = new EventEmitter<void>();

  navigateBack(): void {
    // Une page peut intercepter le retour pour restaurer sa liste.
    if (this.back.observed) this.back.emit();
    else this.location.back();
  }

  backText(): string {
    return this.backLabel() || this.ts.t('common.back');
  }
}
