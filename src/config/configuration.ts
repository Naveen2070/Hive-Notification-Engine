export default () => ({
  port: parseInt(process.env.NOTIFICATION_PORT || '3000', 10),
  rabbitmq: {
    host: process.env.RABBITMQ_HOST || 'localhost',
    port: parseInt(process.env.RABBITMQ_PORT || '5672', 10),
    username: process.env.RABBITMQ_USERNAME || 'hive-admin',
    password: process.env.RABBITMQ_PASSWORD || 'Hive@admin_2026',
    vhost: process.env.RABBITMQ_VHOST || '/',
  },
  mail: {
    host: process.env.MAIL_HOST || 'sandbox.smtp.mailtrap.io',
    port: parseInt(process.env.MAIL_PORT || '2525', 10),
    secure: process.env.MAIL_SECURE === 'true',
    auth: {
      user: process.env.MAIL_USERNAME,
      pass: process.env.MAIL_PASSWORD,
    },
    from: process.env.MAIL_FROM || '"The Hive" <noreply@thehive.com>',
  },
});
