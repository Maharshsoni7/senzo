import {
  createMenuRequest,
  getMyMenuRequest,
  listAddresses,
  listMyMenuRequests,
  type MenuRequest,
} from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import Plan from '../app/plan/index';
import Proposals from '../app/plan/[requestId]';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  listAddresses: jest.fn(),
  listMyMenuRequests: jest.fn(),
  createMenuRequest: jest.fn(),
  getMyMenuRequest: jest.fn(),
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({ requestId: 'req_1' }),
}));

async function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}
const wait = { timeout: 5000 };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(listMyMenuRequests).mockResolvedValue({ items: [] });
  jest.mocked(listAddresses).mockResolvedValue({
    items: [{ id: 'addr_home', area: 'Prahlad Nagar' }],
  } as never);
});

describe('Plan my event (G23)', () => {
  it('sends the request with a typed occasion and the saved address', async () => {
    jest
      .mocked(createMenuRequest)
      .mockResolvedValue({ id: 'req_1', code: 'REQ-201', matchedChefs: 4 });
    await renderWithQuery(<Plan />);

    const send = await screen.findByRole('button', { name: 'Send to chefs' }, wait);
    await fireEvent.press(send);
    expect(createMenuRequest).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('What’s the occasion?'), 'Anniversary');
    const days = screen.getAllByRole('button', { name: /\d{1,2} \w{3}$/ });
    await fireEvent.press(days[2]!);
    await fireEvent.press(screen.getByRole('button', { name: 'Jain' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send to chefs' }));

    expect(createMenuRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        occasion: 'Anniversary',
        guests: 10,
        foodRule: 'jain',
        budgetTier: 'special',
        addressId: 'addr_home',
      }),
    );
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/plan/[requestId]',
      params: { requestId: 'req_1' },
    });
  });
});

describe('Menus from chefs (G24)', () => {
  it('shows each chef menu with its price and hold, and keeps booking for payments', async () => {
    const request = {
      id: 'req_1',
      code: 'REQ-201',
      occasion: 'Kitty party',
      guests: 25,
      date: '2026-12-26',
      slot: 'lunch',
      status: 'open',
      replyDeadlineAt: new Date(Date.now() + 3_600_000).toISOString(),
      invitedChefs: 4,
      proposals: [
        {
          id: 'prop_1',
          chef: {
            id: 'chef_1',
            slug: 'ananya-mehta',
            displayName: 'Ananya Mehta',
            figure: null,
            ratingAvg: 4.9,
            ratingCount: 212,
          },
          menu: { name: 'Modern Gujarati Brunch', dishes: [{ course: 'Main', name: 'Undhiyu' }] },
          pricePerGuestPaise: 135_000,
          menuTotalPaise: 3_375_000,
          bringsHelper: true,
          note: 'Plated starters, then a warm buffet.',
          heldUntil: new Date(Date.now() + 86_400_000).toISOString(),
          status: 'sent',
        },
      ],
    } as MenuRequest;
    jest.mocked(getMyMenuRequest).mockResolvedValue(request);
    await renderWithQuery(<Proposals />);

    expect(await screen.findByText('Modern Gujarati Brunch', {}, wait)).toBeTruthy();
    expect(screen.getByText('₹1,350 / guest')).toBeTruthy();
    expect(screen.getByText('₹33,750 for 25 guests, before fees')).toBeTruthy();
    expect(screen.getByText(/1 of 4 chefs replied/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Book this menu' })).toBeDisabled();
  });
});
