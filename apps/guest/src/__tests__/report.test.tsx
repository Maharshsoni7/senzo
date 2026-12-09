import {
  ApiError,
  getMyBooking,
  raiseSos,
  reportProblem,
  type BookingDetail,
} from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { Linking } from 'react-native';
import Report from '../app/booking/[id]/report';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  getMyBooking: jest.fn(),
  reportProblem: jest.fn(),
  raiseSos: jest.fn(),
}));
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  Accuracy: { Balanced: 3 },
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), navigate: jest.fn() },
  useLocalSearchParams: () => ({ id: 'bk_sz1051' }),
}));

const booking = {
  id: 'bk_sz1051',
  code: 'SZ-1051',
  state: 'in_progress',
  subStatus: null,
  totalPaise: 1_097_600,
  chef: { id: 'c', slug: 'ananya-mehta', displayName: 'Ananya Mehta', figure: null },
} as BookingDetail;

async function renderScreen() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(
    <QueryClientProvider client={client}>
      <Report />
    </QueryClientProvider>,
  );
}
const wait = { timeout: 5000 };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getMyBooking).mockResolvedValue(booking);
});

describe('Report a problem (G19)', () => {
  it('needs a category, then shows the ticket and the hold', async () => {
    jest
      .mocked(reportProblem)
      .mockResolvedValue({ code: 'SR-2001', booking: { ...booking, state: 'disputed' } });
    await renderScreen();

    const send = await screen.findByRole('button', { name: 'Send report' }, wait);
    await fireEvent.press(send);
    expect(reportProblem).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Asked to pay in cash' }));
    await fireEvent.changeText(screen.getByLabelText('Tell us more'), 'Wanted ₹2,000 extra');
    await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));

    expect(await screen.findByText('TICKET SR-2001', {}, wait)).toBeTruthy();
    expect(screen.getByText('On hold · ₹10,976')).toBeTruthy();
    expect(reportProblem).toHaveBeenCalledWith('bk_sz1051', {
      category: 'cash_request',
      details: 'Wanted ₹2,000 extra',
    });
  });

  it('says when reports have closed', async () => {
    jest
      .mocked(reportProblem)
      .mockRejectedValue(
        new ApiError(409, { type: 'x', title: 'x', status: 409, code: 'POLICY_WINDOW_CLOSED' }),
      );
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Food quality' }, wait));
    await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText('Reports close 24 hours after the job.', {}, wait)).toBeTruthy();
  });
});

describe('SOS', () => {
  it('offers 112 and alerts support even without location', async () => {
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({
      granted: false,
    } as never);
    jest.mocked(raiseSos).mockResolvedValue({ at: new Date().toISOString() });
    await renderScreen();

    await fireEvent.press(await screen.findByRole('button', { name: 'SOS' }, wait));
    await fireEvent.press(screen.getByRole('button', { name: 'Call 112' }));
    expect(Linking.openURL).toHaveBeenCalledWith('tel:112');

    await fireEvent.press(screen.getByRole('button', { name: 'Alert Senzo support' }));
    expect(
      await screen.findByText('Support has been alerted and will call you.', {}, wait),
    ).toBeTruthy();
    expect(raiseSos).toHaveBeenCalledWith('bk_sz1051', {});
  });
});
