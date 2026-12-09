import {
  getPartnerMe,
  listPartnerBookings,
  type PartnerBookingSummary,
  type PartnerMe,
} from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import PastJobs from '../app/jobs/past';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  listPartnerBookings: jest.fn(),
  getPartnerMe: jest.fn(),
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));

const list = jest.mocked(listPartnerBookings);

const job = (over: Partial<PartnerBookingSummary>): PartnerBookingSummary => ({
  id: 'bk_1',
  code: 'SZ-1042',
  state: 'paid_out',
  subStatus: null,
  date: '2026-11-07',
  slot: 'dinner',
  startsAt: '2026-11-07T14:30:00.000Z',
  arriveBy: '2026-11-07T12:30:00.000Z',
  acceptBy: null,
  guests: 6,
  guestName: 'Rahul D.',
  area: 'Prahlad Nagar',
  menuName: 'Gujarati Classic',
  foodRule: 'regular',
  menuTotalPaise: 1_080_000,
  feesPaise: 191_160,
  earningsPaise: 888_840,
  tipPaise: 20_000,
  guestStars: 5,
  outcome: 'completed',
  rescheduleAsked: false,
  ...over,
});

const me: PartnerMe = {
  id: 'chef_1',
  displayName: 'Ananya Mehta',
  figure: null,
  status: 'live',
  pausedUntil: null,
  ratingAvg: 4.9,
  ratingCount: 126,
  jobsDone: 212,
};

async function renderScreen() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(
    <QueryClientProvider client={client}>
      <PastJobs />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.mocked(getPartnerMe).mockResolvedValue(me);
  list.mockReset();
});

describe('C16 past jobs', () => {
  it('shows stats, earnings with the tip, and what the guest gave', async () => {
    list.mockResolvedValue({
      items: [
        job({}),
        job({
          id: 'bk_2',
          code: 'SZ-0997',
          state: 'cancelled',
          outcome: 'cancelled',
          earningsPaise: 0,
          tipPaise: 0,
          guestStars: null,
        }),
      ],
      nextCursor: null,
    });
    await renderScreen();

    expect(await screen.findByText('212 jobs · ★ 4.9 from guests')).toBeOnTheScreen();
    expect(screen.getByText('+₹9,088.40')).toBeOnTheScreen();
    expect(screen.getByText('Guest gave ★ 5 · tip ₹200')).toBeOnTheScreen();
    expect(screen.getByText('CANCELLED')).toBeOnTheScreen();
    expect(screen.getByText('Guest cancelled')).toBeOnTheScreen();
  });

  it('asks the API for the chosen outcome', async () => {
    list.mockResolvedValue({ items: [], nextCursor: null });
    await renderScreen();
    await screen.findByText('No past jobs yet');

    await fireEvent.press(screen.getByRole('button', { name: 'No-show' }));
    expect(await screen.findByText('Nothing here')).toBeOnTheScreen();
    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: 'past', outcome: 'no_show' }),
    );
  });

  it('offers a retry when loading fails', async () => {
    list.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({
      items: [job({})],
      nextCursor: null,
    });
    await renderScreen();

    await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('SZ-1042', { exact: false })).toBeOnTheScreen();
  });
});
