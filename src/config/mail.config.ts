import { ConfigService } from '@nestjs/config';

export const mailConfig = (configService: ConfigService) => ({
  host: configService.get<string>('mail.host'),
  port: configService.get<number>('mail.port'),
  secure: configService.get<boolean>('mail.secure'),
  auth: {
    user: configService.get<string>('mail.auth.user'),
    pass: configService.get<string>('mail.auth.pass'),
  },
});
