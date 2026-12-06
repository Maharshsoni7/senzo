import type { Bindings } from '../env';

export interface MediaStore {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<{ body: ReadableStream | ArrayBuffer; contentType: string } | null>;
  exists(key: string): Promise<boolean>;
  delete(key: string): Promise<void>;
}

const FALLBACK_TYPE = 'application/octet-stream';

export function kvStore(kv: KVNamespace): MediaStore {
  return {
    put: (key, bytes, contentType) => kv.put(key, bytes, { metadata: { contentType } }),
    async get(key) {
      const hit = await kv.getWithMetadata<{ contentType?: string }>(key, 'arrayBuffer');
      if (hit.value === null) return null;
      return { body: hit.value, contentType: hit.metadata?.contentType ?? FALLBACK_TYPE };
    },
    // A read, not a list: the free plan allows 1,000 lists a day.
    async exists(key) {
      const stream = await kv.get(key, 'stream');
      if (!stream) return false;
      await stream.cancel();
      return true;
    },
    delete: (key) => kv.delete(key),
  };
}

export function r2Store(bucket: R2Bucket): MediaStore {
  return {
    async put(key, bytes, contentType) {
      await bucket.put(key, bytes, { httpMetadata: { contentType } });
    },
    async get(key) {
      const object = await bucket.get(key);
      if (!object) return null;
      return { body: object.body, contentType: object.httpMetadata?.contentType ?? FALLBACK_TYPE };
    },
    exists: async (key) => (await bucket.head(key)) !== null,
    delete: (key) => bucket.delete(key),
  };
}

/** R2 once `MEDIA` is bound (needs a card on the account, D22); Workers KV until then. */
export function mediaStore(env: Pick<Bindings, 'MEDIA' | 'MEDIA_KV'>) {
  if (env.MEDIA) return r2Store(env.MEDIA);
  if (env.MEDIA_KV) return kvStore(env.MEDIA_KV);
  throw new Error('No media storage bound (MEDIA or MEDIA_KV)');
}
