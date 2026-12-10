import mongoose, { Schema } from 'mongoose';
import type { Options, Store, IncrementResponse } from 'express-rate-limit';
import { logger } from '../utils/logger';

/* A rate-limit store that survives a restart and is shared by every instance:
   counters live in MongoDB with a TTL index that drops expired windows. When
   the database is not reachable (or RATE_LIMIT_STORE=memory) it degrades to an
   in-process map so a single-instance dev run still works. */
const rateLimitSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    totalHits: { type: Number, required: true, default: 0 },
    resetTime: { type: Date, required: true },
  },
  { versionKey: false, collection: 'rate_limits' }
);
rateLimitSchema.index({ resetTime: 1 }, { expireAfterSeconds: 0 });

const RateLimitModel = mongoose.models.RateLimit || mongoose.model('RateLimit', rateLimitSchema);

interface MemoryEntry {
  totalHits: number;
  resetTime: Date;
}

export class MongoRateLimitStore implements Store {
  localKeys = false;
  private windowMs: number;
  private keyPrefix: string;
  private memory = new Map<string, MemoryEntry>();
  private useMemoryOnly: boolean;

  constructor(windowMs: number, prefix = 'rl') {
    this.windowMs = windowMs;
    this.keyPrefix = prefix;
    this.useMemoryOnly = String(process.env.RATE_LIMIT_STORE || '').toLowerCase() === 'memory';
  }

  init(_options: Options): void {
    if (this.useMemoryOnly) {
      logger.warn('[RATE LIMIT] in-memory store in use (RATE_LIMIT_STORE=memory)');
    }
  }

  private dbReady(): boolean {
    return !this.useMemoryOnly && mongoose.connection.readyState === 1;
  }

  private memoryIncrement(key: string): IncrementResponse {
    const now = Date.now();
    const entry = this.memory.get(key);
    if (!entry || entry.resetTime.getTime() <= now) {
      const fresh = { totalHits: 1, resetTime: new Date(now + this.windowMs) };
      this.memory.set(key, fresh);
      return fresh;
    }
    entry.totalHits += 1;
    return { totalHits: entry.totalHits, resetTime: entry.resetTime };
  }

  async increment(key: string): Promise<IncrementResponse> {
    const fullKey = `${this.keyPrefix}:${key}`;
    if (!this.dbReady()) return this.memoryIncrement(fullKey);
    const now = Date.now();
    try {
      const doc = await RateLimitModel.findOneAndUpdate(
        { key: fullKey },
        { $inc: { totalHits: 1 }, $setOnInsert: { resetTime: new Date(now + this.windowMs) } },
        { new: true, upsert: true }
      );
      if (doc.resetTime.getTime() <= now) {
        const fresh = await RateLimitModel.findOneAndUpdate(
          { key: fullKey },
          { $set: { totalHits: 1, resetTime: new Date(now + this.windowMs) } },
          { new: true }
        );
        return { totalHits: fresh.totalHits, resetTime: fresh.resetTime };
      }
      return { totalHits: doc.totalHits, resetTime: doc.resetTime };
    } catch (error) {
      logger.warn('[RATE LIMIT] store unavailable, using memory', {
        message: error instanceof Error ? error.message : String(error),
      });
      return this.memoryIncrement(fullKey);
    }
  }

  async decrement(key: string): Promise<void> {
    const fullKey = `${this.keyPrefix}:${key}`;
    const entry = this.memory.get(fullKey);
    if (entry && entry.totalHits > 0) entry.totalHits -= 1;
    if (!this.dbReady()) return;
    try {
      await RateLimitModel.updateOne({ key: fullKey, totalHits: { $gt: 0 } }, { $inc: { totalHits: -1 } });
    } catch {
      /* non-critical */
    }
  }

  async resetKey(key: string): Promise<void> {
    const fullKey = `${this.keyPrefix}:${key}`;
    this.memory.delete(fullKey);
    if (!this.dbReady()) return;
    try {
      await RateLimitModel.deleteOne({ key: fullKey });
    } catch {
      /* non-critical */
    }
  }
}

export default MongoRateLimitStore;
