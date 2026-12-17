"use strict";

const { randomBytes } = require("crypto");

const RESERVED_SESSION_FIELDS = new Set([
  "created_at",
  "last_accessed_at",
  "session_ttl",
]);

// A MULTI/EXEC transaction in ioredis resolves to an array of
// [error, result] pairs, one per queued command, rather than throwing when a
// single command fails. This helper returns just the results and throws on
// the first command error.
async function execResults(multi) {
  const replies = await multi.exec();
  return replies.map(([err, result]) => {
    if (err) {
      throw err;
    }
    return result;
  });
}

class RedisSessionStore {
  constructor({ redisClient, prefix = "session:", ttl = 1800 } = {}) {
    if (!redisClient) {
      throw new Error("An ioredis client is required.");
    }

    this.redis = redisClient;
    this.prefix = prefix;
    this.ttl = this._normalizeTtl(ttl);
  }

  _normalizeTtl(ttl = this.ttl) {
    const normalized = Number.parseInt(ttl, 10);
    if (!Number.isInteger(normalized) || normalized < 1) {
      throw new Error("TTL must be at least 1 second");
    }
    return normalized;
  }

  _sessionKey(sessionId) {
    return `${this.prefix}${sessionId}`;
  }

  _timestamp() {
    return new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");
  }

  _isValidSession(session) {
    if (!session || Object.keys(session).length === 0) {
      return false;
    }

    return [...RESERVED_SESSION_FIELDS].every((field) =>
      Object.prototype.hasOwnProperty.call(session, field)
    );
  }

  async createSession(data = {}, ttl = undefined) {
    const sessionId = randomBytes(32).toString("base64url");
    const key = this._sessionKey(sessionId);
    const now = this._timestamp();
    const sessionTtl = this._normalizeTtl(ttl);
    const payload = {};

    for (const [field, value] of Object.entries(data)) {
      if (!RESERVED_SESSION_FIELDS.has(field)) {
        payload[field] = String(value);
      }
    }

    payload.created_at = now;
    payload.last_accessed_at = now;
    payload.session_ttl = String(sessionTtl);

    await execResults(this.redis.multi().hset(key, payload).expire(key, sessionTtl));
    return sessionId;
  }

  async getConfiguredTtl(sessionId) {
    const storedTtl = await this.redis.hget(
      this._sessionKey(sessionId),
      "session_ttl"
    );

    if (storedTtl === null) {
      return null;
    }

    return this._normalizeTtl(storedTtl);
  }

  async getSession(sessionId, refreshTtl = true) {
    const key = this._sessionKey(sessionId);
    const session = await this.redis.hgetall(key);
    if (!this._isValidSession(session)) {
      return null;
    }

    if (!refreshTtl) {
      return session;
    }

    const sessionTtl = this._normalizeTtl(session.session_ttl);
    const now = this._timestamp();
    const [, , refreshedSession] = await execResults(
      this.redis
        .multi()
        .hset(key, { last_accessed_at: now })
        .expire(key, sessionTtl)
        .hgetall(key)
    );

    return this._isValidSession(refreshedSession) ? refreshedSession : null;
  }

  async updateSession(sessionId, data) {
    const key = this._sessionKey(sessionId);
    const session = await this.redis.hgetall(key);
    if (!this._isValidSession(session)) {
      return false;
    }

    const payload = {};
    for (const [field, value] of Object.entries(data)) {
      if (!RESERVED_SESSION_FIELDS.has(field)) {
        payload[field] = String(value);
      }
    }

    if (Object.keys(payload).length === 0) {
      return true;
    }

    payload.last_accessed_at = this._timestamp();
    const sessionTtl = this._normalizeTtl(session.session_ttl);

    await execResults(this.redis.multi().hset(key, payload).expire(key, sessionTtl));
    return true;
  }

  async incrementField(sessionId, field, amount = 1) {
    const key = this._sessionKey(sessionId);
    const session = await this.redis.hgetall(key);
    if (!this._isValidSession(session)) {
      return null;
    }

    const sessionTtl = this._normalizeTtl(session.session_ttl);
    const [newValue] = await execResults(
      this.redis
        .multi()
        .hincrby(key, field, amount)
        .hset(key, { last_accessed_at: this._timestamp() })
        .expire(key, sessionTtl)
    );

    return Number(newValue);
  }

  async setSessionTtl(sessionId, ttl) {
    const key = this._sessionKey(sessionId);
    const session = await this.redis.hgetall(key);
    if (!this._isValidSession(session)) {
      return false;
    }

    const sessionTtl = this._normalizeTtl(ttl);
    await execResults(
      this.redis
        .multi()
        .hset(key, {
          session_ttl: String(sessionTtl),
          last_accessed_at: this._timestamp(),
        })
        .expire(key, sessionTtl)
    );

    return true;
  }

  async deleteSession(sessionId) {
    return (await this.redis.del(this._sessionKey(sessionId))) === 1;
  }

  async getTtl(sessionId) {
    return Number(await this.redis.ttl(this._sessionKey(sessionId)));
  }
}

module.exports = { RedisSessionStore, RESERVED_SESSION_FIELDS };
