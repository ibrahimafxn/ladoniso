import { Component, inject, OnInit } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { UnreadMessagesService } from '../../core/services/unread-messages.service';
import { NotificationsApiService } from '../../core/services/notifications-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { ParentDossierAccessService } from '../../core/services/parent-dossier-access.service';

@Component({
  selector: 'app-aurore-nav',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './aurore-nav.component.html',
  styleUrl: './aurore-nav.component.scss',
})
export class AuroreNavComponent implements OnInit {
  readonly ts = inject(TranslationService);
  readonly unreadMessages = inject(UnreadMessagesService).count;
  readonly unreadNotifs = inject(NotificationsApiService).unreadCount;
  readonly dossierAccess = inject(ParentDossierAccessService);

  ngOnInit(): void {
    this.dossierAccess.refresh().subscribe();
  }
}
