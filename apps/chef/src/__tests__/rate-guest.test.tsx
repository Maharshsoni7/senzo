import { getPartnerBooking, rateGuest, type PartnerBookingDetail } from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import RateGuest from '../app/job/[id]/rate-guest';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  getPartnerBooking: jest.fn(),
  rateGuest: jest.fn(),
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), navigate: jest.fn() },
  useLocalSearchParams: () => ({ id: 'bk_1' }),
}));

const wait = { timeout: 3000 };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getPartnerBooking).mockResolvedValue({
    id: 'bk_1',
    guestName: 'Rahul D.',
    guests: 6,
    startsAt: '2026-11-07T14:30:00.000Z',
    guestRated: false,
  } as PartnerBookingDetail);
});

async function renderScreen() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(
    <QueryClientProvider client={client}>
      <RateGuest />
    </QueryClientProvider>,
  );
}

describe('C15 rate the guest', () => {
  it('sends stars, tags, the private note and do-not-match', async () => {
    jest.mocked(rateGuest).mockResolvedValue({ id: 'r1', stars: 2 });
    await renderScreen();

    expect(await screen.findByText('How was cooking for Rahul?', {}, wait)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled();

    await fireEvent.press(screen.getByLabelText('2 stars'));
    await fireEvent.press(screen.getByRole('button', { name: 'Kitchen not ready' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Friendly' }));
    await fireEvent.changeText(screen.getByLabelText('Private note for support'), 'Gas was off');
    await fireEvent(screen.getByLabelText('Don’t match me with Rahul again'), 'valueChange', true);
    await fireEvent.press(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() =>
      expect(rateGuest).toHaveBeenCalledWith('bk_1', {
        stars: 2,
        tags: ['kitchen_not_ready', 'friendly'],
        note: 'Gas was off',
        doNotMatch: true,
      }),
    );
    await waitFor(() => expect(router.navigate).toHaveBeenCalledWith('/'));
  });
});
