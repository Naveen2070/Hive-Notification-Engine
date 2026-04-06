import { Injectable } from '@nestjs/common';
import type { IMailerService } from '../../interfaces/mailer.interface';

@Injectable()
export class IdentityEmailHandler {
  constructor(private readonly mailer: IMailerService) {}

  async handle(msg: {
    recipientEmail: string;
    subject: string;
    templateCode: string;
    variables: Record<string, string>;
  }): Promise<void> {
    await this.mailer.sendTemplatedEmail(
      msg.recipientEmail,
      msg.subject,
      msg.templateCode,
      msg.variables,
    );
  }
}
