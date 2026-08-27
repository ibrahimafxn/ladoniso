import { Injectable, OnDestroy, inject } from '@angular/core';
import { Subject } from 'rxjs';
import { TokenStorageService } from '../auth/token-storage.service';
import { environment } from '../../../environments/environment';
import type { AppNotification, NotificationSettings } from './notifications-api.service';
import { LazySocketConnection, websocketBaseUrl } from '../../shared/utils/lazy-socket';

@Injectable({ providedIn: 'root' })
export class NotificationsRealtimeService implements OnDestroy {
  private tokenStorage = inject(TokenStorageService);
  private socketConnection = new LazySocketConnection({
    namespaceUrl: `${websocketBaseUrl(environment.apiUrl)}/notifications`,
    tokenProvider: () => this.tokenStorage.getAccessToken(),
    logTag: 'NotificationsRealtimeService',
  });

  readonly notification$ = new Subject<AppNotification>();
  readonly settingsUpdated$ = new Subject<NotificationSettings>();

  connect(): void {
    this.socketConnection.connect((socket) => {
      this.registerHandlers(socket);
    });
  }

  reconnect(): void {
    this.socketConnection.reconnect((socket) => {
      this.registerHandlers(socket);
    });
  }

  disconnect(): void {
    this.socketConnection.disconnect();
  }

  private registerHandlers(socket: import('socket.io-client').Socket): void {
    socket.on('notification', (notification: AppNotification) => {
      this.notification$.next(notification);
    });
    socket.on('settings_updated', (settings: NotificationSettings) => {
      this.settingsUpdated$.next(settings);
    });
  }

  get connected(): boolean {
    return this.socketConnection.connected;
  }

  ngOnDestroy(): void {
    this.disconnect();
  }
}
