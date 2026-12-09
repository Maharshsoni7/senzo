import {
  ApiError,
  cancelMyBooking,
  getCancellationQuote,
  getMyBooking,
  type BookingDetail,
  type CancellationQuote,
} from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import ChangeBooking from '../app/booking/[id]/change';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  getMyBooking: jest.fn(),
  getCancellationQuote: jest.fn(),
  cancelMyBooking: jest.fn(),
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), navigate: jest.fn() },
  useLocalSearchParams: () => ({ id: 'bk_sz1051' }),
}));

const booking = {
  id: 'bk_sz1051',
  code: 'SZ-1051',
  state: 'confirmed',
  subStatus: null,
  startsAt: '2026-12-19T14:00:00.000Z',
  chef: { id: 'c', slug: 'ananya-mehta', displayName: 'Ananya Mehta', figure: null },
} as BookingDetail;

const quote = (over: Partial<CancellationQuote> = {}): CancellationQuote => ({
  window: 'half',
  paidPaise: 1_097_600,
  refund: { totalPaise: 540_000, toCardPaise: 540_000, toWalletPaise: 0 },
  fullRefundUntil: '2026-12-17T14:00:00.000Z',
  halfRefundUntil: '2026-12-18T14:00:00.000Z',
  ...over,
});

async function renderScreen() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(
    <QueryClientProvider client={client}>
      <ChangeBooking />
    </QueryClientProvider>,
  );
}
const wait = { timeout: 5000 };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getMyBooking).mockResolvedValue(booking);
});

describe('Change booking (G16)', () => {
  it('shows the server refund and cancels with a reason and an Idempotency-Key', async () => {
    jest.mocked(getCancellationQuote).mockResolvedValue(quote());
    jest.mocked(cancelMyBooking).mockResolvedValue({
      booking: { ...booking, state: 'cancelled' },
      refund: quote().refund,
    });
    await renderScreen();

    expect(await screen.findByText('YOU ARE HERE', {}, wait)).toBeTruthy();
    expect(screen.getByText('₹5,576')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Plans changed' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel & refund ₹5,400' }));

    expect(await screen.findByText('Booking cancelled · refund started', {}, wait)).toBeTruthy();
    const [id, body, options] = jest.mocked(cancelMyBooking).mock.calls[0]!;
    expect(id).toBe('bk_sz1051');
    expect(body).toEqual({ reason: 'Plans changed' });
    expect((options?.headers as Record<string, string>)['Idempotency-Key']).toMatch(/^bk_sz1051-/);
  });

  it('offers a plain cancel when nothing comes back', async () => {
    jest
      .mocked(getCancellationQuote)
      .mockResolvedValue(
        quote({ window: 'none', refund: { totalPaise: 0, toCardPaise: 0, toWalletPaise: 0 } }),
      );
    await renderScreen();
    expect(await screen.findByRole('button', { name: 'Cancel booking' }, wait)).toBeTruthy();
  });

  it('explains when the booking can no longer be cancelled', async () => {
    jest
      .mocked(getCancellationQuote)
      .mockRejectedValue(
        new ApiError(409, { type: 'x', title: 'x', status: 409, code: 'POLICY_WINDOW_CLOSED' }),
      );
    await renderScreen();
    expect(await screen.findByText('Can’t cancel now', {}, wait)).toBeTruthy();
  });
});
