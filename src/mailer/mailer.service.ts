import { Inject, Injectable } from '@nestjs/common';
import type { IMailerService } from '../interfaces/mailer.interface';
import type { ITemplateRenderer } from '../interfaces/template-renderer.interface';
import * as nodemailer from 'nodemailer';
import type { Transporter, TransportOptions } from 'nodemailer';

@Injectable()
export class MailerService implements IMailerService {
  private readonly transporter: Transporter;

  constructor(
    @Inject('TEMPLATE_RENDERER')
    private readonly templateService: ITemplateRenderer,
    @Inject('MAIL_TRANSPORT')
    private readonly transportConfig: TransportOptions,
  ) {
    this.transporter = nodemailer.createTransport(transportConfig);
  }

  async sendTemplatedEmail(
    to: string,
    subject: string,
    templateCode: string,
    variables: Record<string, string>,
  ): Promise<void> {
    const html = await this.templateService.render(templateCode, variables);

    await this.transporter.sendMail({
      from: process.env.MAIL_FROM || '"The Hive" <noreply@thehive.com>',
      to,
      subject,
      html,
    });
  }
}
