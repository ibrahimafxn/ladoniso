import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../core/auth/auth.service';
import { UnreadMessagesService } from '../../core/services/unread-messages.service';
import { NotificationsApiService } from '../../core/services/notifications-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { RoleUiService } from '../../core/services/role-ui.service';

@Component({
  selector: 'app-bottom-nav',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  template: `
    <nav class="bottom-nav" [attr.data-role-ui]="roleUi.audience()">
      @if (isParent()) {
        <a
          [routerLink]="prefix() + '/parent/dashboard'"
          routerLinkActive="bn-active" ariaCurrentWhenActive="page"
          class="bn-item"
        >
          <span class="bn-icon" aria-hidden="true">🏡</span
          ><span class="bn-label">{{ ts.t('bottomNav.accueil') }}</span>
        </a>
        <a [routerLink]="prefix() + '/bulletins'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item">
          <span class="bn-icon" aria-hidden="true">📄</span><span class="bn-label">{{ ts.t('nav.bulletin') }}</span>
        </a>
        <a
          [routerLink]="prefix() + '/parent/aide-maison'"
          routerLinkActive="bn-active" ariaCurrentWhenActive="page"
          class="bn-item"
        >
          <span class="bn-icon" aria-hidden="true">🎯</span><span class="bn-label">{{ ts.t('bottomNav.aide') }}</span>
        </a>
        <a
          [routerLink]="prefix() + '/messages'"
          routerLinkActive="bn-active" ariaCurrentWhenActive="page"
          class="bn-item bn-item--badge"
        >
          <span class="bn-icon" aria-hidden="true">✉️</span>
          @if (unreadCount() > 0) {
            <span class="bn-badge">{{ unreadCount() }}</span>
          }
          <span class="bn-label">{{ ts.t('bottomNav.messages') }}</span>
        </a>
        <a
          [routerLink]="prefix() + '/notifications'"
          routerLinkActive="bn-active" ariaCurrentWhenActive="page"
          class="bn-item bn-item--badge"
        >
          <span class="bn-icon" aria-hidden="true">🔔</span>
          @if (notifCount() > 0) {
            <span class="bn-badge">{{ notifCount() }}</span>
          }
          <span class="bn-label">{{ ts.t('bottomNav.notifs') }}</span>
        </a>
      } @else if (isSurveillant()) {
        <a [routerLink]="prefix() + '/surveillance'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item">
          <span class="bn-icon" aria-hidden="true">🏠</span><span class="bn-label">{{ ts.t('bottomNav.accueil') }}</span>
        </a>
        <a [routerLink]="prefix() + '/pointage'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item">
          <span class="bn-icon" aria-hidden="true">🚪</span><span class="bn-label">{{ ts.t('pointage.titre') }}</span>
        </a>
        <a [routerLink]="prefix() + '/eleves'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item">
          <span class="bn-icon" aria-hidden="true">👧</span
          ><span class="bn-label">{{ ts.t('bottomNav.eleves') }}</span>
        </a>
        <a [routerLink]="prefix() + '/notifications'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item bn-item--badge">
          <span class="bn-icon" aria-hidden="true">🚨</span><span class="bn-label">{{ ts.t('bottomNav.notifs') }}</span>
          @if (notifCount() > 0) {
            <span class="bn-badge">{{ notifCount() }}</span>
          }
        </a>
        <a [routerLink]="prefix() + '/messages'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item bn-item--badge">
          <span class="bn-icon" aria-hidden="true">✉️</span>
          @if (unreadCount() > 0) {
            <span class="bn-badge">{{ unreadCount() }}</span>
          }
          <span class="bn-label">{{ ts.t('bottomNav.messages') }}</span>
        </a>
      } @else if (isEnseignant()) {
        <a [routerLink]="prefix() + '/tableau-de-bord-enseignant'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item">
          <span class="bn-icon" aria-hidden="true">🏠</span><span class="bn-label">{{ ts.t('bottomNav.accueil') }}</span>
        </a>
        <a [routerLink]="prefix() + '/eleves'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item">
          <span class="bn-icon" aria-hidden="true">👧</span
          ><span class="bn-label">{{ ts.t('bottomNav.eleves') }}</span>
        </a>
        <a [routerLink]="prefix() + '/presences'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item">
          <span class="bn-icon" aria-hidden="true">✅</span
          ><span class="bn-label">{{ ts.t('bottomNav.presences') }}</span>
        </a>
        <a [routerLink]="prefix() + '/acquis'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item">
          <span class="bn-icon" aria-hidden="true">🎯</span
          ><span class="bn-label">{{ ts.t('bottomNav.acquis') }}</span>
        </a>
        <a [routerLink]="prefix() + '/messages'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item bn-item--badge">
          <span class="bn-icon" aria-hidden="true">✉️</span>
          @if (unreadCount() > 0) {
            <span class="bn-badge">{{ unreadCount() }}</span>
          }
          <span class="bn-label">{{ ts.t('bottomNav.messages') }}</span>
        </a>
      } @else {
        <a [routerLink]="prefix() + '/dashboard'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item">
          <span class="bn-icon" aria-hidden="true">📊</span
          ><span class="bn-label">{{ ts.t('bottomNav.tableau') }}</span>
        </a>
        <a [routerLink]="prefix() + '/eleves'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item">
          <span class="bn-icon" aria-hidden="true">👧</span
          ><span class="bn-label">{{ ts.t('bottomNav.eleves') }}</span>
        </a>
        <a [routerLink]="prefix() + '/presences'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item">
          <span class="bn-icon" aria-hidden="true">✅</span
          ><span class="bn-label">{{ ts.t('bottomNav.presences') }}</span>
        </a>
        <a [routerLink]="prefix() + '/messages'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item bn-item--badge">
          <span class="bn-icon" aria-hidden="true">✉️</span>
          @if (unreadCount() > 0) {
            <span class="bn-badge">{{ unreadCount() }}</span>
          }
          <span class="bn-label">{{ ts.t('bottomNav.messages') }}</span>
        </a>
        <a [routerLink]="prefix() + '/agenda'" routerLinkActive="bn-active" ariaCurrentWhenActive="page" class="bn-item">
          <span class="bn-icon" aria-hidden="true">📅</span
          ><span class="bn-label">{{ ts.t('bottomNav.agenda') }}</span>
        </a>
      }
    </nav>
  `,
})
export class BottomNavComponent {
  private auth = inject(AuthService);
  readonly prefix = computed(() => {
    const slug = this.auth.currentUser()?.ecoleSlug;
    return slug ? '/' + slug + '/logiciel' : '';
  });
  readonly roleUi = inject(RoleUiService);
  readonly ts = inject(TranslationService);
  readonly unreadCount = inject(UnreadMessagesService).count;
  readonly notifCount = inject(NotificationsApiService).unreadCount;

  isParent(): boolean {
    return this.roleUi.isParent();
  }
  isEnseignant(): boolean {
    return this.roleUi.isTeacher();
  }
  isSurveillant(): boolean {
    return (
      this.auth.hasRole('SURVEILLANT') &&
      !this.auth.hasRole('DIRECTEUR') &&
      !this.auth.hasRole('ADMIN')
    );
  }
}
