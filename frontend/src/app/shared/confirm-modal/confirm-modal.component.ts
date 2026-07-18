import { Component, inject } from '@angular/core';
import { ConfirmService } from '../../core/services/confirm.service';
import { ActionButtonDirective } from '../action-button/action-button.directive';

@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  imports: [ActionButtonDirective],
  templateUrl: './confirm-modal.component.html',
})
export class ConfirmModalComponent {
  readonly svc = inject(ConfirmService);
}
