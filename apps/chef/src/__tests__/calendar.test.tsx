import {
  getMyAvailability,
  listPartnerBookings,
  setDayAvailability,
  type ChefMonthAvailability,
} from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Calendar from '../app/(tabs)/calendar';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  getMyAvailability: jest.fn(),
  setDayAvailability: jest.fn(),
  listPartnerBookings: jest.fn(),
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));

const wait = { timeout: 3000 };
const open = { lunch: 'open', dinner: 'open', late: 'off' } as const;
const off = { lunch: 'off', dinner: 'off', late: 'off' } as const;

function december(changes: Record<number, ChefMonthAvailability['days'][number]['slots']> = {}) {
  return {
    chefId: 'c1',
    month: '2026-12',
    days: Array.from({ length: 31 }, (_, i) => {
      const slots = changes[i + 1] ?? open;
      return {
        date: `2026-12-${String(i + 1).padStart(2, '0')}`,
        open: Object.values(slots).includes('open'),
        slots,
      };
    }),
  };
}

async function renderCalendar() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(
    <QueryClientProvider client={client}>
      <Calendar />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  // 6 Dec 2026, 11:30 IST.
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-06T06:00:00Z'));
  jest.mocked(listPartnerBookings).mockResolvedValue({ items: [], nextCursor: null });
  jest
    .mocked(getMyAvailability)
    .mockResolvedValue(december({ 14: off, 19: { lunch: 'off', dinner: 'booked', late: 'off' } }));
});
afterEach(() => jest.restoreAllMocks());

describe('C10 calendar', () => {
  it('labels each day with its status', async () => {
    await renderCalendar();
    expect(await screen.findByText('December 2026', {}, wait)).toBeTruthy();
    expect(screen.getByLabelText('17 December, open')).toBeTruthy();
    expect(screen.getByLabelText('14 December, off')).toBeTruthy();
    expect(screen.getByLabelText('19 December, booked')).toBeDisabled();
    expect(screen.getByLabelText('3 December, past')).toBeDisabled();
  });

  it('switches an open day off and shows it straight away', async () => {
    jest.mocked(setDayAvailability).mockResolvedValue(december({ 14: off, 17: off }));
    await renderCalendar();

    await fireEvent.press(await screen.findByLabelText('17 December, open', {}, wait));
    expect(setDayAvailability).toHaveBeenCalledWith({ date: '2026-12-17', open: false });
    expect(await screen.findByLabelText('17 December, off')).toBeTruthy();
  });

  it('switches an off day back on', async () => {
    jest.mocked(setDayAvailability).mockResolvedValue(december());
    await renderCalendar();
    await fireEvent.press(await screen.findByLabelText('14 December, off', {}, wait));
    expect(setDayAvailability).toHaveBeenCalledWith({ date: '2026-12-14', open: true });
  });

  it('moves to the next month', async () => {
    await renderCalendar();
    await fireEvent.press(await screen.findByLabelText('Next month', {}, wait));
    await waitFor(() => expect(getMyAvailability).toHaveBeenLastCalledWith({ month: '2027-01' }));
  });
});
