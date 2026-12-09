import { listMessages, sendMessage } from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import Chat from '../app/chat/[threadId]';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  listMessages: jest.fn(),
  sendMessage: jest.fn(),
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ threadId: 'thr_1' }),
}));

const thread = (canSend: boolean) => ({
  id: 'thr_1',
  subject: 'booking' as const,
  otherName: 'Ananya Mehta',
  title: 'SZ-1051',
  canSend,
});
const message = (id: string, mine: boolean, body: string) => ({
  id,
  mine,
  kind: 'text' as const,
  body,
  createdAt: '2026-11-22T06:00:00.000Z',
  read: true,
});

async function renderScreen() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(
    <QueryClientProvider client={client}>
      <Chat />
    </QueryClientProvider>,
  );
}
const wait = { timeout: 5000 };

beforeEach(() => jest.clearAllMocks());

describe('Chat (G15)', () => {
  it('shows both sides and warns after sending about cash', async () => {
    jest.mocked(listMessages).mockResolvedValue({
      thread: thread(true),
      items: [message('m1', true, 'Hi Ananya!'), message('m2', false, 'Hello! Menu below.')],
    });
    jest.mocked(sendMessage).mockResolvedValue({
      message: message('m3', true, 'Can I pay cash?'),
      warnings: ['cash'],
    });
    await renderScreen();

    expect(await screen.findByText('Ananya Mehta', {}, wait)).toBeTruthy();
    expect(screen.getByText('Hello! Menu below.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Write a message'), 'Can I pay cash?');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));

    expect(sendMessage).toHaveBeenCalledWith('thr_1', { body: 'Can I pay cash?' });
    expect(
      await screen.findByText(
        'Please don’t pay in cash. Payments in the app are protected.',
        {},
        wait,
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText('Write a message').props.value).toBe('');
  });

  it('has no composer once the chat has closed', async () => {
    jest.mocked(listMessages).mockResolvedValue({ thread: thread(false), items: [] });
    await renderScreen();
    expect(await screen.findByText('This chat has closed.', {}, wait)).toBeTruthy();
    expect(screen.queryByLabelText('Write a message')).toBeNull();
  });
});
