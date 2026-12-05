import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { Socket } from 'socket.io';
import type { AuthUser } from '../common/context';
import { AppError } from '../common/errors';
import { isValidId } from '../common/ids';
import type { ProjectAccess } from '../modules/projects/project-access';
import type { AccessTokenService } from '../modules/auth/access-token-service';
import { rooms } from './emitter';
import type { RealtimeEmitter } from './emitter';

interface JoinAck {
  ok: boolean;
  code?: string;
}

/**
 * Socket.IO transport. A connection must present a valid access token in the handshake; it is placed in
 * its personal and organization rooms, and may join a project room only if the same access policy that
 * guards the REST API allows it. The connection is closed when the token expires, so a client must
 * reconnect with a fresh one (a revoked user cannot stay connected forever).
 */
export class SocketGateway implements RealtimeEmitter {
  private io?: Server;

  constructor(
    private readonly tokens: AccessTokenService,
    private readonly access: ProjectAccess,
    private readonly allowedOrigins: string[],
  ) {}

  attach(httpServer: HttpServer): Server {
    this.io = new Server(httpServer, { cors: { origin: this.allowedOrigins } });
    this.io.use((socket, next) => this.authenticate(socket, next));
    this.io.on('connection', (socket) => this.onConnection(socket));
    return this.io;
  }

  toRoom(room: string, event: string, data: unknown): void {
    this.io?.to(room).emit(event, data);
  }

  async close(): Promise<void> {
    await this.io?.close();
  }

  private authenticate(socket: Socket, next: (error?: Error) => void) {
    try {
      const token = (socket.handshake.auth as { token?: unknown })?.token;
      if (typeof token !== 'string' || token.length === 0) throw new Error('UNAUTHORIZED');
      const { user, expiresAt } = this.tokens.verifyWithExpiry(token);
      if (!user.organizationId) throw new Error('UNAUTHORIZED'); // platform users have no realtime data
      socket.data.user = user;
      socket.data.expiresAt = expiresAt;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  }

  private onConnection(socket: Socket) {
    const user = socket.data.user as AuthUser;
    void socket.join(rooms.user(user.id));
    void socket.join(rooms.org(user.organizationId!));
    if (user.contractorId) void socket.join(rooms.contractor(user.contractorId));

    const msLeft = (socket.data.expiresAt as Date).getTime() - Date.now();
    const timer = setTimeout(() => socket.disconnect(true), Math.max(msLeft, 0));
    timer.unref();
    socket.on('disconnect', () => clearTimeout(timer));

    socket.on('project.join', (body: unknown, ack?: (r: JoinAck) => void) => {
      void this.joinProject(socket, user, body, ack);
    });
    socket.on('project.leave', (body: unknown, ack?: (r: JoinAck) => void) => {
      const projectId = (body as { projectId?: unknown })?.projectId;
      if (isValidId(projectId)) void socket.leave(rooms.project(projectId));
      ack?.({ ok: true });
    });
  }

  private async joinProject(
    socket: Socket,
    user: AuthUser,
    body: unknown,
    ack?: (r: JoinAck) => void,
  ) {
    const projectId = (body as { projectId?: unknown })?.projectId;
    try {
      // Contractors never join project rooms: they get only their own tasks through their contractor room.
      if (!isValidId(projectId) || user.contractorId || user.roleKey === 'CONTRACTOR') {
        ack?.({ ok: false, code: 'NOT_FOUND' });
        return;
      }
      await this.access.assertCanAccess(user, projectId);
      await socket.join(rooms.project(projectId));
      ack?.({ ok: true });
    } catch (error) {
      ack?.({ ok: false, code: error instanceof AppError ? error.code : 'INTERNAL_ERROR' });
    }
  }
}
