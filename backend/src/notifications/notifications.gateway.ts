import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { RealtimeSessions } from '../auth/realtime-sessions';
import { verifyWsAccessToken } from '../auth/ws-token.util';

const DEFAULT_ALLOWED_ORIGINS = 'http://localhost:4200';
const NATIVE_APP_ORIGINS = [
  'capacitor://localhost',
  'ionic://localhost',
  'http://localhost',
  'https://localhost',
];

function getAllowedOrigins(): string[] {
  const configuredOrigins = (
    process.env.ALLOWED_ORIGINS ?? DEFAULT_ALLOWED_ORIGINS
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return Array.from(new Set([...configuredOrigins, ...NATIVE_APP_ORIGINS]));
}

@WebSocketGateway({
  namespace: 'notifications',
  cors: {
    origin: getAllowedOrigins(),
    credentials: true,
  },
})
export class NotificationsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server!: Server;

  private readonly sessions: RealtimeSessions;

  constructor(
    private jwtService: JwtService,
    private config: ConfigService,
    private strategy: JwtStrategy,
  ) {
    this.sessions = new RealtimeSessions((token) =>
      verifyWsAccessToken(
        this.jwtService,
        this.config.getOrThrow<string>('JWT_SECRET'),
        this.strategy,
        token,
      ),
    );
  }

  async handleConnection(client: Socket): Promise<void> {
    await this.sessions.connect(
      client,
      (client.handshake.auth as Record<string, string>)?.token,
    );
  }

  handleDisconnect(client: Socket): void {
    this.sessions.remove(client);
  }

  onModuleDestroy(): void {
    this.sessions.close();
  }

  async notifyNewNotification(
    destinataireId: string,
    notification: unknown,
  ): Promise<void> {
    await this.sessions.emit(destinataireId, 'notification', notification);
  }

  async notifySettingsUpdated(
    destinataireId: string,
    settings: unknown,
  ): Promise<void> {
    await this.sessions.emit(destinataireId, 'settings_updated', settings);
  }
}
