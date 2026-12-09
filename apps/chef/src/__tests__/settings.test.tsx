import {
  deletePartnerAccount,
  getDeletionCheck,
  getPartnerMe,
  pauseProfile,
  type PartnerMe,
} from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import Settings from '../app/settings';
import { signOut } from '../lib/session';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  getPartnerMe: jest.fn(),
  pauseProfile: jest.fn(),
  resumeProfile: jest.fn(),
  getDeletionCheck: jest.fn(),
  deletePartnerAccount: jest.fn(),
}));
jest.mock('../lib/session', () => ({ signOut: jest.fn() }));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));

const me: PartnerMe = {
  id: 'chef_1',
  displayName: 'Ananya Mehta',
  figure: null,
  status: 'live',
  pausedUntil: null,
  ratingAvg: 4.9,
  ratingCount: 212,
  jobsDone: 212,
};

async function renderScreen() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(
    <QueryClientProvider client={client}>
      <Settings />
    </QueryClientProvider>,
  );
}
const wait = { timeout: 5000 };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getPartnerMe).mockResolvedValue(me);
});

describe('Settings (C19)', () => {
  it('pauses for a week and shows until when', async () => {
    jest.mocked(getDeletionCheck).mockResolvedValue({
      canDelete: true,
      upcoming: [],
      pendingPayoutPaise: 0,
    });
    jest
      .mocked(pauseProfile)
      .mockResolvedValue({ ...me, status: 'paused', pausedUntil: '2026-12-17T06:00:00.000Z' });
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: '1 week' }, wait));
    expect(pauseProfile).toHaveBeenCalledWith({ duration: '1w' });
    expect(await screen.findByText(/^Paused until/, {}, wait)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show my profile again' })).toBeTruthy();
  });

  it('lists what blocks deletion and keeps the button off', async () => {
    jest.mocked(getDeletionCheck).mockResolvedValue({
      canDelete: false,
      upcoming: [{ code: 'SZ-1051', date: '2026-12-19' }],
      pendingPayoutPaise: 938_000,
    });
    await renderScreen();
    expect(await screen.findByText(/SZ-1051 on/, {}, wait)).toBeTruthy();
    expect(screen.getByText('₹9,380 payout still on its way')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    expect(screen.getByRole('button', { name: 'Finish the items above first' })).toBeDisabled();
  });

  it('deletes after DELETE is typed and signs out', async () => {
    jest.mocked(getDeletionCheck).mockResolvedValue({
      canDelete: true,
      upcoming: [],
      pendingPayoutPaise: 0,
    });
    jest.mocked(deletePartnerAccount).mockResolvedValue(undefined as never);
    await renderScreen();
    const button = await screen.findByRole('button', { name: 'Delete my account' }, wait);
    expect(button).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
    expect(deletePartnerAccount).toHaveBeenCalledWith({ confirm: 'DELETE' });
    expect(signOut).toHaveBeenCalled();
  });
});
