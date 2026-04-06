import { Injectable } from '@nestjs/common';
import type { IIdempotencyStorage } from '../../interfaces/idempotency-storage.interface';

@Injectable()
export class RedisIdempotencyStorage implements IIdempotencyStorage {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async has(_messageId: string): Promise<boolean> {
    return Promise.reject(new Error('Redis storage not implemented yet'));
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async set(_messageId: string, _ttlSeconds = 86400): Promise<void> {
    return Promise.reject(new Error('Redis storage not implemented yet'));
  }
}
