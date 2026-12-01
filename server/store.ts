/// <reference types="node" />
import { Redis } from '@upstash/redis';

/**
 * Room storage. Each room is one JSON blob plus a tiny "meta" string
 * (`version|botDueAt`) so polls can usually be answered with a single read.
 */
export interface Store {
  /** Create a room if the code is free. */
  create(code: string, roomJson: string, meta: string): Promise<boolean>;
  getMeta(code: string): Promise<string | null>;
  getRoom(code: string): Promise<{ json: string; meta: string } | null>;
  /** Write only if the stored version still equals `expectedVersion`. */
  cas(code: string, expectedVersion: number, roomJson: string, meta: string): Promise<boolean>;
  /** Record that the holder of `token` is connected. */
  touch(code: string, token: string, now: number): Promise<void>;
  seen(code: string): Promise<Record<string, number>>;
}

export const ROOM_TTL_SECONDS = 60 * 60 * 12;

const k = (code: string) => ({ room: `pres:${code}`, meta: `pres:${code}:m`, seen: `pres:${code}:seen` });

export function versionOf(meta: string): number {
  return Number(meta.split('|')[0]) || 0;
}

// ---------- in-memory (local dev & tests) ----------

export class MemoryStore implements Store {
  private rooms = new Map<string, { json: string; meta: string }>();
  private seenMap = new Map<string, Record<string, number>>();

  async create(code: string, json: string, meta: string) {
    if (this.rooms.has(code)) return false;
    this.rooms.set(code, { json, meta });
    return true;
  }
  async getMeta(code: string) {
    return this.rooms.get(code)?.meta ?? null;
  }
  async getRoom(code: string) {
    return this.rooms.get(code) ?? null;
  }
  async cas(code: string, expected: number, json: string, meta: string) {
    const cur = this.rooms.get(code);
    if (!cur || versionOf(cur.meta) !== expected) return false;
    this.rooms.set(code, { json, meta });
    return true;
  }
  async touch(code: string, token: string, now: number) {
    const m = this.seenMap.get(code) ?? {};
    m[token] = now;
    this.seenMap.set(code, m);
  }
  async seen(code: string) {
    return { ...(this.seenMap.get(code) ?? {}) };
  }
}

// ---------- Upstash Redis (production) ----------

const CAS_SCRIPT = `
local m = redis.call('GET', KEYS[2])
local v = m and string.match(m, '^(%d+)') or '0'
if v ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[4])
redis.call('SET', KEYS[2], ARGV[3], 'EX', ARGV[4])
return 1
`;

export class RedisStore implements Store {
  constructor(private redis: Redis) {}

  async create(code: string, json: string, meta: string) {
    const keys = k(code);
    const ok = await this.redis.set(keys.room, json, { nx: true, ex: ROOM_TTL_SECONDS });
    if (ok !== 'OK') return false;
    await this.redis.set(keys.meta, meta, { ex: ROOM_TTL_SECONDS });
    return true;
  }
  async getMeta(code: string) {
    return (await this.redis.get<string>(k(code).meta)) ?? null;
  }
  async getRoom(code: string) {
    const keys = k(code);
    const [json, meta] = await this.redis.mget<(string | null)[]>(keys.room, keys.meta);
    if (!json || !meta) return null;
    return { json, meta };
  }
  async cas(code: string, expected: number, json: string, meta: string) {
    const keys = k(code);
    const r = await this.redis.eval(CAS_SCRIPT, [keys.room, keys.meta], [String(expected), json, meta, String(ROOM_TTL_SECONDS)]);
    return Number(r) === 1;
  }
  async touch(code: string, token: string, now: number) {
    const key = k(code).seen;
    const p = this.redis.pipeline();
    p.hset(key, { [token]: String(now) });
    p.expire(key, ROOM_TTL_SECONDS);
    await p.exec();
  }
  async seen(code: string) {
    const raw = (await this.redis.hgetall<Record<string, string>>(k(code).seen)) ?? {};
    return Object.fromEntries(Object.entries(raw).map(([t, v]) => [t, Number(v)]));
  }
}

let cached: Store | null | undefined;

/**
 * Upstash credentials come from the Vercel Marketplace integration
 * (UPSTASH_REDIS_REST_* or the legacy KV_REST_API_* names).
 * Without them we fall back to memory locally, but refuse on Vercel,
 * where serverless instances don't share memory.
 */
export function getStore(): Store | null {
  if (cached !== undefined) return cached;
  const env = process.env;
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  if (url && token) {
    cached = new RedisStore(new Redis({ url, token, automaticDeserialization: false }));
  } else if (env.VERCEL) {
    cached = null;
  } else {
    cached = new MemoryStore();
  }
  return cached;
}
