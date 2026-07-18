import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { TokenBlocklistService } from '../auth/token-blocklist.service';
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

  constructor(
    private jwtService: JwtService,
    private config: ConfigService,
    private blocklist: TokenBlocklistService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    // Le temps réel n'a PAS de guard HTTP : on applique ici exactement les
    // mêmes règles que JwtStrategy (jeton d'accès uniquement + blocklist),
    // sans quoi un refresh token ou un jeton révoqué ouvrirait le flux.
    const payload = await verifyWsAccessToken(
      this.jwtService,
      this.config.getOrThrow<string>('JWT_SECRET'),
      this.blocklist,
      (client.handshake.auth as Record<string, string>)?.token,
    );

    if (!payload) {
      client.disconnect();
      return;
    }

    await client.join(`user:${payload.sub}`);
  }

  handleDisconnect(_client: Socket): void {
    // socket.io nettoie les rooms automatiquement
  }

  notifyNewNotification(destinataireId: string, notification: unknown): void {
    this.server
      ?.to(`user:${destinataireId}`)
      .emit('notification', notification);
  }

  notifySettingsUpdated(destinataireId: string, settings: unknown): void {
    this.server
      ?.to(`user:${destinataireId}`)
      .emit('settings_updated', settings);
  }
}
