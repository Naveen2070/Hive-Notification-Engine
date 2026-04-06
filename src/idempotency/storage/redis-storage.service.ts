import { Injectable } from '@nestjs/common';
import { IIdempotencyStorage } from '../../interfaces/idempotency-storage.interface';

@Injectable()
export class RedisIdempotencyStorage implements IIdempotencyStorage {
  async has(messageId: string): Promise<boolean> {
    throw new Error('Redis storage not implemented yet');
  }

  async set(messageId: string, ttlSeconds = 86400): Promise<void> {
    throw new Error('Redis storage not implemented yet');
  }
}
