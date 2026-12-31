import { linkedParents } from '../eleves/student-scope';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { schoolUpdates } from '../common/school-updates';
import { Subscription } from 'rxjs';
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
  namespace: 'messages',
  cors: {
    origin: getAllowedOrigins(),
    credentials: true,
  },
})
export class MessagesGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server!: Server;

  private readonly sessions: RealtimeSessions;

  constructor(
    private jwtService: JwtService,
    private config: ConfigService,
    private strategy: JwtStrategy,
    @InjectModel(Eleve.name) private eleves?: Model<EleveDocument>,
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

  private updates?: Subscription;
  onModuleInit(): void {
    this.updates = schoolUpdates.subscribe((event) => {
      void this.actualiserFamilles(event).catch(() => undefined);
    });
  }

  private async actualiserFamilles(event: {
    ecoleId: string;
    eleves?: string[];
    sectionId?: string;
  }) {
    if (!this.eleves || (!event.eleves?.length && !event.sectionId)) return;
    const filtre = event.eleves?.length
      ? { _id: { $in: event.eleves } }
      : { sectionId: event.sectionId };
    const pupils = await this.eleves
      .find({ ecoleId: event.ecoleId, actif: true, ...filtre })
      .select('parentIds parentIdsRevoques')
      .lean()
      .exec();
    const parents = new Set(pupils.flatMap((p) => linkedParents(p).map(String)));
    await Promise.allSettled(
      [...parents].map((parent) =>
        this.sessions.emit(String(parent), 'school_update', {}),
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
    this.updates?.unsubscribe();
    this.sessions.close();
  }

  async notifyNewMessage(
    destinataireId: string,
    message: unknown,
  ): Promise<void> {
    await this.sessions.emit(destinataireId, 'new_message', message);
  }

  async notifyMessageRead(
    expediteurId: string,
    messageId: string,
  ): Promise<void> {
    await this.sessions.emit(expediteurId, 'message_read', { messageId });
  }
}
