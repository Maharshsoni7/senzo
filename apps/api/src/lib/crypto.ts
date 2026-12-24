const encoder = new TextEncoder();

async function hmacBytes(secret: string, message: string) {
  if (!secret) throw new Error('HMAC secret not set (OTP_PEPPER?)');
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}

export async function hmacSha256Hex(secret: string, message: string) {
  return [...(await hmacBytes(secret, message))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hmacSha256(secret: string, message: string) {
  return toBase64Url(await hmacBytes(secret, message));
}

/** n digits keyed on `message`; the same inputs always give the same code. */
export async function hmacDigits(secret: string, message: string, n: number) {
  const bytes = await hmacBytes(secret, message);
  const value = new DataView(bytes.buffer).getUint32(0);
  // Modulo bias is under 1e-5 for n ≤ 4.
  return String(value % 10 ** n).padStart(n, '0');
}

export function randomToken(bytes = 32) {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** Uniform n-digit code; rejection sampling avoids modulo bias. */
export function randomDigits(n: number) {
  const max = 10 ** n;
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0]! >= limit);
  return String(buf[0]! % max).padStart(n, '0');
}

/** Constant-time compare for equal-length strings. */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function toBase64Url(bytes: Uint8Array) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

const keyCache = new Map<string, Promise<CryptoKey>>();
function fieldKey(base64Key: string) {
  if (!base64Key) throw new Error('FIELD_ENC_KEY not set');
  let key = keyCache.get(base64Key);
  if (!key) {
    const raw = Uint8Array.from(atob(base64Key), (c) => c.charCodeAt(0));
    if (raw.length !== 32) throw new Error('FIELD_ENC_KEY must be 32 bytes, base64');
    key = crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    keyCache.set(base64Key, key);
  }
  return key;
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** AES-GCM for `*_enc` columns: "<iv>.<ciphertext>", both base64. */
export async function encryptField(base64Key: string, plain: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await fieldKey(base64Key),
    encoder.encode(plain),
  );
  return `${b64(iv)}.${b64(new Uint8Array(sealed))}`;
}

/** Throws if the value was changed or sealed with another key. */
export async function decryptField(base64Key: string, sealed: string) {
  const [iv, body] = sealed.split('.');
  if (!iv || !body) throw new Error('Not an encrypted field');
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: unb64(iv) },
    await fieldKey(base64Key),
    unb64(body),
  );
  return new TextDecoder().decode(plain);
}
