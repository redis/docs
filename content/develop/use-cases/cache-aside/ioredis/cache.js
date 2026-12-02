"use strict";

const { randomBytes } = require("crypto");

const ACQUIRE_LOCK_SCRIPT = `
if redis.call('SET', KEYS[1], ARGV[1], 'NX', 'PX', ARGV[2]) then
    return 1
end
return 0
`;

const RELEASE_LOCK_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
end
return 0
`;

class RedisCache {
  constructor({
    redisClient,
    prefix = "cache:product:",
    ttl = 30,
    lockTtlMs = 2000,
    waitPollMs = 25,
  } = {}) {
    if (!redisClient) {
      throw new Error("An ioredis client is required.");
    }
    this.redis = redisClient;
    this.prefix = prefix;
    this.ttl = ttl;
    this.lockTtlMs = lockTtlMs;
    this.waitPollMs = waitPollMs;

    this._stats = { hits: 0, misses: 0, stampedesSuppressed: 0 };
  }

  _cacheKey(id) {
    return `${this.prefix}${id}`;
  }

  _lockKey(id) {
    return `lock:${this.prefix}${id}`;
  }

  async get(entityId, loader) {
    const cacheKey = this._cacheKey(entityId);

    const started = process.hrtime.bigint();
    const cached = await this.redis.hgetall(cacheKey);
    const redisLatencyMs = Number(process.hrtime.bigint() - started) / 1e6;

    if (cached && Object.keys(cached).length > 0) {
      this._stats.hits += 1;
      return { record: cached, hit: true, redisLatencyMs };
    }

    this._stats.misses += 1;
    const record = await this._loadWithSingleFlight(entityId, loader);
    return { record, hit: false, redisLatencyMs };
  }

  async _loadWithSingleFlight(entityId, loader) {
    const cacheKey = this._cacheKey(entityId);
    const lockKey = this._lockKey(entityId);
    const token = randomBytes(8).toString("hex");

    const acquired = await this.redis.eval(
      ACQUIRE_LOCK_SCRIPT,
      1,
      lockKey,
      token,
      String(this.lockTtlMs)
    );

    if (acquired === 1) {
      try {
        const record = await loader(entityId);
        if (record == null) {
          return null;
        }
        const multi = this.redis.multi();
        multi.del(cacheKey);
        multi.hset(cacheKey, record);
        multi.expire(cacheKey, this.ttl);
        // exec() resolves to [error, result] pairs, so check for failures.
        const replies = await multi.exec();
        const failed = replies.find(([err]) => err);
        if (failed) {
          throw failed[0];
        }
        return record;
      } finally {
        await this.redis.eval(RELEASE_LOCK_SCRIPT, 1, lockKey, token);
      }
    }

    this._stats.stampedesSuppressed += 1;

    const deadline = Date.now() + this.lockTtlMs;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, this.waitPollMs));
      const cached = await this.redis.hgetall(cacheKey);
      if (cached && Object.keys(cached).length > 0) {
        return cached;
      }
    }
    return loader(entityId);
  }

  async invalidate(entityId) {
    const deleted = await this.redis.del(this._cacheKey(entityId));
    return deleted === 1;
  }

  async updateField(entityId, field, value) {
    const cacheKey = this._cacheKey(entityId);
    while (true) {
      await this.redis.watch(cacheKey);
      const exists = await this.redis.exists(cacheKey);
      if (!exists) {
        await this.redis.unwatch();
        return false;
      }
      const replies = await this.redis
        .multi()
        .hset(cacheKey, field, String(value))
        .expire(cacheKey, this.ttl)
        .exec();
      // exec() resolves to null if the watched key changed. Retry.
      if (replies === null) {
        continue;
      }
      const failed = replies.find(([err]) => err);
      if (failed) {
        throw failed[0];
      }
      return true;
    }
  }

  async ttlRemaining(entityId) {
    return this.redis.ttl(this._cacheKey(entityId));
  }

  stats() {
    const total = this._stats.hits + this._stats.misses;
    const hitRate = total > 0 ? Math.round((1000 * this._stats.hits) / total) / 10 : 0;
    return {
      hits: this._stats.hits,
      misses: this._stats.misses,
      stampedes_suppressed: this._stats.stampedesSuppressed,
      hit_rate_pct: hitRate,
    };
  }

  resetStats() {
    this._stats.hits = 0;
    this._stats.misses = 0;
    this._stats.stampedesSuppressed = 0;
  }
}

module.exports = { RedisCache };
