import { Module } from '@nestjs/common';
import { IdempotencyService } from './idempotency.service';
import { InMemoryIdempotencyStorage } from './storage/in-memory-storage.service';

@Module({
  providers: [
    IdempotencyService,
    {
      provide: 'IDEMPOTENCY_STORAGE',
      useClass: InMemoryIdempotencyStorage,
    },
  ],
  exports: [IdempotencyService],
})
export class IdempotencyModule {}
