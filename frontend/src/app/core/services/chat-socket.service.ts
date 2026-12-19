import { schoolUpdate } from '../../shared/utils/school-updates';
import { Injectable, inject, OnDestroy } from '@angular/core';
import { Subject } from 'rxjs';
import { TokenStorageService } from '../auth/token-storage.service';
import { environment } from '../../../environments/environment';
import { LazySocketConnection, websocketBaseUrl } from '../../shared/utils/lazy-socket';

export interface SocketNewMessage {
  _id: string;
  sujet: string;
  corps: string;
  type?: 'texte' | 'vocal';
  audioUrl?: string | null;
  audioMimeType?: string | null;
  audioDurationSeconds?: number | null;
  audioSizeBytes?: number | null;
  expediteurId: string;
  expediteurEmail?: string;
  expediteurRole?: string;
  destinataireId: string;
  lu: boolean;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class ChatSocketService implements OnDestroy {
  private tokenStorage = inject(TokenStorageService);
  private socketConnection = new LazySocketConnection({
    namespaceUrl: `${websocketBaseUrl(environment.apiUrl)}/messages`,
    tokenProvider: () => this.tokenStorage.getAccessToken(),
    logTag: 'ChatSocketService',
  });

  readonly newMessage$ = new Subject<SocketNewMessage>();
  readonly messageRead$ = new Subject<{ messageId: string }>();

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
    socket.on('school_update', () => schoolUpdate.next());
    socket.on('new_message', (msg: SocketNewMessage) => {
      this.newMessage$.next(msg);
    });
    socket.on('message_read', (data: { messageId: string }) => {
      this.messageRead$.next(data);
    });
  }

  get connected(): boolean {
    return this.socketConnection.connected;
  }

  ngOnDestroy(): void {
    this.disconnect();
  }
}
