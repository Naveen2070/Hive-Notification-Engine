import { RabbitMQConfig } from '@golevelup/nestjs-rabbitmq';

export const rabbitmqConfig: RabbitMQConfig = {
  uri: '', // This will be provided by RabbitMQModule.forRootAsync factory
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
};
