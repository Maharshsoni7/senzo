import {
  addDish,
  ApiError,
  getOnboarding,
  getPartnerMe,
  goLive,
  listPartnerBookings,
  saveProfile,
  type Onboarding,
} from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import Home from '../app/(tabs)/index';
import ProfileStep from '../app/onboarding/profile';
import SpecialtiesStep from '../app/onboarding/specialties';
import { pickAndUploadDishPhoto } from '../features/onboarding/photo';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  listPartnerBookings: jest.fn(),
  getPartnerMe: jest.fn(),
  getOnboarding: jest.fn(),
  saveProfile: jest.fn(),
  addDish: jest.fn(),
  goLive: jest.fn(),
  savePrice: jest.fn(),
  saveCookingDays: jest.fn(),
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('../features/onboarding/photo', () => ({ pickAndUploadDishPhoto: jest.fn() }));
jest.mock('../lib/session', () => ({ signOut: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
}));

const wait = { timeout: 3000 };
const dish = (n: number) => ({
  id: `d${n}`,
  name: `Dish ${n}`,
  course: 'Main',
  foodType: 'veg' as const,
  description: null,
  reviewStatus: 'pending' as const,
  photoUrl: null,
});
const state = (over: Partial<Onboarding> = {}): Onboarding => ({
  chef: { id: 'c1', displayName: 'Neha Patel', figure: null, status: 'draft' },
  dishes: [],
  pricePerGuestPaise: null,
  earnPerGuestPaise: null,
  cookingDays: [],
  missing: ['dishes', 'price', 'days'],
  ...over,
});

async function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => jest.clearAllMocks());

describe('onboarding entry', () => {
  it('sends a number with no chef profile to C01', async () => {
    jest.mocked(listPartnerBookings).mockRejectedValue(new ApiError(403, undefined));
    jest.mocked(getPartnerMe).mockRejectedValue(new ApiError(403, undefined));
    await renderWithQuery(<Home />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/onboarding/profile'), wait);
  });
});

describe('C01 profile', () => {
  it('saves the name and the picked look, then moves on', async () => {
    jest.mocked(getOnboarding).mockResolvedValue(state({ chef: null }));
    jest.mocked(saveProfile).mockResolvedValue(state());
    await renderWithQuery(<ProfileStep />);

    await fireEvent.changeText(await screen.findByLabelText('Your name', {}, wait), 'Neha Patel');
    await fireEvent.press(screen.getByLabelText('Apron colour 2'));
    await fireEvent.press(screen.getByRole('button', { name: 'Beard' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next: your specialties' }));

    expect(jest.mocked(saveProfile).mock.calls[0]![0]).toEqual({
      displayName: 'Neha Patel',
      figure: { skin: '#D9A273', hair: '#1E1612', apron: '#2F6B4F', longHair: false, beard: true },
    });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/onboarding/specialties'));
  });

  it("won't save a name that's too short", async () => {
    jest.mocked(getOnboarding).mockResolvedValue(state({ chef: null }));
    await renderWithQuery(<ProfileStep />);
    await fireEvent.changeText(await screen.findByLabelText('Your name', {}, wait), 'N');
    await fireEvent.press(screen.getByRole('button', { name: 'Next: your specialties' }));
    expect(screen.getByText('Enter your name (at least 2 letters)')).toBeTruthy();
    expect(saveProfile).not.toHaveBeenCalled();
  });
});

describe('C03 specialties', () => {
  it('keeps Go live off until everything is done', async () => {
    jest.mocked(getOnboarding).mockResolvedValue(state({ dishes: [dish(1), dish(2)] }));
    await renderWithQuery(<SpecialtiesStep />);
    expect(await screen.findByText('2 of 6 · add 1 more', {}, wait)).toBeTruthy();
    expect(screen.getByText('Add at least 3 signature dishes')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Go live' })).toBeDisabled();
  });

  it('goes live and returns home when ready', async () => {
    jest.mocked(getOnboarding).mockResolvedValue(
      state({
        dishes: [dish(1), dish(2), dish(3)],
        pricePerGuestPaise: 180_000,
        earnPerGuestPaise: 148_140,
        cookingDays: [0, 6],
        missing: [],
      }),
    );
    jest.mocked(goLive).mockResolvedValue(state({ missing: [] }));
    await renderWithQuery(<SpecialtiesStep />);

    expect(await screen.findByText('You earn ₹1,481.40 per guest', {}, wait)).toBeTruthy();
    expect(screen.getByText('3 dishes · ₹1,800/guest · 2 days')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Go live' }));
    expect(goLive).toHaveBeenCalled();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
  });

  it('adds a dish once it has a name and a course', async () => {
    jest.mocked(getOnboarding).mockResolvedValue(state());
    jest.mocked(addDish).mockResolvedValue(dish(9));
    await renderWithQuery(<SpecialtiesStep />);

    await fireEvent.press(await screen.findByRole('button', { name: '+ Add a dish' }, wait));
    const save = screen.getByRole('button', { name: 'Add to specialties' });
    expect(save).toBeDisabled();

    await fireEvent.changeText(screen.getByLabelText('Dish name'), 'Handvo');
    await fireEvent.press(screen.getByRole('button', { name: 'Snack' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Jain' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Add to specialties' }));
    expect(jest.mocked(addDish).mock.calls[0]![0]).toEqual({
      name: 'Handvo',
      course: 'Snack',
      foodType: 'jain',
      description: '',
    });
  });
});

describe('C03 dish photo', () => {
  it('uploads the chosen photo and saves its key with the dish', async () => {
    jest.mocked(getOnboarding).mockResolvedValue(state());
    jest.mocked(addDish).mockResolvedValue(dish(9));
    jest
      .mocked(pickAndUploadDishPhoto)
      .mockResolvedValue({ key: 'dish/u1/abc.jpg', previewUri: 'file:///tmp/abc.jpg' });
    await renderWithQuery(<SpecialtiesStep />);

    await fireEvent.press(await screen.findByRole('button', { name: '+ Add a dish' }, wait));
    await fireEvent.press(screen.getByRole('button', { name: 'Add a photo of the dish' }));
    expect(await screen.findByRole('button', { name: 'Change the photo' })).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Dish name'), 'Handvo');
    await fireEvent.press(screen.getByRole('button', { name: 'Snack' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Add to specialties' }));
    await waitFor(() => expect(addDish).toHaveBeenCalled());
    expect(jest.mocked(addDish).mock.calls[0]![0]).toMatchObject({
      name: 'Handvo',
      photoKey: 'dish/u1/abc.jpg',
    });
  });
});
