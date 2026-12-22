import { A11yModule } from '@angular/cdk/a11y';
import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { ConfirmService } from '../../core/services/confirm.service';
import { ActionButtonDirective } from '../action-button/action-button.directive';

@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  imports: [A11yModule, ActionButtonDirective],
  templateUrl: './confirm-modal.component.html',
  host: { '(document:keydown.escape)': 'surEchap()' },
})
export class ConfirmModalComponent {
  readonly svc = inject(ConfirmService);

  private readonly boutonConfirmer = viewChild<ElementRef<HTMLButtonElement>>('confirmer');

  constructor() {
    /*
     * Le clavier suit la modale.
     *
     * Sans ce focus, la tabulation reste sur le bouton qui a ouvert la
     * demande : on répond à une question qu'on n'a pas lue, et un lecteur
     * d'écran n'annonce rien. On vise le bouton de confirmation, que la
     * touche Échap annule de toute façon.
     */
    effect(() => {
      if (!this.svc.modal()) return;
      queueMicrotask(() => this.boutonConfirmer()?.nativeElement.focus());
    });
  }

  surEchap(): void {
    if (this.svc.modal()) this.svc.cancel();
  }
}
