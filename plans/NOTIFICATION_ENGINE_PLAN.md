# The Hive Notification Engine - Implementation Plan

> **Status:** Ready for Implementation  
> **Last Updated:** 2026-04-05

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Message Contract](#2-message-contract)
3. [Queue & Routing Configuration](#3-queue--routing-configuration)
4. [Implementation Phases](#4-implementation-phases)
5. [Detailed File Specifications](#5-detailed-file-specifications)
6. [Environment Configuration](#6-environment-configuration)
7. [Docker Configuration](#7-docker-configuration)
8. [Movie Service Update](#8-movie-service-update)
9. [Final File Structure](#9-final-file-structure)
10. [Verification Checklist](#10-verification-checklist)

---

## 1. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              RABBITMQ CLUSTER                              │
│                    Exchange: hive.notifications (Direct)                   │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   identity.email ──────────► q.notification.identity.email                 │
│   core.email    ──────────► q.notification.core.email                     │
│   movie.email   ──────────► q.notification.movie.email                    │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                      NOTIFICATION ENGINE (NestJS)                          │
│                         Port: 3000 | Health: /health                       │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                      CONSUMER LAYER                                 │   │
│  │  ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐     │   │
│  │  │ @RabbitSubscribe  │ │ @RabbitSubscribe  │ │ @RabbitSubscribe  │     │   │
│  │  │ queue: identity   │ │ queue: core      │ │ queue: movie     │     │   │
│  │  │ routingKey:       │ │ routingKey:      │ │ routingKey:      │     │   │
│  │  │ identity.email    │ │ core.email       │ │ movie.email      │     │   │
│  │  └────────┬─────────┘ └────────┬─────────┘ └────────┬─────────┘     │   │
│  └────────────┼────────────────────┼────────────────────┼───────────────┘   │
│               └────────────────────┼────────────────────┘                     │
│                                    ▼                                        │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                     IDEMPOTENCY GUARD                                │   │
│  │  Interface: IIdempotencyStorage                                   │   │
│  │  ┌─────────────────────────────────────────────────────────────┐    │   │
│  │  │ InMemoryStorage (v1)     │ RedisStorage (v2) - Swappable    │    │   │
│  │  └─────────────────────────────────────────────────────────────┘    │   │
│  │  • Check messageId in cache                                         │   │
│  │  • TTL: 24 hours (auto-cleanup)                                    │   │
│  │  • Only Movie service sends MessageId (outbox pattern)              │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                    │                                        │
│               ┌────────────────────┴────────────────────┐                  │
│               ▼                                         ▼                  │
│  ┌───────────────────────────┐     ┌───────────────────────────────────┐  │
│  │      EMAIL PIPELINE        │     │      WEBSOCKET PIPELINE           │  │
│  │                            │     │                                   │  │
│  │  ┌─────────────────────┐  │     │  ┌─────────────────────────────┐  │  │
│  │  │   Template Service   │  │     │  │    NotificationGateway      │  │  │
│  │  │   (Handlebars)       │  │     │  │    @WebSocketGateway        │  │  │
│  │  └──────────┬──────────┘  │     │  │                             │  │  │
│  │             │               │     │  │  Namespace: /notifications   │  │  │
│  │             ▼               │     │  │                             │  │  │
│  │  ┌─────────────────────┐  │     │  └──────────────┬──────────────┘  │  │
│  │  │   Mailer Service    │  │     │                 │                 │  │
│  │  │   (Nodemailer)      │  │     │                 ▼                 │  │
│  │  └──────────┬──────────┘  │     │  ┌─────────────────────────────┐  │  │
│  │             │               │     │  │      ROOM-BASED ROUTING     │  │  │
│  │  Interface: IMailerService │     │  │                             │  │  │
│  │             │               │     │  │  • join_cinema:{id}         │  │  │
│  │             ▼               │     │  │  • join_booking:{ref}       │  │  │
│  │  ┌─────────────────────┐  │     │  │  • join_user:{userId}        │  │  │
│  │  │   SMTP Transport    │  │     │  └─────────────────────────────┘  │  │
│  │  │   (Pluggable)       │  │     │                                   │  │
│  │  └─────────────────────┘  │     │  Events Emitted:                  │  │
│  │                            │     │  • cinema_status_changed          │  │
│  │  Drivers:                 │     │  • booking_confirmed              │  │
│  │  • Mailtrap (dev)        │     │  • password_reset_sent            │  │
│  │  • SendGrid (prod)       │     │  • ticket_confirmation            │  │
│  │  • AWS SES (prod)        │     │                                   │  │
│  └───────────────────────────┘     └───────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Technology Stack

| Component | Technology | Version |
|-----------|------------|---------|
| Framework | NestJS | Latest |
| Language | TypeScript | 5.x |
| AMQP Client | @golevelup/nestjs-rabbitmq | Latest |
| Email Client | Nodemailer | 6.x |
| Template Engine | Handlebars | 4.x |
| WebSocket | @nestjs/websockets + Socket.io | Latest |
| Container | Docker + Docker Compose | Latest |

---

## 2. Message Contract

### Unified NotificationEvent DTO

All three microservices (Identity, Core API, Movie) send messages in this format:

```json
{
  "recipientEmail": "user@example.com",
  "subject": "Email Subject Line",
  "templateCode": "TEMPLATE_CODE",
  "variables": {
    "key1": "value1",
    "key2": "value2"
  }
}
```

### Field Definitions

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `recipientEmail` | `string` | Yes | Target email address |
| `subject` | `string` | Yes | Email subject line |
| `templateCode` | `string` | Yes | Template identifier |
| `variables` | `Record<string, string>` | Yes | Key-value pairs for template |

### Template Code Registry

| Code | Source Service | Trigger | Required Variables |
|------|---------------|---------|-------------------|
| `PASSWORD_RESET` | Identity (Kotlin) | Forgot password | `token`, `resetLink` |
| `BOOKING_CONFIRMED` | Core API (Kotlin) | Booking created | `bookingReference`, `eventTitle`, `ticketsCount`, `totalPrice` |
| `CINEMA_PENDING_APPROVAL` | Movie (.NET) | Cinema registered | `cinemaName` |
| `CINEMA_STATUS_UPDATE` | Movie (.NET) | Admin approves/rejects | `cinemaName`, `status` |
| `TICKET_CONFIRMATION` | Movie (.NET) | Ticket purchased | `bookingRef`, `movieTitle`, `cinemaName`, `totalAmount` |

### Example Payloads

#### Password Reset (Identity Service)
```json
{
  "recipientEmail": "user@example.com",
  "subject": "Reset your Password - The Hive",
  "templateCode": "PASSWORD_RESET",
  "variables": {
    "token": "550e8400-e29b-41d4-a716-446655440000",
    "resetLink": "https://frontend.thehive.com/reset-password?token=550e8400-e29b-41d4-a716-446655440000"
  }
}
```

#### Booking Confirmed (Core API)
```json
{
  "recipientEmail": "user@example.com",
  "subject": "Booking Confirmed: Concert Night",
  "templateCode": "BOOKING_CONFIRMED",
  "variables": {
    "bookingReference": "HIVE-ABC12345",
    "eventTitle": "Concert Night",
    "ticketsCount": "2",
    "totalPrice": "50.00"
  }
}
```

#### Cinema Status Update (Movie Service)
```json
{
  "recipientEmail": "contact@cinema.com",
  "subject": "Cinema Approved - The Hive",
  "templateCode": "CINEMA_STATUS_UPDATE",
  "variables": {
    "cinemaName": "Hive Multiplex Downtown",
    "status": "Approved"
  }
}
```

---

## 3. Queue & Routing Configuration

### RabbitMQ Structure

| Queue Name | Routing Key | Source Service | Auto-Create | Status |
|------------|-------------|----------------|-------------|--------|
| `q.notification.identity.email` | `identity.email` | Identity (Kotlin) | No | Exists |
| `q.notification.core.email` | `core.email` | Core API (Kotlin) | No | Exists |
| `q.notification.movie.email` | `movie.email` | Movie (.NET) | **Yes** | **NEW** |

### Exchange Configuration

| Exchange Name | Type | Durable |
|---------------|------|---------|
| `hive.notifications` | Direct | Yes |

---

## 4. Implementation Phases

### PHASE 1: Project Foundation (10 min)

| Step | Task | Command/Action |
|------|------|----------------|
| 1.1 | Create service directory | `mkdir services/notification-engine` |
| 1.2 | Initialize NestJS | `nest new notification-engine --package-manager npm` |
| 1.3 | Install RabbitMQ module | `npm install @golevelup/nestjs-rabbitmq` |
| 1.4 | Install email dependencies | `npm install nodemailer handlebars @nestjs/config` |
| 1.5 | Install WebSocket dependencies | `npm install @nestjs/websockets @nestjs/platform-socket.io socket.io` |
| 1.6 | Install type definitions | `npm install -D @types/nodemailer` |
| 1.7 | Configure TypeScript path alias | Add `@/*` → `src/*` in tsconfig.json |

### PHASE 2: Configuration Module (15 min)

| Step | File | Purpose |
|------|------|---------|
| 2.1 | `src/config/configuration.ts` | Centralized env loader |
| 2.2 | `src/config/rabbitmq.config.ts` | RabbitMQ connection config |
| 2.3 | `src/config/mail.config.ts` | SMTP transport config |

### PHASE 3: Interface Layer - Pluggable Design (10 min)

| Step | File | Purpose |
|------|------|---------|
| 3.1 | `src/interfaces/idempotency-storage.interface.ts` | Idempotency contract |
| 3.2 | `src/interfaces/mailer.interface.ts` | Mailer contract |
| 3.3 | `src/interfaces/template-renderer.interface.ts` | Template renderer contract |

### PHASE 4: Idempotency Module (20 min)

| Step | File | Purpose |
|------|------|---------|
| 4.1 | `src/idempotency/idempotency.module.ts` | Module definition |
| 4.2 | `src/idempotency/idempotency.service.ts` | Main service using interface |
| 4.3 | `src/idempotency/storage/in-memory-storage.service.ts` | In-memory implementation |
| 4.4 | `src/idempotency/storage/redis-storage.service.ts` | Redis implementation (future) |

### PHASE 5: Template Engine (30 min)

| Step | File/Directory | Purpose |
|------|----------------|---------|
| 5.1 | `src/templates/layouts/base-layout.hbs` | Shared email layout |
| 5.2 | `src/templates/partials/header.hbs` | Email header partial |
| 5.3 | `src/templates/partials/footer.hbs` | Email footer partial |
| 5.4 | `src/templates/password-reset.hbs` | Password reset template |
| 5.5 | `src/templates/booking-confirmed.hbs` | Booking confirmation template |
| 5.6 | `src/templates/cinema-pending.hbs` | Cinema pending template |
| 5.7 | `src/templates/cinema-status.hbs` | Cinema status template |
| 5.8 | `src/templates/ticket-confirmation.hbs` | Ticket confirmation template |
| 5.9 | `src/template/template.module.ts` | Module definition |
| 5.10 | `src/template/template.service.ts` | Handlebars rendering service |

### PHASE 6: Mailer Module (20 min)

| Step | File | Purpose |
|------|------|---------|
| 6.1 | `src/mailer/mailer.module.ts` | Module definition |
| 6.2 | `src/mailer/mailer.service.ts` | Main mailer service |
| 6.3 | `src/mailer/transport/nodemailer-transport.service.ts` | Nodemailer implementation |
| 6.4 | `src/mailer/transport/sendgrid-transport.service.ts` | SendGrid (future) |
| 6.5 | `src/mailer/transport/ses-transport.service.ts` | AWS SES (future) |

### PHASE 7: RabbitMQ Consumer (25 min)

| Step | File | Purpose |
|------|------|---------|
| 7.1 | `src/consumers/notification.consumer.ts` | Main consumer module |
| 7.2 | `src/consumers/handlers/identity.handler.ts` | Identity service handler |
| 7.3 | `src/consumers/handlers/core.handler.ts` | Core API handler |
| 7.4 | `src/consumers/handlers/movie.handler.ts` | Movie service handler |

### PHASE 8: WebSocket Gateway (20 min)

| Step | File | Purpose |
|------|------|---------|
| 8.1 | `src/websocket/notification.gateway.ts` | WebSocket gateway |
| 8.2 | `src/websocket/notification.module.ts` | Module definition |

### PHASE 9: DTOs (10 min)

| Step | File | Purpose |
|------|------|---------|
| 9.1 | `src/dto/notification-event.dto.ts` | Notification event DTO |
| 9.2 | `src/dto/websocket-events.dto.ts` | WebSocket event DTOs |

### PHASE 10: Health Checks (10 min)

| Step | File | Purpose |
|------|------|---------|
| 10.1 | `src/health/health.controller.ts` | Health endpoint |
| 10.2 | `src/health/health.module.ts` | Module definition |

### PHASE 11: App Module Assembly (15 min)

| Step | File | Purpose |
|------|------|---------|
| 11.1 | `src/app.module.ts` | Root module with all imports |
| 11.2 | `src/main.ts` | Bootstrap configuration |

### PHASE 12: Docker Setup (15 min)

| Step | File | Purpose |
|------|------|---------|
| 12.1 | `Dockerfile` | Multi-stage Docker build |
| 12.2 | `.dockerignore` | Exclude unnecessary files |
| 12.3 | Update `docker-compose.yml` | Add notification-engine service |

### PHASE 13: Movie Service Update (5 min)

| Step | File | Change |
|------|-------|--------|
| 13.1 | `services/movie-service/Infrastructure/Messaging/NotificationProducer.cs` | Change `RoutingKey` from `identity.email` to `movie.email` |

### PHASE 14: Testing (45 min)

| Step | File | Coverage |
|------|------|---------|
| 14.1 | `test/idempotency.service.spec.ts` | IdempotencyService unit tests |
| 14.2 | `test/mailer.service.spec.ts` | MailerService unit tests |
| 14.3 | `test/template.service.spec.ts` | TemplateService unit tests |
| 14.4 | `test/consumer.e2e-spec.ts` | End-to-end consumer tests |

---

## 5. Detailed File Specifications

### 5.1 Interfaces

#### src/interfaces/idempotency-storage.interface.ts

```typescript
export interface IIdempotencyStorage {
  has(messageId: string): Promise<boolean>;
  set(messageId: string, ttlSeconds?: number): Promise<void>;
}
```

#### src/interfaces/mailer.interface.ts

```typescript
export interface IMailerService {
  sendTemplatedEmail(
    to: string,
    subject: string,
    templateCode: string,
    variables: Record<string, string>
  ): Promise<void>;
}
```

#### src/interfaces/template-renderer.interface.ts

```typescript
export interface ITemplateRenderer {
  render(templateCode: string, variables: Record<string, string>): Promise<string>;
}
```

### 5.2 DTOs

#### src/dto/notification-event.dto.ts

```typescript
export class NotificationEventDto {
  recipientEmail: string;
  subject: string;
  templateCode: string;
  variables: Record<string, string>;
}
```

#### src/dto/websocket-events.dto.ts

```typescript
export class CinemaStatusEventDto {
  cinemaId: string;
  cinemaName: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  timestamp: Date;
}

export class BookingConfirmedEventDto {
  bookingReference: string;
  eventTitle: string;
  ticketsCount: number;
  userEmail: string;
  timestamp: Date;
}
```

### 5.3 Idempotency Service

#### src/idempotency/idempotency.service.ts

```typescript
@Injectable()
export class IdempotencyService {
  constructor(
    @Inject('IDEMPOTENCY_STORAGE') private storage: IIdempotencyStorage
  ) {}

  async checkAndMark(messageId: string): Promise<boolean> {
    const exists = await this.storage.has(messageId);
    if (exists) {
      return false; // Already processed
    }
    await this.storage.set(messageId, 86400); // 24 hour TTL
    return true; // New message
  }
}
```

#### src/idempotency/storage/in-memory-storage.service.ts

```typescript
@Injectable()
export class InMemoryIdempotencyStorage implements IIdempotencyStorage {
  private cache = new Map<string, Date>();
  private cleanupInterval: NodeJS.Timeout;

  constructor() {
    this.cleanupInterval = setInterval(() => this.cleanup(), 3600000);
  }

  async has(messageId: string): Promise<boolean> {
    const expiresAt = this.cache.get(messageId);
    if (!expiresAt) return false;
    if (expiresAt < new Date()) {
      this.cache.delete(messageId);
      return false;
    }
    return true;
  }

  async set(messageId: string, ttlSeconds = 86400): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    this.cache.set(messageId, expiresAt);
  }

  private cleanup(): void {
    const now = new Date();
    for (const [key, expiresAt] of this.cache.entries()) {
      if (expiresAt < now) this.cache.delete(key);
    }
  }
}
```

### 5.4 Template Service

#### src/template/template.service.ts

```typescript
@Injectable()
export class TemplateService implements ITemplateRenderer {
  private readonly templateCache = new Map<string, HandlebarsTemplateDelegate>();

  constructor(
    private readonly hbs: HandlebarsService
  ) {
    this.registerPartials();
    this.registerHelpers();
  }

  async render(templateCode: string, variables: Record<string, string>): Promise<string> {
    const template = await this.getTemplate(templateCode);
    return template(variables);
  }

  private async getTemplate(code: string): Promise<HandlebarsTemplateDelegate> {
    if (this.templateCache.has(code)) {
      return this.templateCache.get(code)!;
    }
    const template = await this.hbs.compile(code);
    this.templateCache.set(code, template);
    return template;
  }
}
```

### 5.5 Mailer Service

#### src/mailer/mailer.service.ts

```typescript
@Injectable()
export class MailerService implements IMailerService {
  constructor(
    private readonly templateService: TemplateService,
    @Inject('MAIL_TRANSPORT') private readonly transport: any
  ) {}

  async sendTemplatedEmail(
    to: string,
    subject: string,
    templateCode: string,
    variables: Record<string, string>
  ): Promise<void> {
    const html = await this.templateService.render(templateCode, variables);

    await nodemailer.createTransport(this.transport).sendMail({
      from: process.env.MAIL_FROM || '"The Hive" <noreply@thehive.com>',
      to,
      subject,
      html,
    });
  }
}
```

### 5.6 Consumer Handlers

#### src/consumers/handlers/identity.handler.ts

```typescript
@Injectable()
export class IdentityEmailHandler {
  constructor(
    private readonly mailer: IMailerService,
    private readonly gateway: NotificationGateway
  ) {}

  async handle(msg: NotificationEventDto): Promise<void> {
    await this.mailer.sendTemplatedEmail(
      msg.recipientEmail,
      msg.subject,
      msg.templateCode,
      msg.variables
    );

    if (msg.templateCode === 'PASSWORD_RESET') {
      this.gateway.emitPasswordResetSent(msg.recipientEmail);
    }
  }
}
```

#### src/consumers/handlers/core.handler.ts

```typescript
@Injectable()
export class CoreEmailHandler {
  constructor(
    private readonly mailer: IMailerService,
    private readonly gateway: NotificationGateway
  ) {}

  async handle(msg: NotificationEventDto): Promise<void> {
    await this.mailer.sendTemplatedEmail(
      msg.recipientEmail,
      msg.subject,
      msg.templateCode,
      msg.variables
    );

    if (msg.templateCode === 'BOOKING_CONFIRMED') {
      this.gateway.emitBookingConfirmed(
        msg.variables.bookingReference,
        {
          eventTitle: msg.variables.eventTitle,
          userEmail: msg.recipientEmail
        }
      );
    }
  }
}
```

#### src/consumers/handlers/movie.handler.ts

```typescript
@Injectable()
export class MovieEmailHandler {
  constructor(
    private readonly mailer: IMailerService,
    private readonly gateway: NotificationGateway,
    private readonly idempotency: IdempotencyService
  ) {}

  async handle(msg: NotificationEventDto, messageId?: string): Promise<void> {
    // Idempotency check for movie service (has MessageId from outbox pattern)
    if (messageId) {
      const isNew = await this.idempotency.checkAndMark(messageId);
      if (!isNew) return; // Already processed
    }

    await this.mailer.sendTemplatedEmail(
      msg.recipientEmail,
      msg.subject,
      msg.templateCode,
      msg.variables
    );

    if (msg.templateCode === 'CINEMA_STATUS_UPDATE') {
      this.gateway.emitCinemaStatusChanged(
        msg.variables.cinemaName,
        msg.variables.status
      );
    }

    if (msg.templateCode === 'TICKET_CONFIRMATION') {
      this.gateway.emitTicketConfirmation(
        msg.variables.bookingRef,
        {
          movieTitle: msg.variables.movieTitle,
          userEmail: msg.recipientEmail
        }
      );
    }
  }
}
```

### 5.7 Notification Consumer

#### src/consumers/notification.consumer.ts

```typescript
@Injectable()
export class NotificationConsumer {
  constructor(
    private readonly identityHandler: IdentityEmailHandler,
    private readonly coreHandler: CoreEmailHandler,
    private readonly movieHandler: MovieEmailHandler
  ) {}

  @RabbitSubscribe({
    exchange: 'hive.notifications',
    routingKey: 'identity.email',
    queue: 'q.notification.identity.email',
    queueOptions: { durable: true },
  })
  async handleIdentityEmail(msg: NotificationEventDto): Promise<void> {
    await this.identityHandler.handle(msg);
  }

  @RabbitSubscribe({
    exchange: 'hive.notifications',
    routingKey: 'core.email',
    queue: 'q.notification.core.email',
    queueOptions: { durable: true },
  })
  async handleCoreEmail(msg: NotificationEventDto): Promise<void> {
    await this.coreHandler.handle(msg);
  }

  @RabbitSubscribe({
    exchange: 'hive.notifications',
    routingKey: 'movie.email',
    queue: 'q.notification.movie.email',
    queueOptions: { durable: true },
  })
  async handleMovieEmail(
    msg: NotificationEventDto,
    raw: amqpMsg.ConsumeMessage
  ): Promise<void> {
    const messageId = raw.properties.messageId;
    await this.movieHandler.handle(msg, messageId);
  }
}
```

### 5.8 WebSocket Gateway

#### src/websocket/notification.gateway.ts

```typescript
@WebSocketGateway({
  namespace: '/notifications',
  cors: { origin: '*' }
})
export class NotificationGateway {
  @WebSocketServer()
  server: Server;

  // Room Management
  @SubscribeMessage('join_cinema')
  handleJoinCinema(client: Socket, cinemaId: string): void {
    client.join(`cinema:${cinemaId}`);
  }

  @SubscribeMessage('leave_cinema')
  handleLeaveCinema(client: Socket, cinemaId: string): void {
    client.leave(`cinema:${cinemaId}`);
  }

  @SubscribeMessage('join_booking')
  handleJoinBooking(client: Socket, bookingRef: string): void {
    client.join(`booking:${bookingRef}`);
  }

  @SubscribeMessage('leave_booking')
  handleLeaveBooking(client: Socket, bookingRef: string): void {
    client.leave(`booking:${bookingRef}`);
  }

  @SubscribeMessage('join_user')
  handleJoinUser(client: Socket, userId: string): void {
    client.join(`user:${userId}`);
  }

  // Event Emitters
  private emitToRoom(room: string, event: string, data: unknown): void {
    this.server.to(room).emit(event, data);
  }

  emitCinemaStatusChanged(cinemaName: string, status: string): void {
    this.emitToRoom(`cinema:${cinemaName}`, 'cinema_status_changed', {
      cinemaName,
      status,
      timestamp: new Date()
    });
  }

  emitBookingConfirmed(bookingRef: string, data: Record<string, string>): void {
    this.emitToRoom(`booking:${bookingRef}`, 'booking_confirmed', {
      bookingReference: bookingRef,
      ...data,
      timestamp: new Date()
    });
  }

  emitPasswordResetSent(email: string): void {
    this.emitToRoom(`user:${email}`, 'password_reset_sent', {
      email,
      timestamp: new Date()
    });
  }

  emitTicketConfirmation(bookingRef: string, data: Record<string, string>): void {
    this.emitToRoom(`booking:${bookingRef}`, 'ticket_confirmation', {
      bookingReference: bookingRef,
      ...data,
      timestamp: new Date()
    });
  }
}
```

### 5.9 RabbitMQ Configuration

#### src/config/rabbitmq.config.ts

```typescript
import { RabbitMQConfig } from '@golevelup/nestjs-rabbitmq';

export const rabbitmqConfig: RabbitMQConfig = {
  exchanges: [
    {
      name: 'hive.notifications',
      type: 'direct',
    },
  ],
  queues: [
    {
      name: 'q.notification.identity.email',
      routingKeys: ['identity.email'],
    },
    {
      name: 'q.notification.core.email',
      routingKeys: ['core.email'],
    },
    {
      name: 'q.notification.movie.email',
      routingKeys: ['movie.email'],
    },
  ],
  connectionInitOptions: { wait: true },
  enableControllerDiscovery: true,
};
```

### 5.10 Email Templates

#### src/templates/layouts/base-layout.hbs

```handlebars
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #333; background-color: #f4f4f4; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; }
    .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 30px; text-align: center; }
    .header h1 { margin: 0; font-size: 28px; }
    .content { padding: 30px; }
    .footer { background: #f8f9fa; padding: 20px; text-align: center; font-size: 12px; color: #666; }
    .btn { display: inline-block; background: #667eea; color: white; padding: 14px 28px; text-decoration: none; border-radius: 6px; font-weight: 600; }
    .btn-success { background: #28a745; }
    .btn-danger { background: #dc3545; }
    .status-approved { border-left: 4px solid #28a745; padding: 15px; background: #f8fff8; margin: 15px 0; }
    .status-rejected { border-left: 4px solid #dc3545; padding: 15px; background: #fff8f8; margin: 15px 0; }
    .status-pending { border-left: 4px solid #ffc107; padding: 15px; background: #fffef8; margin: 15px 0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>The Hive</h1>
    </div>
    <div class="content">
      {{{body}}}
    </div>
    <div class="footer">
      <p>&copy; 2026 The Hive. All rights reserved.</p>
      <p>This email was sent to {{recipientEmail}}</p>
    </div>
  </div>
</body>
</html>
```

#### src/templates/password-reset.hbs

```handlebars
{{#> layouts/base-layout}}
<h2>Password Reset Request</h2>
<p>Hello,</p>
<p>We received a request to reset your password. Click the button below to create a new password:</p>
<p style="text-align: center; margin: 30px 0;">
  <a href="{{resetLink}}" class="btn">Reset Password</a>
</p>
<p>Or copy and paste this link into your browser:</p>
<p style="word-break: break-all; background: #f8f9fa; padding: 10px; border-radius: 4px;">{{resetLink}}</p>
<p style="color: #dc3545;"><strong>This link expires in 1 hour.</strong></p>
<p>If you didn't request this password reset, please ignore this email. Your password won't be changed.</p>
{{/layouts/base-layout}}
```

#### src/templates/booking-confirmed.hbs

```handlebars
{{#> layouts/base-layout}}
<h2>Booking Confirmed! 🎉</h2>
<p>Great news! Your booking has been confirmed. Here are your details:</p>
<div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
  <table style="width: 100%;">
    <tr>
      <td style="padding: 10px 0;"><strong>Booking Reference</strong></td>
      <td style="padding: 10px 0; text-align: right; font-family: monospace; font-size: 18px;">{{bookingReference}}</td>
    </tr>
    <tr>
      <td style="padding: 10px 0; border-top: 1px solid #ddd;"><strong>Event</strong></td>
      <td style="padding: 10px 0; border-top: 1px solid #ddd; text-align: right;">{{eventTitle}}</td>
    </tr>
    <tr>
      <td style="padding: 10px 0; border-top: 1px solid #ddd;"><strong>Tickets</strong></td>
      <td style="padding: 10px 0; border-top: 1px solid #ddd; text-align: right;">{{ticketsCount}}</td>
    </tr>
    <tr>
      <td style="padding: 10px 0; border-top: 1px solid #ddd;"><strong>Total Paid</strong></td>
      <td style="padding: 10px 0; border-top: 1px solid #ddd; text-align: right; font-weight: bold;">${{totalPrice}}</td>
    </tr>
  </table>
</div>
<p>Please show this booking reference at the event entrance.</p>
<p>See you there!</p>
{{/layouts/base-layout}}
```

#### src/templates/cinema-status.hbs

```handlebars
{{#> layouts/base-layout}}
<h2>Cinema Status Update</h2>
<p>Dear Partner,</p>
<p>Your cinema registration status has been updated:</p>
{{#ifEquals status "Approved"}}
<div class="status-approved">
  <p style="margin: 0;"><strong>Cinema:</strong> {{cinemaName}}</p>
  <p style="margin: 10px 0 0 0;"><strong>Status:</strong> <span style="color: #28a745; font-weight: bold;">APPROVED</span></p>
</div>
<p>Congratulations! Your cinema is now live on The Hive platform. Users can now discover and book tickets at your venue.</p>
{{/ifEquals}}
{{#ifEquals status "Rejected"}}
<div class="status-rejected">
  <p style="margin: 0;"><strong>Cinema:</strong> {{cinemaName}}</p>
  <p style="margin: 10px 0 0 0;"><strong>Status:</strong> <span style="color: #dc3545; font-weight: bold;">REJECTED</span></p>
</div>
<p>We regret to inform you that your cinema registration was not approved at this time. If you have questions, please contact our support team.</p>
{{/ifEquals}}
{{#ifEquals status "Pending"}}
<div class="status-pending">
  <p style="margin: 0;"><strong>Cinema:</strong> {{cinemaName}}</p>
  <p style="margin: 10px 0 0 0;"><strong>Status:</strong> <span style="color: #ffc107; font-weight: bold;">PENDING REVIEW</span></p>
</div>
<p>Your cinema is currently under review. We'll notify you once the review is complete.</p>
{{/ifEquals}}
{{/layouts/base-layout}}
```

#### src/templates/ticket-confirmation.hbs

```handlebars
{{#> layouts/base-layout}}
<h2>Ticket Confirmation 🎬</h2>
<p>Your movie tickets have been confirmed!</p>
<div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
  <table style="width: 100%;">
    <tr>
      <td style="padding: 10px 0;"><strong>Booking Reference</strong></td>
      <td style="padding: 10px 0; text-align: right; font-family: monospace; font-size: 18px;">{{bookingRef}}</td>
    </tr>
    <tr>
      <td style="padding: 10px 0; border-top: 1px solid #ddd;"><strong>Movie</strong></td>
      <td style="padding: 10px 0; border-top: 1px solid #ddd; text-align: right;">{{movieTitle}}</td>
    </tr>
    <tr>
      <td style="padding: 10px 0; border-top: 1px solid #ddd;"><strong>Cinema</strong></td>
      <td style="padding: 10px 0; border-top: 1px solid #ddd; text-align: right;">{{cinemaName}}</td>
    </tr>
    <tr>
      <td style="padding: 10px 0; border-top: 1px solid #ddd;"><strong>Total Paid</strong></td>
      <td style="padding: 10px 0; border-top: 1px solid #ddd; text-align: right; font-weight: bold;">{{totalAmount}}</td>
    </tr>
  </table>
</div>
<p>Enjoy the show! 🍿</p>
{{/layouts/base-layout}}
```

---

## 6. Environment Configuration

### Root .env Additions

Add to `The-Hive-Project/.env`:

```env
# Notification Engine
NOTIFICATION_PORT=3000

# RabbitMQ (shared with other services)
RABBITMQ_HOST=rabbitmq
RABBITMQ_PORT=5672
RABBITMQ_USERNAME=hive-admin
RABBITMQ_PASSWORD=Hive@admin_2026
RABBITMQ_VHOST=/

# SMTP (Mailtrap - Development)
MAIL_HOST=sandbox.smtp.mailtrap.io
MAIL_PORT=2525
MAIL_SECURE=false
MAIL_USERNAME=c5ac17b4bd8f69
MAIL_PASSWORD=f1a4b5813137d7
MAIL_FROM=noreply@thehive.com
```

### services/notification-engine/.env.example

```env
# Application
NOTIFICATION_PORT=3000

# RabbitMQ
RABBITMQ_HOST=rabbitmq
RABBITMQ_PORT=5672
RABBITMQ_USERNAME=hive-admin
RABBITMQ_PASSWORD=Hive@admin_2026
RABBITMQ_VHOST=/

# Mail Settings (Development - Mailtrap)
MAIL_HOST=sandbox.smtp.mailtrap.io
MAIL_PORT=2525
MAIL_SECURE=false
MAIL_USERNAME=your_mailtrap_username
MAIL_PASSWORD=your_mailtrap_password
MAIL_FROM=noreply@thehive.com
```

### Production SMTP Options

#### SendGrid
```env
MAIL_HOST=smtp.sendgrid.net
MAIL_PORT=587
MAIL_SECURE=false
MAIL_USERNAME=apikey
MAIL_PASSWORD=your_sendgrid_api_key
```

#### AWS SES
```env
MAIL_HOST=email-smtp.us-east-1.amazonaws.com
MAIL_PORT=587
MAIL_SECURE=false
MAIL_USERNAME=your_ses_username
MAIL_PASSWORD=your_ses_password
```

---

## 7. Docker Configuration

### services/notification-engine/Dockerfile

```dockerfile
# Build stage
FROM node:20-alpine AS builder
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci

# Copy source code
COPY . .

# Build application
RUN npm run build

# Production stage
FROM node:20-alpine AS production
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install production dependencies only
RUN npm ci --only=production

# Copy built application
COPY --from=builder /app/dist ./dist

# Copy templates (needed at runtime)
COPY src/templates ./templates

# Create non-root user
RUN addgroup -g 1001 -S nodejs && adduser -S nestjs -u 1001
USER nestjs

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/health || exit 1

# Start application
CMD ["node", "dist/main.js"]
```

### services/notification-engine/.dockerignore

```
node_modules
dist
npm-debug.log
.git
.gitignore
*.md
test
.vscode
coverage
.env*
```

### Root docker-compose.yml Addition

Add this service to `The-Hive-Project/docker-compose.yml`:

```yaml
  # ------------------------------------------------------------
  # 7. Notification Engine (NestJS)
  # ------------------------------------------------------------
  notification-engine:
    build:
      context: ./services/notification-engine
      dockerfile: Dockerfile
    container_name: hive-notification-engine
    ports:
      - "3000:3000"
    environment:
      NOTIFICATION_PORT: 3000
      RABBITMQ_HOST: rabbitmq
      RABBITMQ_PORT: 5672
      RABBITMQ_USERNAME: ${RABBITMQ_USERNAME}
      RABBITMQ_PASSWORD: ${RABBITMQ_PASSWORD}
      RABBITMQ_VHOST: /
      MAIL_HOST: ${MAIL_HOST}
      MAIL_PORT: ${MAIL_PORT}
      MAIL_SECURE: "false"
      MAIL_USERNAME: ${MAIL_USERNAME}
      MAIL_PASSWORD: ${MAIL_PASSWORD}
      MAIL_FROM: noreply@thehive.com
    depends_on:
      rabbitmq:
        condition: service_healthy
    networks:
      - hive-network
```

---

## 8. Movie Service Update

### File: services/movie-service/Infrastructure/Messaging/NotificationProducer.cs

**Line 9 Change:**

```csharp
// BEFORE:
private const string RoutingKey = "identity.email";

// AFTER:
private const string RoutingKey = "movie.email";
```

### Full File After Change

```csharp
using RabbitMQ.Client;
using System.Text;
using System.Text.Json;
namespace Hive_Movie.Infrastructure.Messaging;

public class NotificationProducer(IConfiguration configuration) : INotificationProducer
{
    private const string ExchangeName = "hive.notifications";
    private const string RoutingKey = "movie.email";  // CHANGED from "identity.email"

    private readonly static JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private readonly ConnectionFactory _connectionFactory = new()
    {
        HostName = configuration["RabbitMQ:Host"] ?? "localhost",
        Port = int.Parse(configuration["RabbitMQ:Port"] ?? "5672"),
        UserName = configuration["RabbitMQ:Username"] ?? "publisher",
        Password = configuration["RabbitMQ:Password"] ?? "pub@2020",
        VirtualHost = configuration["RabbitMQ:VirtualHost"] ?? "/"
    };

    public async Task SendEmailNotificationAsync(EmailNotificationEvent emailEvent, Guid messageId)
    {
        await using var connection = await _connectionFactory.CreateConnectionAsync();
        await using var channel = await connection.CreateChannelAsync();

        await channel.ExchangeDeclareAsync(ExchangeName, ExchangeType.Direct, false);

        var messageJson = JsonSerializer.Serialize(emailEvent, JsonOptions);
        var body = Encoding.UTF8.GetBytes(messageJson);

        var properties = new BasicProperties
        {
            ContentType = "application/json", 
            MessageId = messageId.ToString() // Enables idempotency downstream
        };

        await channel.BasicPublishAsync(
            ExchangeName,
            RoutingKey,
            false,
            properties,
            body);
    }
}
```

---

## 9. Final File Structure

```
services/notification-engine/
├── src/
│   ├── main.ts
│   ├── app.module.ts
│   │
│   ├── config/
│   │   ├── configuration.ts          # Environment loader
│   │   ├── rabbitmq.config.ts         # RabbitMQ config
│   │   └── mail.config.ts            # SMTP config
│   │
│   ├── interfaces/
│   │   ├── idempotency-storage.interface.ts
│   │   ├── mailer.interface.ts
│   │   └── template-renderer.interface.ts
│   │
│   ├── dto/
│   │   ├── notification-event.dto.ts
│   │   └── websocket-events.dto.ts
│   │
│   ├── templates/
│   │   ├── layouts/
│   │   │   └── base-layout.hbs
│   │   ├── partials/
│   │   │   ├── header.hbs
│   │   │   └── footer.hbs
│   │   ├── password-reset.hbs
│   │   ├── booking-confirmed.hbs
│   │   ├── cinema-pending.hbs
│   │   ├── cinema-status.hbs
│   │   └── ticket-confirmation.hbs
│   │
│   ├── idempotency/
│   │   ├── idempotency.module.ts
│   │   ├── idempotency.service.ts
│   │   └── storage/
│   │       ├── in-memory-storage.service.ts
│   │       └── redis-storage.service.ts     # Future
│   │
│   ├── template/
│   │   ├── template.module.ts
│   │   └── template.service.ts
│   │
│   ├── mailer/
│   │   ├── mailer.module.ts
│   │   ├── mailer.service.ts
│   │   └── transport/
│   │       ├── nodemailer-transport.service.ts
│   │       ├── sendgrid-transport.service.ts  # Future
│   │       └── ses-transport.service.ts      # Future
│   │
│   ├── consumers/
│   │   ├── notification.consumer.ts
│   │   └── handlers/
│   │       ├── identity.handler.ts
│   │       ├── core.handler.ts
│   │       └── movie.handler.ts
│   │
│   ├── websocket/
│   │   ├── notification.gateway.ts
│   │   └── notification.module.ts
│   │
│   └── health/
│       ├── health.controller.ts
│       └── health.module.ts
│
├── test/
│   ├── idempotency.service.spec.ts
│   ├── mailer.service.spec.ts
│   ├── template.service.spec.ts
│   └── consumer.e2e-spec.ts
│
├── .env.example
├── .gitignore
├── .dockerignore
├── Dockerfile
├── tsconfig.json
├── tsconfig.build.json
├── nest-cli.json
└── package.json
```

---

## 10. Verification Checklist

### 10.1 RabbitMQ Verification

- [ ] `hive.notifications` exchange exists
- [ ] `q.notification.identity.email` queue exists and is bound to `identity.email`
- [ ] `q.notification.core.email` queue exists and is bound to `core.email`
- [ ] `q.notification.movie.email` queue exists and is bound to `movie.email`

### 10.2 Email Flow Verification

- [ ] Password reset from Identity Service → Email received in Mailtrap
- [ ] Booking confirmation from Core API → Email received in Mailtrap
- [ ] Cinema status update from Movie Service → Email received in Mailtrap
- [ ] Ticket confirmation from Movie Service → Email received in Mailtrap

### 10.3 WebSocket Flow Verification

- [ ] Client can connect to `ws://localhost:3000/notifications`
- [ ] Client can join room `cinema:{name}` via `join_cinema` event
- [ ] Client can join room `booking:{ref}` via `join_booking` event
- [ ] Cinema status change triggers room emit to `cinema:{name}` room
- [ ] Client receives `cinema_status_changed` event without page refresh

### 10.4 Idempotency Verification

- [ ] Same MessageId sent twice → Email sent only once
- [ ] Different MessageId → Both processed and emails sent
- [ ] Cache entries expire after 24 hours
- [ ] No duplicate emails for Movie service events

### 10.5 Health Check Verification

- [ ] `GET /health` returns 200 OK
- [ ] Health response includes RabbitMQ status
- [ ] Health response includes SMTP status

### 10.6 Docker Verification

- [ ] `docker build` completes successfully
- [ ] Container starts without errors
- [ ] Container connects to RabbitMQ
- [ ] Container sends emails via configured SMTP

---

## Implementation Execution Order

| Phase | Task | Time | Command |
|-------|------|------|---------|
| 1 | Create project | 10 min | `mkdir services/notification-engine && cd $_ && nest new . --package-manager npm` |
| 2 | Install deps | 5 min | `npm install @golevelup/nestjs-rabbitmq nodemailer handlebars @nestjs/config @nestjs/websockets @nestjs/platform-socket.io socket.io && npm install -D @types/nodemailer` |
| 3 | Create config | 15 min | Manual file creation |
| 4 | Create interfaces | 10 min | Manual file creation |
| 5 | Create idempotency | 20 min | Manual file creation |
| 6 | Create templates | 30 min | Manual file creation |
| 7 | Create mailer | 20 min | Manual file creation |
| 8 | Create consumers | 25 min | Manual file creation |
| 9 | Create websocket | 20 min | Manual file creation |
| 10 | Create health | 10 min | Manual file creation |
| 11 | Wire app.module | 15 min | Manual file creation |
| 12 | Create Dockerfile | 10 min | Manual file creation |
| 13 | Update docker-compose | 5 min | Manual file edit |
| 14 | Update .NET routing | 5 min | Manual file edit |
| 15 | Build & test | 45 min | `npm run build && npm run test` |

**Total Estimated Time: ~3.5 hours**

---

## Notes

- All implementations use **pluggable interfaces** for easy swapping of:
  - Idempotency storage (In-Memory → Redis)
  - Mail transport (Mailtrap → SendGrid → AWS SES)
- WebSocket uses **room-based architecture** for targeted event delivery
- Idempotency is **only applied to Movie service** since it's the only service using the outbox pattern with `MessageId`
- All email templates use **Handlebars** with a shared base layout

---

*Document Version: 1.0*  
*Last Updated: 2026-04-05*
