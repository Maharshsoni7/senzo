import { createRoute, z } from '@hono/zod-openapi';
import { Problem } from '@senzo/schemas';
import { Hono } from 'hono';
import type { AppEnv } from '../../env';
import { createRouter } from '../../lib/router';
import { requireAuth } from '../../middleware/auth';
import { isPublicKey, storePhoto, UPLOAD_KINDS } from './service';

const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: Problem } },
});

// Raw image body, so it's left out of OpenAPI; apps call the hand-written `uploadPhoto` in @senzo/api-client.
export const uploadRoutes = createRouter().openapi(
  createRoute({
    method: 'post',
    path: '/',
    operationId: 'uploadPhoto',
    hide: true,
    summary: 'Store a photo (raw JPEG, PNG or WebP body, up to 2 MB); returns its key',
    tags: ['uploads'],
    security: [{ bearer: [] }],
    middleware: [requireAuth],
    request: { query: z.object({ kind: z.enum(UPLOAD_KINDS) }) },
    responses: {
      201: {
        description: 'Stored',
        content: { 'application/json': { schema: z.object({ key: z.string() }) } },
      },
      401: problem('Not signed in'),
      413: problem('Over 2 MB (PAYLOAD_TOO_LARGE)'),
      415: problem('Not a JPEG, PNG or WebP (UNSUPPORTED_MEDIA)'),
    },
  }),
  async (c) => {
    const length = c.req.header('content-length');
    return c.json(
      await storePhoto(
        c.env.MEDIA,
        c.req.valid('query').kind,
        c.get('userId')!,
        c.req.header('content-type') ?? '',
        length ? Number(length) : null,
        c.req.raw.body,
      ),
      201,
    );
  },
);

// Keys hold slashes, so this is a plain wildcard route outside the OpenAPI spec.
export const mediaRoutes = new Hono<AppEnv>().get('/*', async (c) => {
  const key = decodeURIComponent(c.req.path.replace(/^\/v1\/media\//, ''));
  if (!isPublicKey(key)) return c.notFound();
  const object = await c.env.MEDIA.get(key);
  if (!object) return c.notFound();
  return new Response(object.body, {
    headers: {
      'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: object.httpEtag,
    },
  });
});
