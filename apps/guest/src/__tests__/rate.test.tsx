import { getMyBooking, reviewChef, type BookingDetail } from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import RateChef from '../app/booking/[id]/rate';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  getMyBooking: jest.fn(),
  reviewChef: jest.fn(),
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => ({ id: 'bk_1' }),
}));

const wait = { timeout: 3000 };
const booking = (over: Partial<BookingDetail> = {}) =>
  ({
    id: 'bk_1',
    code: 'SZ-1042',
    state: 'paid_out',
    slot: 'dinner',
    chef: { id: 'c1', slug: 'ananya-mehta', displayName: 'Ananya Mehta', figure: null },
    myReview: null,
    ...over,
  }) as BookingDetail;

async function renderRate() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(
    <QueryClientProvider client={client}>
      <RateChef />
    </QueryClientProvider>,
  );
}

beforeEach(() => jest.clearAllMocks());

describe('G13 rate the chef', () => {
  it('sends the stars and review, then goes back', async () => {
    jest.mocked(getMyBooking).mockResolvedValue(booking());
    jest.mocked(reviewChef).mockResolvedValue({ id: 'r1', stars: 4 });
    await renderRate();

    expect(await screen.findByText('How was dinner?', {}, wait)).toBeTruthy();
    expect(
      screen.getByText('Ananya is paid 24 hours after the job if nothing is reported.'),
    ).toBeTruthy();
    const submit = screen.getByRole('button', { name: 'Submit review' });
    expect(submit).toBeDisabled();

    await fireEvent.press(screen.getByLabelText('4 stars'));
    await fireEvent.changeText(screen.getByLabelText('Write a review'), '  Lovely undhiyu ');
    await fireEvent.press(screen.getByRole('button', { name: 'Submit review' }));

    await waitFor(() =>
      expect(reviewChef).toHaveBeenCalledWith('bk_1', { stars: 4, text: 'Lovely undhiyu' }),
    );
    await waitFor(() => expect(router.back).toHaveBeenCalled());
  });

  it('shows the rating instead of the form once rated', async () => {
    jest.mocked(getMyBooking).mockResolvedValue(booking({ myReview: { stars: 5 } }));
    await renderRate();
    expect(await screen.findByText('You rated ★ 5', {}, wait)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Submit review' })).toBeNull();
  });
});
