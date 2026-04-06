import { Inject, Injectable } from '@nestjs/common';
import type { IIdempotencyStorage } from '../interfaces/idempotency-storage.interface';

@Injectable()
export class IdempotencyService {
  constructor(
    @Inject('IDEMPOTENCY_STORAGE') private storage: IIdempotencyStorage,
  ) {}

  async checkAndMark(messageId: string): Promise<boolean> {
    const exists = await this.storage.has(messageId);
    if (exists) {
      return false;
    }
    await this.storage.set(messageId, 86400);
    return true;
  }
}
