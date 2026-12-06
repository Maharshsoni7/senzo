import {
  addAddress,
  getMe,
  placeDetails,
  placesAutocomplete,
  saveFoodProfile,
  type Me,
  type PlaceDetails,
} from '@senzo/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import Account from '../app/(tabs)/account';
import FoodProfileScreen from '../app/account/food-profile';
import NewAddress from '../app/addresses/new';

jest.mock('@senzo/api-client', () => ({
  ...jest.requireActual('@senzo/api-client'),
  getMe: jest.fn(),
  saveFoodProfile: jest.fn(),
  placesAutocomplete: jest.fn(),
  placeDetails: jest.fn(),
  placeReverse: jest.fn(),
  addAddress: jest.fn(),
  logout: jest.fn(),
}));
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  Accuracy: { Balanced: 3 },
}));
jest.mock('../lib/useOnline', () => ({ useOnline: () => true }));
jest.mock('../lib/session', () => ({ signOut: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));

const wait = { timeout: 3000 };
const me: Me = {
  id: 'u1',
  name: 'Rahul Desai',
  phone: '+919800000101',
  walletPaise: 25_000,
  addressCount: 2,
  foodProfile: { allergies: ['peanut'], jainCount: 2, noOnionGarlic: false, notes: 'No mushrooms' },
};
const bodakdev: PlaceDetails = {
  placeId: 'dev_bodakdev',
  area: 'Bodakdev',
  city: 'Ahmedabad',
  pincode: '380054',
  lat: 23.039,
  lng: 72.507,
  serviceArea: { id: 'sa1', name: 'Ahmedabad West' },
};

async function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getMe).mockResolvedValue(me);
});

describe('G14 account', () => {
  it('shows the profile, wallet, food rules and address count', async () => {
    await renderWithQuery(<Account />);
    expect(await screen.findByText('Rahul Desai', {}, wait)).toBeTruthy();
    expect(screen.getByText('+91 98000 00101')).toBeTruthy();
    expect(screen.getByText('₹250')).toBeTruthy();
    expect(screen.getByText('Peanut allergy')).toBeTruthy();
    expect(screen.getByText('Jain for 2 family members')).toBeTruthy();
    expect(screen.getByText('No mushrooms')).toBeTruthy();
    expect(screen.getByText('2 →')).toBeTruthy();
  });
});

describe('food profile', () => {
  it('saves the chosen allergies, Jain count and rules', async () => {
    jest.mocked(saveFoodProfile).mockImplementation(async (b) => b);
    await renderWithQuery(<FoodProfileScreen />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Sesame' }, wait));
    await fireEvent.press(screen.getByRole('button', { name: 'Peanut' }));
    await fireEvent.press(screen.getByLabelText('More'));
    await fireEvent(screen.getByLabelText('No onion-garlic for everyone'), 'valueChange', true);
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(saveFoodProfile).toHaveBeenCalled());
    expect(jest.mocked(saveFoodProfile).mock.calls[0]![0]).toEqual({
      allergies: ['sesame'],
      jainCount: 3,
      noOnionGarlic: true,
      notes: 'No mushrooms',
    });
  });
});

describe('G18 add address', () => {
  it('searches, picks a place in the area and saves the details', async () => {
    jest
      .mocked(placesAutocomplete)
      .mockResolvedValue([
        { placeId: 'dev_bodakdev', primary: 'Bodakdev', secondary: 'Ahmedabad, Gujarat' },
      ]);
    jest.mocked(placeDetails).mockResolvedValue(bodakdev);
    jest.mocked(addAddress).mockResolvedValue({ items: [] });
    await renderWithQuery(<NewAddress />);

    await fireEvent.changeText(screen.getByLabelText('Search your area or society'), 'bodak');
    await fireEvent.press(await screen.findByText('Bodakdev', {}, wait));
    expect(await screen.findByText('Great — we cook in Ahmedabad West')).toBeTruthy();

    const save = screen.getByRole('button', { name: 'Save address' });
    expect(save).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Flat / house no.'), 'B-402');
    await fireEvent.changeText(screen.getByLabelText('Building / society'), 'Shaligram Heights');
    await fireEvent.changeText(screen.getByLabelText('Gate & entry instructions'), 'Gate 2');
    await fireEvent.press(screen.getByRole('button', { name: 'Work' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save address' }));

    await waitFor(() => expect(addAddress).toHaveBeenCalled());
    expect(jest.mocked(addAddress).mock.calls[0]![0]).toMatchObject({
      placeId: 'dev_bodakdev',
      flat: 'B-402',
      building: 'Shaligram Heights',
      gate: 'Gate 2',
      label: 'work',
    });
  });

  it("won't save outside the service area", async () => {
    jest
      .mocked(placesAutocomplete)
      .mockResolvedValue([
        { placeId: 'dev_sanand', primary: 'Sanand', secondary: 'Sanand, Gujarat' },
      ]);
    jest.mocked(placeDetails).mockResolvedValue({
      ...bodakdev,
      placeId: 'dev_sanand',
      area: 'Sanand',
      city: 'Sanand',
      serviceArea: null,
    });
    await renderWithQuery(<NewAddress />);

    await fireEvent.changeText(screen.getByLabelText('Search your area or society'), 'sanand');
    await fireEvent.press(await screen.findByText('Sanand', {}, wait));
    expect(await screen.findByText('We’re not in Sanand yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Outside service area' })).toBeDisabled();
    expect(screen.queryByLabelText('Flat / house no.')).toBeNull();
  });
});
