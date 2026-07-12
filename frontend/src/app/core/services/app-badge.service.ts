import { Injectable, effect, inject } from '@angular/core';
import { NotificationsApiService } from './notifications-api.service';
import { UnreadMessagesService } from './unread-messages.service';

type BadgeNavigator = Navigator & {
  setAppBadge?: (contents?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

@Injectable({ providedIn: 'root' })
export class AppBadgeService {
  private readonly unreadMessages = inject(UnreadMessagesService);
  private readonly notifications = inject(NotificationsApiService);

  constructor() {
    effect(() => {
      const total = this.unreadMessages.count() + this.notifications.unreadCount();
      void this.apply(total);
    });
  }

  refresh(ecoleId: string): void {
    if (!ecoleId) {
      void this.clear();
      return;
    }
    this.unreadMessages.refresh(ecoleId);
    this.notifications.refresh(ecoleId);
  }

  async clear(): Promise<void> {
    this.unreadMessages.count.set(0);
    this.notifications.unreadCount.set(0);
    const nav = this.badgeNavigator();
    if (nav?.clearAppBadge) {
      await nav.clearAppBadge().catch(() => undefined);
    }
  }

  private async apply(total: number): Promise<void> {
    const nav = this.badgeNavigator();
    if (!nav?.setAppBadge || !nav.clearAppBadge) return;
    if (total > 0) {
      await nav.setAppBadge(total).catch(() => undefined);
    } else {
      await nav.clearAppBadge().catch(() => undefined);
    }
  }

  private badgeNavigator(): BadgeNavigator | null {
    if (typeof navigator === 'undefined') return null;
    return navigator as BadgeNavigator;
  }
}
