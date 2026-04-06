export class NotificationEventDto {
  recipientEmail: string;
  subject: string;
  templateCode: string;
  variables: Record<string, string>;
}
