import {
  getOnboarding,
  getPartnerMenuRequest,
  getProposalEarnings,
  listMyMenus,
  sendProposal,
  type Onboarding,
  type PartnerMenu,
  type PartnerMenuRequest,
} from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import Reply from '../app/menu-requests/[id]';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  getPartnerMenuRequest: jest.fn(),
  getProposalEarnings: jest.fn(),
  sendProposal: jest.fn(),
  listMyMenus: jest.fn(),
  getOnboarding: jest.fn(),
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ id: 'req_1' }),
}));

const request = {
  id: 'req_1',
  code: 'REQ-208',
  occasion: 'Kitty party',
  guests: 25,
  date: '2026-12-26',
  slot: 'lunch',
  cuisines: ['Gujarati'],
  foodRule: 'jain',
  budgetTier: 'special',
  mustHaves: 'Undhiyu, live jalebi',
  groceries: 'chef',
  area: 'Bodakdev',
  status: 'open',
  replyDeadlineAt: new Date(Date.now() + 2 * 3_600_000).toISOString(),
  guestName: 'Priya S.',
  budget: { minPaise: 80_000, maxPaise: 150_000 },
  invitedChefs: 4,
  replies: 1,
  myProposal: null,
} as PartnerMenuRequest;

const classic = {
  id: 'menu_classic',
  name: 'Gujarati Classic',
  bands: [{ minGuests: 21, maxGuests: 30, pricePerGuestPaise: 135_000, earnPerGuestPaise: 0 }],
  courses: [
    {
      id: 'c1',
      name: 'Main',
      options: [{ id: 'o1', dishId: 'dish_undhiyu', dishName: 'Undhiyu' }],
    },
  ],
} as PartnerMenu;

async function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}
const wait = { timeout: 5000 };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getPartnerMenuRequest).mockResolvedValue(request);
  jest.mocked(listMyMenus).mockResolvedValue({ items: [classic] });
  jest.mocked(getOnboarding).mockResolvedValue({
    dishes: [{ id: 'dish_jalebi', name: 'Live jalebi' }],
  } as unknown as Onboarding);
  jest.mocked(getProposalEarnings).mockImplementation(async (_id, params) => ({
    grossPaise: (params?.pricePerGuestPaise ?? 0) * 25,
    feePaise: 1,
    earnPaise: 2_771_175,
  }));
});

describe('Reply to a menu request (C21)', () => {
  it("shows the request without the guest's address", async () => {
    await renderWithQuery(<Reply />);
    expect(await screen.findByText('Kitty party · 25 guests', {}, wait)).toBeTruthy();
    expect(screen.getByText('Undhiyu, live jalebi')).toBeTruthy();
    expect(screen.getByText('₹800–₹1,500 / guest')).toBeTruthy();
  });

  it('starts from a set menu, adds a specialty and sends with server earnings', async () => {
    jest.mocked(sendProposal).mockResolvedValue(request);
    await renderWithQuery(<Reply />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Gujarati Classic' }, wait));
    expect(screen.getByText('Fits the guest’s budget')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '+ Live jalebi' }));
    expect(await screen.findByText('₹27,711.75', {}, wait)).toBeTruthy();
    expect(getProposalEarnings).toHaveBeenCalledWith('req_1', { pricePerGuestPaise: 135_000 });

    await fireEvent.press(screen.getByRole('button', { name: 'Send menu' }));
    expect(sendProposal).toHaveBeenCalledWith('req_1', {
      name: 'Gujarati Classic',
      dishIds: ['dish_undhiyu', 'dish_jalebi'],
      pricePerGuestPaise: 135_000,
      bringsHelper: true,
      note: null,
    });
  });
});
