import { ulid } from 'ulidx';
import { AppError } from '../../lib/errors';
import type { MediaStore } from '../../lib/media';

export const UPLOAD_KINDS = ['dish'] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

const TYPES = {
  'image/jpeg': {
    ext: 'jpg',
    magic: (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/png': {
    ext: 'png',
    magic: (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  },
  'image/webp': {
    ext: 'webp',
    magic: (b: Uint8Array) =>
      String.fromCharCode(...b.slice(0, 4)) === 'RIFF' &&
      String.fromCharCode(...b.slice(8, 12)) === 'WEBP',
  },
} as const;
type PhotoType = keyof typeof TYPES;

const isPhotoType = (t: string): t is PhotoType => t in TYPES;

/** `dish/<userId>/<ulid>.jpg`; ownership is the user segment. */
export const ownsKey = (key: string, kind: UploadKind, userId: string) =>
  key.startsWith(`${kind}/${userId}/`) && !key.includes('..');

export const mediaPath = (key: string | null) => (key ? `/v1/media/${key}` : null);

export async function storePhoto(
  store: MediaStore,
  kind: UploadKind,
  userId: string,
  contentType: string,
  contentLength: number | null,
  body: ReadableStream | null,
) {
  const type = contentType.split(';')[0]!.trim().toLowerCase();
  if (!isPhotoType(type)) {
    throw new AppError('UNSUPPORTED_MEDIA', 415, 'Send a JPEG, PNG or WebP photo');
  }
  if (contentLength !== null && contentLength > MAX_PHOTO_BYTES) {
    throw new AppError('PAYLOAD_TOO_LARGE', 413, 'Photos can be up to 2 MB');
  }
  const bytes = new Uint8Array(await new Response(body).arrayBuffer());
  if (bytes.length === 0) throw new AppError('VALIDATION_FAILED', 400, 'Empty upload');
  if (bytes.length > MAX_PHOTO_BYTES) {
    throw new AppError('PAYLOAD_TOO_LARGE', 413, 'Photos can be up to 2 MB');
  }
  if (!TYPES[type].magic(bytes)) {
    throw new AppError('UNSUPPORTED_MEDIA', 415, "The file isn't the image type it claims to be");
  }
  const key = `${kind}/${userId}/${ulid()}.${TYPES[type].ext}`;
  await store.put(key, bytes, type);
  return { key };
}

/** Only kinds that are safe to show to anyone with the link. */
export const isPublicKey = (key: string) =>
  UPLOAD_KINDS.some((k) => key.startsWith(`${k}/`)) && !key.includes('..');
