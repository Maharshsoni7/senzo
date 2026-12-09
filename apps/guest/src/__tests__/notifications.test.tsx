import { listMyNotifications, markNotificationsRead, type Notification } from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import Notifications from '../app/notifications';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  listMyNotifications: jest.fn(),
  markNotificationsRead: jest.fn(),
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));

const note = (over: Partial<Notification>): Notification => ({
  id: 'n1',
  event: 'booking.confirmed',
  title: 'Booking confirmed',
  body: 'Ananya will cook for you on Sat, 19 Dec, 7:30 pm',
  deepLink: '/booking/bk_sz1051',
  createdAt: new Date().toISOString(),
  read: false,
  ...over,
});

async function renderScreen() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(
    <QueryClientProvider client={client}>
      <Notifications />
    </QueryClientProvider>,
  );
}
const wait = { timeout: 5000 };

beforeEach(() => jest.clearAllMocks());

describe('Notifications (G20)', () => {
  it('groups today and earlier, and opens a notification as read', async () => {
    jest.mocked(listMyNotifications).mockResolvedValue({
      items: [
        note({}),
        note({
          id: 'n0',
          event: 'booking.completed',
          title: 'How was it with Ananya?',
          body: 'Rate your chef',
          deepLink: '/booking/bk_sz1042/rate',
          createdAt: '2026-11-01T10:00:00.000Z',
          read: true,
        }),
      ],
      nextCursor: null,
      unread: 1,
    });
    jest.mocked(markNotificationsRead).mockResolvedValue({ unread: 0 });
    await renderScreen();

    expect(await screen.findByText('TODAY', {}, wait)).toBeTruthy();
    expect(screen.getByText('EARLIER')).toBeTruthy();
    await fireEvent.press(screen.getByText('Booking confirmed'));
    expect(markNotificationsRead).toHaveBeenCalledWith({ ids: ['n1'] });
    expect(router.push).toHaveBeenCalledWith('/booking/bk_sz1051');

    // Already read: opens without another mark-read call.
    await fireEvent.press(screen.getByText('How was it with Ananya?'));
    expect(markNotificationsRead).toHaveBeenCalledTimes(1);
  });

  it('marks everything read', async () => {
    jest.mocked(listMyNotifications).mockResolvedValue({
      items: [note({})],
      nextCursor: null,
      unread: 1,
    });
    jest.mocked(markNotificationsRead).mockResolvedValue({ unread: 0 });
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Mark all read' }, wait));
    expect(markNotificationsRead).toHaveBeenCalledWith({});
  });

  it('says so when there is nothing yet', async () => {
    jest.mocked(listMyNotifications).mockResolvedValue({ items: [], nextCursor: null, unread: 0 });
    await renderScreen();
    expect(await screen.findByText('Nothing yet', {}, wait)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark all read' })).toBeNull();
  });
});
