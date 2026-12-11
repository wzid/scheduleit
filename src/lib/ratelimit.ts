import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { ipAddress } from '@vercel/functions';
import { env } from '$env/dynamic/private';

export const RATE_LIMIT_ERROR = 'You are being rate limited! Please try again later.';

export const limiters = {
  createEvent: Ratelimit.slidingWindow(3, '1 m'),
  recordAvailability: Ratelimit.slidingWindow(10, '1 m'),
  addUser: Ratelimit.slidingWindow(5, '1 m'),
  login: Ratelimit.slidingWindow(5, '1 m')
};

type Algorithm = (typeof limiters)[keyof typeof limiters];

export async function isRateLimited(algorithm: Algorithm, request: Request, identifier: string) {
  // Local E2E runs have no Redis; skip instead of waiting on retries.
  if (env.DISABLE_RATE_LIMIT === '1') return false;

  const ip = ipAddress(request) ?? '127.0.0.1';
  const key = `${ip}:${identifier}`;

  const limiter = new Ratelimit({
    redis: Redis.fromEnv(),
    limiter: algorithm,
    analytics: true
  });

  try {
    const { success } = await limiter.limit(key);
    return !success;
  } catch (error) {
    console.error(`Failed to check rate limit for key \`${key}\``, error);
    return false;
  }
}
