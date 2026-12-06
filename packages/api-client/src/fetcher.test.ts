import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, configureApiClient, mediaUrl, uploadPhoto } from './fetcher';
import { logout, verifyOtp } from './generated/senzo';

const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal('fetch', fetchMock);

afterEach(() => fetchMock.mockReset());

describe('senzoFetch', () => {
  it('prefixes the base URL and sends the bearer token', async () => {
    configureApiClient({ baseUrl: 'https://api.test', getAccessToken: () => 'tok' });
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await logout();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/v1/auth/logout');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer tok');
  });

  it('turns problem+json into an ApiError with the stable code', async () => {
    configureApiClient({ baseUrl: '' });
    fetchMock.mockResolvedValue(
      Response.json(
        {
          type: 't',
          title: 'OTP_INVALID',
          status: 422,
          code: 'OTP_INVALID',
          detail: '4 tries left',
        },
        { status: 422 },
      ),
    );
    const err = await verifyOtp({
      phone: '9876543210',
      code: '000000',
      device: { platform: 'android', app: 'guest' },
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 422, code: 'OTP_INVALID', message: '4 tries left' });
  });
});

describe('uploadPhoto and mediaUrl', () => {
  it('posts the raw photo with its type and the bearer token', async () => {
    configureApiClient({ baseUrl: 'https://api.test', getAccessToken: () => 'tok' });
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ key: 'dish/u1/x.jpg' }), { status: 201 }),
    );
    const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });

    await expect(uploadPhoto('dish', photo, 'image/jpeg')).resolves.toEqual({
      key: 'dish/u1/x.jpg',
    });
    const [url, init] = fetchMock.mock.calls.at(-1)!;
    expect(url).toBe('https://api.test/v1/uploads?kind=dish');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(photo);
    const headers = new Headers(init?.headers);
    expect(headers.get('content-type')).toBe('image/jpeg');
    expect(headers.get('authorization')).toBe('Bearer tok');
  });

  it('builds full media URLs', () => {
    configureApiClient({ baseUrl: 'https://api.test' });
    expect(mediaUrl('/v1/media/dish/u1/x.jpg')).toBe('https://api.test/v1/media/dish/u1/x.jpg');
    expect(mediaUrl(null)).toBeNull();
  });
});
