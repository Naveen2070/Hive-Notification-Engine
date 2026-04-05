export interface IMailerService {
  sendTemplatedEmail(
    to: string,
    subject: string,
    templateCode: string,
    variables: Record<string, string>,
  ): Promise<void>;
}
