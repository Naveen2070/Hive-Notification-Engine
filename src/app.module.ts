import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { RabbitMQModule } from '@golevelup/nestjs-rabbitmq';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import configuration from './config/configuration';
import { IdempotencyModule } from './idempotency/idempotency.module';
import { TemplateModule } from './template/template.module';
import { MailerModule } from './mailer/mailer.module';
import { NotificationConsumer } from './consumers/notification.consumer';
import { WebsocketModule } from './websocket/notification.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      load: [configuration],
      isGlobal: true,
    }),
    RabbitMQModule.forRoot({
      uri: `amqp://${process.env.RABBITMQ_USERNAME}:${process.env.RABBITMQ_PASSWORD}@${process.env.RABBITMQ_HOST}:${process.env.RABBITMQ_PORT}${process.env.RABBITMQ_VHOST || '/'}`,
      exchanges: [
        {
          name: 'hive.notifications',
          type: 'direct',
        },
      ],
      queues: [
        {
          name: 'q.notification.identity.email',
          routingKey: 'identity.email',
        },
        {
          name: 'q.notification.core.email',
          routingKey: 'core.email',
        },
        {
          name: 'q.notification.movie.email',
          routingKey: 'movie.email',
        },
      ],
      connectionInitOptions: { wait: true },
      enableControllerDiscovery: true,
    }),
    IdempotencyModule,
    TemplateModule,
    MailerModule,
    WebsocketModule,
    HealthModule,
  ],
  controllers: [AppController],
  providers: [AppService, NotificationConsumer],
})
export class AppModule {}
