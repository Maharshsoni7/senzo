import {
  createMenu,
  getOnboarding,
  listMyMenus,
  updateMenu,
  type Onboarding,
  type PartnerMenu,
} from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import Menus from '../app/menus/index';
import MenuEditor from '../app/menus/[id]';

let mockParams = { id: 'menu_classic' };
jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  listMyMenus: jest.fn(),
  createMenu: jest.fn(),
  updateMenu: jest.fn(),
  getOnboarding: jest.fn(),
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));

const classic: PartnerMenu = {
  id: 'menu_classic',
  name: 'Gujarati Classic',
  summary: null,
  isLive: true,
  minBookingPaise: 400_000,
  grocerySavingPaise: 25_000,
  offersJain: true,
  offersNog: false,
  bands: [
    { minGuests: 2, maxGuests: 4, pricePerGuestPaise: 220_000, earnPerGuestPaise: 181_060 },
    { minGuests: 5, maxGuests: 10, pricePerGuestPaise: 180_000, earnPerGuestPaise: 148_140 },
  ],
  courses: [
    {
      id: 'course_main',
      name: 'Main',
      options: [
        {
          id: 'opt_undhiyu',
          dishId: 'dish_undhiyu',
          dishName: 'Undhiyu',
          extraPaise: 0,
          jainFlag: 'jain_version',
          needsOven: false,
          ovenAltText: null,
        },
      ],
    },
  ],
  addons: [
    { id: 'addon_jalebi', name: 'Live jalebi counter', pricePerGuestPaise: 12_000, note: null },
  ],
};

const onboarding = {
  chef: null,
  dishes: [
    { id: 'dish_undhiyu', name: 'Undhiyu', course: 'Main' },
    { id: 'dish_khandvi', name: 'Khandvi', course: 'Starter' },
  ],
  pricePerGuestPaise: null,
  earnPerGuestPaise: null,
  cookingDays: [],
  missing: [],
} as unknown as Onboarding;

async function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}
const wait = { timeout: 5000 };

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { id: 'menu_classic' };
  jest.mocked(listMyMenus).mockResolvedValue({
    items: [
      classic,
      { ...classic, id: 'menu_hidden', name: 'Monsoon', isLive: false, courses: [] },
    ],
  });
  jest.mocked(getOnboarding).mockResolvedValue(onboarding);
});

describe('Set menus (C20)', () => {
  it('lists live and hidden menus and opens a new one', async () => {
    await renderWithQuery(<Menus />);
    expect(await screen.findByText('Gujarati Classic', {}, wait)).toBeTruthy();
    expect(screen.getByText('LIVE')).toBeTruthy();
    expect(screen.getByText('HIDDEN')).toBeTruthy();
    expect(screen.getByText('1 dish · from ₹1,800/guest')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Create a set menu' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/menus/[id]', params: { id: 'new' } });
  });

  it('saves a price change and keeps the ids of courses, options and add-ons', async () => {
    jest.mocked(updateMenu).mockResolvedValue(classic);
    await renderWithQuery(<MenuEditor />);
    expect(await screen.findByText('you earn ₹1,810.60', {}, wait)).toBeTruthy();

    await fireEvent.press(screen.getAllByRole('button', { name: 'Raise' })[0]!);
    expect(screen.queryByText('you earn ₹1,810.60')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Save menu' }));

    const [id, body] = jest.mocked(updateMenu).mock.calls[0]!;
    expect(id).toBe('menu_classic');
    expect(body.bands[0]!.pricePerGuestPaise).toBe(225_000);
    expect(body.courses[0]).toMatchObject({ id: 'course_main', options: [{ id: 'opt_undhiyu' }] });
    expect(body.addons[0]!.id).toBe('addon_jalebi');
  });

  it("won't save when a bigger group pays more per guest", async () => {
    await renderWithQuery(<MenuEditor />);
    const raise = await screen.findAllByRole('button', { name: 'Raise' }, wait);
    // Second band: ₹1,800 → ₹2,250, above the first band's ₹2,200.
    for (let i = 0; i < 9; i++) await fireEvent.press(raise[1]!);
    expect(
      screen.getByText('Bigger groups can’t pay more per guest, and bands must follow on.'),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Save menu' }));
    expect(updateMenu).not.toHaveBeenCalled();
  });

  it('builds a new menu from the chef’s dishes', async () => {
    mockParams = { id: 'new' };
    jest.mocked(createMenu).mockResolvedValue({ ...classic, id: 'menu_new' });
    await renderWithQuery(<MenuEditor />);

    await fireEvent.changeText(await screen.findByLabelText('Menu name', {}, wait), 'Monsoon');
    await fireEvent.press(screen.getByRole('button', { name: '+ Add course' }));
    await fireEvent.changeText(screen.getByLabelText('Course name'), 'Starter');
    await fireEvent.press(await screen.findByRole('button', { name: '+ Khandvi' }, wait));
    await fireEvent.press(screen.getByRole('button', { name: 'Save menu' }));

    expect(createMenu).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Monsoon',
        isLive: false,
        courses: [
          {
            name: 'Starter',
            options: [expect.objectContaining({ dishId: 'dish_khandvi', jainFlag: 'ok' })],
          },
        ],
      }),
    );
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/menus/[id]',
      params: { id: 'menu_new' },
    });
  });
});
