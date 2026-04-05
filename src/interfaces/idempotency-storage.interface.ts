export interface IIdempotencyStorage {
  has(messageId: string): Promise<boolean>;
  set(messageId: string, ttlSeconds?: number): Promise<void>;
}
