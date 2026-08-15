import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { UnreadMessagesService } from '../../core/services/unread-messages.service';
import { NotificationsApiService } from '../../core/services/notifications-api.service';
import { TranslationService } from '../../core/services/translation.service';

@Component({
  selector: 'app-aurore-nav',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './aurore-nav.component.html',
  styleUrl: './aurore-nav.component.scss',
})
export class AuroreNavComponent {
  readonly ts = inject(TranslationService);
  readonly unreadMessages = inject(UnreadMessagesService).count;
  readonly unreadNotifs = inject(NotificationsApiService).unreadCount;
}
