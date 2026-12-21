/**
 * In-process cache for rendered public screens.
 *
 * Key = `${tenantId}:${liveVersion}:${country}` - a new publish/rollback changes the key by
 * itself, and a reseed changes the tenantId. Content edits (archive, date changes) don't
 * change the key, so content writes call `invalidateTenant`. Entries expire at the exact next
 * availability boundary (or after 60 s), so a cached body never outlives a start or end time.
 *
 * Single-instance only: with several API instances, use Redis + pub/sub invalidation.
 */
export interface CachedScreen {
  body: unknown;
  etag: string;
  expiresAtMs: number;
}

const MAX_ENTRIES = 5_000;

class PublicCache {
  private readonly entries = new Map<string, CachedScreen>();

  key(tenantId: string, version: number, country: string): string {
    return `${tenantId}:${version}:${country}`;
  }

  get(key: string, nowMs: number): CachedScreen | undefined {
    const hit = this.entries.get(key);
    if (!hit) return undefined;
    if (hit.expiresAtMs <= nowMs) {
      this.entries.delete(key);
      return undefined;
    }
    return hit;
  }

  set(key: string, value: CachedScreen): void {
    if (this.entries.size >= MAX_ENTRIES) {
      // Map keeps insertion order: drop the oldest entry.
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, value);
  }

  invalidateTenant(tenantId: string): void {
    const prefix = `${tenantId}:`;
    for (const key of this.entries.keys()) if (key.startsWith(prefix)) this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }
}

export const publicCache = new PublicCache();
