import {
  ApiError,
  createBooking,
  createQuote,
  devPayOrder,
  getBookingPayment,
  getMyBooking,
  listAddresses,
  verifyBookingPayment,
  type Quote,
} from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import Checkout from '../app/book/checkout';
import Confirmed from '../app/booking/[id]/confirmed';
import { useDraft } from '../features/booking/draft';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  createQuote: jest.fn(),
  listAddresses: jest.fn(),
  createBooking: jest.fn(),
  devPayOrder: jest.fn(),
  verifyBookingPayment: jest.fn(),
  getBookingPayment: jest.fn(),
  getMyBooking: jest.fn(),
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({ id: 'bk_1' }),
}));

const quote: Quote = {
  menuId: 'menu_gc',
  chefId: 'chef_ananya',
  guests: 6,
  foodRule: 'regular',
  groceriesBy: 'chef',
  band: { minGuests: 2, maxGuests: 20, pricePerGuestPaise: 180_000 },
  items: [],
  addons: [],
  perGuestPaise: 180_000,
  groceriesSavingPerGuestPaise: 0,
  oneOffs: [],
  menuTotalPaise: 1_080_000,
  minimumPaise: 400_000,
  bookable: true,
  convenienceFeePaise: 847,
  convenienceFeeGstPaise: 153,
  processingFeePaise: 26_200,
  promo: null,
  totalPaise: 1_107_200,
  warnings: [],
};

const created = {
  bookingId: 'bk_1',
  code: 'SZ-1053',
  razorpayOrderId: 'order_fake_1',
  amountPaise: 1_107_200,
  keyId: 'rzp_test_fake',
  fake: true,
  expiresAt: 0,
};

async function show(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  return await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  useDraft
    .getState()
    .startMenu(
      { id: 'chef_ananya', slug: 'ananya-mehta', name: 'Ananya Mehta' },
      `m${Math.random()}`,
      2,
    );
  useDraft.setState({ menuId: 'menu_gc', date: '2027-01-09', slot: 'dinner' });
  jest.mocked(listAddresses).mockResolvedValue({
    items: [{ id: 'addr_home', label: 'home', area: 'Prahlad Nagar' }],
  } as never);
  jest.mocked(createQuote).mockResolvedValue(quote);
});

describe('Checkout (G09)', () => {
  it('shows the server price with the ₹10 platform fee and processing', async () => {
    await show(<Checkout />);
    expect(await screen.findByText('₹11,072')).toBeTruthy();
    expect(screen.getByText('₹10')).toBeTruthy();
    expect(screen.getByText('₹262')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pay ₹11,072' })).toBeEnabled();
  });

  it('books, pays through the dev API without keys, verifies, then opens G10', async () => {
    jest.mocked(createBooking).mockResolvedValue(created);
    const sdk = {
      razorpayOrderId: 'order_fake_1',
      razorpayPaymentId: 'pay_1',
      razorpaySignature: 's',
    };
    jest.mocked(devPayOrder).mockResolvedValue(sdk);
    jest
      .mocked(verifyBookingPayment)
      .mockResolvedValue({ bookingId: 'bk_1', state: 'requested', paid: true });

    await show(<Checkout />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Pay ₹11,072' }));

    await screen.findByRole('button', { name: 'Pay ₹11,072' });
    expect(createBooking).toHaveBeenCalledWith(
      expect.objectContaining({ menuId: 'menu_gc', addressId: 'addr_home', date: '2027-01-09' }),
      { headers: { 'Idempotency-Key': expect.stringMatching(/^co-/) } },
    );
    expect(jest.mocked(createBooking).mock.calls[0]![0]).not.toHaveProperty('totalPaise');
    expect(verifyBookingPayment).toHaveBeenCalledWith('bk_1', sdk);
    expect(router.replace).toHaveBeenCalledWith('/booking/bk_1/confirmed');
  });

  it('says so when the slot went to someone else', async () => {
    jest
      .mocked(createBooking)
      .mockRejectedValue(new ApiError(409, { code: 'SLOT_LOCKED' } as never));
    await show(<Checkout />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Pay ₹11,072' }));
    expect(
      await screen.findByText('Someone just booked this slot. Pick another time.'),
    ).toBeTruthy();
  });
});

describe('Booked (G10)', () => {
  it('waits for the payment to be confirmed', async () => {
    jest
      .mocked(getBookingPayment)
      .mockResolvedValue({ bookingId: 'bk_1', state: 'payment_pending', paid: false });
    await show(<Confirmed />);
    expect(await screen.findByText('Confirming your payment…')).toBeTruthy();
  });

  it('shows what was paid and that the chef has 2 hours to accept', async () => {
    jest
      .mocked(getBookingPayment)
      .mockResolvedValue({ bookingId: 'bk_1', state: 'requested', paid: true });
    jest.mocked(getMyBooking).mockResolvedValue({
      id: 'bk_1',
      code: 'SZ-1053',
      state: 'requested',
      chef: { displayName: 'Ananya Mehta' },
      price: { totalPaise: 1_107_200 },
    } as never);
    await show(<Confirmed />);
    expect(await screen.findByText('₹11,072 paid · SZ-1053')).toBeTruthy();
    expect(screen.getByText('Waiting for Ananya to accept')).toBeTruthy();
  });

  it('explains the refund when the checkout timed out', async () => {
    jest
      .mocked(getBookingPayment)
      .mockResolvedValue({ bookingId: 'bk_1', state: 'expired', paid: false });
    await show(<Confirmed />);
    expect(await screen.findByText('The checkout timed out')).toBeTruthy();
  });
});
