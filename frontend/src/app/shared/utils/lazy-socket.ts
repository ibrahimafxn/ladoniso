import type { Socket } from 'socket.io-client';

const DEFAULT_SOCKET_OPTIONS = {
  transports: ['websocket'],
  reconnection: true,
  reconnectionDelay: 2000,
  reconnectionAttempts: 5,
};

export function websocketBaseUrl(apiUrl: string): string {
  return apiUrl.replace(/\/api\/v\d+\/?$/, '');
}

async function openSocket(namespaceUrl: string, token: string): Promise<Socket> {
  const { io } = await import('socket.io-client');
  return io(namespaceUrl, {
    ...DEFAULT_SOCKET_OPTIONS,
    auth: { token },
  });
}

export interface LazySocketConnectionConfig {
  namespaceUrl: string;
  tokenProvider: () => string | null;
  logTag: string;
}

export class LazySocketConnection {
  private socket: Socket | null = null;
  private connecting = false;
  private connectionAttempt = 0;
  private activeToken: string | null = null;

  constructor(private readonly config: LazySocketConnectionConfig) {}

  connect(registerHandlers: (socket: Socket) => void): void {
    const token = this.config.tokenProvider();
    if (!token) return;

    // Un refresh JWT change le jeton sans changer l'identité. Garder la
    // socket ouverte avec l'ancien jeton la laisserait vivre au-delà de sa
    // session d'authentification. Même `connect()` devient donc sensible au
    // changement de token et force une ré-authentification serveur.
    if (
      (this.socket?.connected || this.connecting) &&
      this.activeToken === token
    ) {
      return;
    }

    if (this.socket || this.connecting) this.disconnect();
    this.openNew(token, registerHandlers);
  }

  /**
   * Force la déconnexion puis une nouvelle connexion, même si le
   * socket est déjà connecté. Indispensable lors d'un changement
   * d'identité (impersonation, login d'un autre utilisateur) pour
   * que le serveur ré-authentifie et place le client dans la bonne room.
   */
  reconnect(registerHandlers: (socket: Socket) => void): void {
    const token = this.config.tokenProvider();
    this.disconnect();
    if (!token) return;
    this.openNew(token, registerHandlers);
  }

  disconnect(): void {
    this.connectionAttempt++;
    this.connecting = false;
    this.activeToken = null;
    this.socket?.disconnect();
    this.socket = null;
  }

  private openNew(
    token: string,
    registerHandlers: (socket: Socket) => void,
  ): void {
    this.socket?.disconnect();
    this.socket = null;

    const attempt = ++this.connectionAttempt;
    this.connecting = true;
    this.activeToken = token;
    void this.open(token, attempt, registerHandlers)
      .catch((error) => {
        console.warn(
          `[${this.config.logTag}] WebSocket connection failed`,
          error,
        );
      })
      .finally(() => {
        if (this.connectionAttempt === attempt) this.connecting = false;
      });
  }

  get connected(): boolean {
    return this.socket?.connected ?? false;
  }

  private async open(
    token: string,
    attempt: number,
    registerHandlers: (socket: Socket) => void,
  ): Promise<void> {
    const socket = await openSocket(this.config.namespaceUrl, token);
    if (this.connectionAttempt !== attempt) {
      socket.disconnect();
      return;
    }

    this.socket = socket;
    registerHandlers(socket);
  }
}
