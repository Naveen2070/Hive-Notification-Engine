import { Injectable } from '@nestjs/common';
import type { IMailerService } from '../../interfaces/mailer.interface';
import { IdempotencyService } from '../../idempotency/idempotency.service';

@Injectable()
export class MovieEmailHandler {
  constructor(
    private readonly mailer: IMailerService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async handle(
    msg: {
      recipientEmail: string;
      subject: string;
      templateCode: string;
      variables: Record<string, string>;
    },
    messageId?: string,
  ): Promise<void> {
    if (messageId) {
      const isNew = await this.idempotency.checkAndMark(messageId);
      if (!isNew) return;
    }

    await this.mailer.sendTemplatedEmail(
      msg.recipientEmail,
      msg.subject,
      msg.templateCode,
      msg.variables,
    );
  }
}
