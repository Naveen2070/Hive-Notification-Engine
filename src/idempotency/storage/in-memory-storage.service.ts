import { Injectable } from '@nestjs/common';
import type { IIdempotencyStorage } from '../../interfaces/idempotency-storage.interface';

@Injectable()
export class InMemoryIdempotencyStorage implements IIdempotencyStorage {
  private cache = new Map<string, Date>();
  private cleanupInterval: NodeJS.Timeout;

  constructor() {
    this.cleanupInterval = setInterval(() => this.cleanup(), 3600000);
  }

  async has(messageId: string): Promise<boolean> {
    const expiresAt = this.cache.get(messageId);
    if (!expiresAt) return Promise.resolve(false);
    const now = new Date();
    if (expiresAt < now) {
      this.cache.delete(messageId);
      return Promise.resolve(false);
    }
    return Promise.resolve(true);
  }

  async set(messageId: string, ttlSeconds = 86400): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    this.cache.set(messageId, expiresAt);
    return Promise.resolve();
  }

  private cleanup(): void {
    const now = new Date();
    for (const [key, expiresAt] of this.cache.entries()) {
      if (expiresAt < now) this.cache.delete(key);
    }
  }
}
