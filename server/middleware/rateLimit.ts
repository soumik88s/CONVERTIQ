import type { NextFunction, Request, Response } from 'express';

interface RateBucket {
  timestamps: number[];
}

export function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const clientIp =
      req.header('x-forwarded-for')?.split(',')[0].trim() || req.ip || 'unknown';

    const bucket = buckets.get(clientIp) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < options.windowMs);

    if (bucket.timestamps.length >= options.maxRequests) {
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((options.windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Too many requests. Please wait ${retryAfterSec} seconds before retrying.`,
        code: 'RATE_LIMIT_EXCEEDED',
      });
      return;
    }

    bucket.timestamps.push(now);
    buckets.set(clientIp, bucket);

    // Prevent unbounded map growth across long-lived server processes
    if (buckets.size > 5000) {
      for (const [key, entry] of buckets.entries()) {
        if (entry.timestamps.every((ts) => now - ts >= options.windowMs)) {
          buckets.delete(key);
        }
      }
    }

    next();
  };
}
