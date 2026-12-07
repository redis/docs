/**
 * Token Bucket Rate Limiter
 *
 * A Redis-based token bucket rate limiter implementation using Lua scripts
 * for atomic operations.
 *
 * The token bucket algorithm allows requests at a controlled rate by maintaining
 * a bucket of tokens that refills over time. Each request consumes a token, and
 * requests are denied when the bucket is empty.
 *
 * @module tokenBucket
 */

// Lua script for atomic token bucket operations
const TOKEN_BUCKET_SCRIPT = `
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local refill_rate = tonumber(ARGV[2])
local refill_interval = tonumber(ARGV[3])
local now = tonumber(ARGV[4])

-- Get current state or initialize
local bucket = redis.call('HMGET', key, 'tokens', 'last_refill')
local tokens = tonumber(bucket[1])
local last_refill = tonumber(bucket[2])

-- Initialize if this is the first request
if tokens == nil then
    tokens = capacity
    last_refill = now
end

-- Calculate token refill
local time_passed = now - last_refill
local refills = math.floor(time_passed / refill_interval)

if refills > 0 then
    tokens = math.min(capacity, tokens + (refills * refill_rate))
    last_refill = last_refill + (refills * refill_interval)
end

-- Try to consume a token
local allowed = 0
if tokens >= 1 then
    tokens = tokens - 1
    allowed = 1
end

-- Update state
redis.call('HMSET', key, 'tokens', tokens, 'last_refill', last_refill)

-- Return result: allowed (1 or 0) and remaining tokens
return {allowed, tokens}
`;

/**
 * Token bucket rate limiter using Redis for distributed rate limiting.
 *
 * The token bucket maintains a fixed capacity of tokens that refill at a
 * constant rate. Each request consumes one token. When the bucket is empty,
 * requests are denied until tokens refill.
 *
 * @example
 * const Redis = require('ioredis');
 * const { TokenBucket } = require('./tokenBucket');
 *
 * const client = new Redis();
 *
 * const limiter = new TokenBucket({
 *   capacity: 10,
 *   refillRate: 1,
 *   refillInterval: 1.0,
 *   redisClient: client
 * });
 *
 * const { allowed, remaining } = await limiter.allow('user:123');
 * if (allowed) {
 *   console.log(`Request allowed. ${remaining} tokens remaining.`);
 * } else {
 *   console.log('Request denied. Rate limit exceeded.');
 * }
 */
class TokenBucket {
  /**
   * Create a new TokenBucket rate limiter.
   *
   * @param {Object} options - Configuration options.
   * @param {number} [options.capacity=10] - Maximum number of tokens in the bucket.
   * @param {number} [options.refillRate=1] - Number of tokens added per refill interval.
   * @param {number} [options.refillInterval=1.0] - Time in seconds between refills.
   * @param {import('ioredis').Redis} options.redisClient - ioredis client instance.
   */
  constructor({ capacity = 10, refillRate = 1, refillInterval = 1.0, redisClient } = {}) {
    if (!redisClient) {
      throw new Error("A redisClient is required.");
    }
    this.capacity = capacity;
    this.refillRate = refillRate;
    this.refillInterval = refillInterval;
    this.redis = redisClient;

    // defineCommand() registers the script as a client method. ioredis
    // calls EVALSHA first and falls back to EVAL if the script is not in
    // the server's script cache.
    if (typeof this.redis.tokenBucket !== "function") {
      this.redis.defineCommand("tokenBucket", {
        numberOfKeys: 1,
        lua: TOKEN_BUCKET_SCRIPT,
      });
    }
  }

  /**
   * Check if a request should be allowed for the given key.
   *
   * @param {string} key - The rate limit key (e.g., 'user:123', 'api:endpoint:xyz').
   * @returns {Promise<{allowed: boolean, remaining: number}>} Result with allowed status and remaining tokens.
   *
   * @example
   * const { allowed, remaining } = await limiter.allow('user:123');
   * console.log(`Allowed: ${allowed}, Remaining: ${remaining}`);
   */
  async allow(key) {
    const now = Date.now() / 1000; // Current time in seconds

    const result = await this.redis.tokenBucket(
      key,
      String(this.capacity),
      String(this.refillRate),
      String(this.refillInterval),
      String(now)
    );

    const allowed = Boolean(result[0]);
    const remaining = Number(result[1]);

    return { allowed, remaining };
  }
}

module.exports = { TokenBucket, TOKEN_BUCKET_SCRIPT };
