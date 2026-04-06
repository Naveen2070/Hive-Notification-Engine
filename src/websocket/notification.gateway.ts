import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { type Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: '/notifications',
  cors: { origin: '*' },
})
export class NotificationGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  afterInit(): void {
    console.log('WebSocket Gateway initialized');
  }

  handleConnection(client: Socket): void {
    console.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket): void {
    console.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('join_cinema')
  handleJoinCinema(client: Socket, cinemaId: string): void {
    void client.join(`cinema:${cinemaId}`);
  }

  @SubscribeMessage('leave_cinema')
  handleLeaveCinema(client: Socket, cinemaId: string): void {
    void client.leave(`cinema:${cinemaId}`);
  }

  @SubscribeMessage('join_booking')
  handleJoinBooking(client: Socket, bookingRef: string): void {
    void client.join(`booking:${bookingRef}`);
  }

  @SubscribeMessage('leave_booking')
  handleLeaveBooking(client: Socket, bookingRef: string): void {
    void client.leave(`booking:${bookingRef}`);
  }

  @SubscribeMessage('join_user')
  handleJoinUser(client: Socket, userId: string): void {
    void client.join(`user:${userId}`);
  }

  private emitToRoom(room: string, event: string, data: unknown): void {
    this.server.to(room).emit(event, data);
  }

  emitCinemaStatusChanged(cinemaName: string, status: string): void {
    this.emitToRoom(`cinema:${cinemaName}`, 'cinema_status_changed', {
      cinemaName,
      status,
      timestamp: new Date(),
    });
  }

  emitBookingConfirmed(bookingRef: string, data: Record<string, string>): void {
    this.emitToRoom(`booking:${bookingRef}`, 'booking_confirmed', {
      bookingReference: bookingRef,
      ...data,
      timestamp: new Date(),
    });
  }

  emitPasswordResetSent(email: string): void {
    this.emitToRoom(`user:${email}`, 'password_reset_sent', {
      email,
      timestamp: new Date(),
    });
  }

  emitTicketConfirmation(
    bookingRef: string,
    data: Record<string, string>,
  ): void {
    this.emitToRoom(`booking:${bookingRef}`, 'ticket_confirmation', {
      bookingReference: bookingRef,
      ...data,
      timestamp: new Date(),
    });
  }
}
