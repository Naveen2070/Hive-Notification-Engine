import { Injectable } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { IdentityEmailHandler } from './handlers/identity.handler';
import { CoreEmailHandler } from './handlers/core.handler';
import { MovieEmailHandler } from './handlers/movie.handler';
import type { NotificationEventDto } from '../dto/notification-event.dto';

interface RawMessage {
  properties: {
    messageId?: string;
  };
}

@Injectable()
export class NotificationConsumer {
  constructor(
    private readonly identityHandler: IdentityEmailHandler,
    private readonly coreHandler: CoreEmailHandler,
    private readonly movieHandler: MovieEmailHandler,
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
    raw: RawMessage,
  ): Promise<void> {
    const messageId = raw.properties.messageId || undefined;
    await this.movieHandler.handle(msg, messageId);
  }
}
