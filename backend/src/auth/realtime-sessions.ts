import { Socket } from 'socket.io';
import type { JwtPayload } from './strategies/jwt.strategy';

/** Aucun broadcast de données personnelles sans revalider chaque destinataire. */
export class RealtimeSessions {
  private readonly clients = new Map<
    Socket,
    { token: string; userId: string; timer?: ReturnType<typeof setTimeout> }
  >();

  constructor(
    private readonly validate: (
      token: string | undefined,
    ) => Promise<JwtPayload | null>,
  ) {}

  async connect(client: Socket, token: string | undefined): Promise<void> {
    this.remove(client);
    const payload = await this.validate(token);
    if (!payload || !token || client.connected === false) {
      client.disconnect(true);
      return;
    }
    await client.join(`user:${payload.sub}`);
    if (client.disconnected) return;
    const timer = payload.exp
      ? setTimeout(
          () => {
            this.remove(client);
            client.disconnect(true);
          },
          Math.max(0, payload.exp * 1000 - Date.now()),
        )
      : undefined;
    timer?.unref?.();
    this.clients.set(client, { token, userId: payload.sub, timer });
  }

  remove(client: Socket): void {
    const session = this.clients.get(client);
    if (session?.timer) clearTimeout(session.timer);
    this.clients.delete(client);
  }

  async emit(userId: string, event: string, data: unknown): Promise<void> {
    await Promise.all(
      [...this.clients]
        .filter(([, session]) => session.userId === userId)
        .map(async ([client, session]) => {
          try {
            const payload = await this.validate(session.token);
            if (!this.clients.has(client)) return;
            if (!payload || payload.sub !== userId) {
              this.remove(client);
              client.disconnect(true);
              return;
            }
            client.emit(event, data);
          } catch {
            this.remove(client);
            client.disconnect(true);
          }
        }),
    );
  }

  close(): void {
    for (const client of this.clients.keys()) {
      this.remove(client);
      client.disconnect(true);
    }
  }
}
