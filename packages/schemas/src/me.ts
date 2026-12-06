import { z } from 'zod';
import { AddressLabel } from './enums';
import { Paise } from './money';

export const FoodProfile = z
  .object({
    allergies: z.array(z.string().trim().min(2).max(30)).max(10),
    jainCount: z.number().int().min(0).max(50),
    noOnionGarlic: z.boolean(),
    notes: z.string().trim().max(200).nullable(),
  })
  .meta({ id: 'FoodProfile' });
export type FoodProfile = z.infer<typeof FoodProfile>;

export const Me = z
  .object({
    id: z.string(),
    name: z.string().nullable(),
    /** E.164; only ever sent to its owner. */
    phone: z.string(),
    walletPaise: Paise,
    addressCount: z.number().int(),
    foodProfile: FoodProfile,
  })
  .meta({ id: 'Me' });
export type Me = z.infer<typeof Me>;

export const UpdateMeBody = z
  .object({ name: z.string().trim().min(2).max(60) })
  .meta({ id: 'UpdateMeBody' });

export const PlaceSuggestion = z
  .object({ placeId: z.string(), primary: z.string(), secondary: z.string() })
  .meta({ id: 'PlaceSuggestion' });
export type PlaceSuggestion = z.infer<typeof PlaceSuggestion>;

export const PlacesQuery = z.object({
  q: z.string().trim().min(2).max(80),
  session: z.string().min(8).max(64),
});
export const PlaceDetailsQuery = z.object({ session: z.string().min(8).max(64) });
export const ReverseQuery = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export const PlaceDetails = z
  .object({
    placeId: z.string().nullable(),
    area: z.string(),
    city: z.string(),
    pincode: z.string(),
    lat: z.number(),
    lng: z.number(),
    /** Null when we don't cook there yet. */
    serviceArea: z.object({ id: z.string(), name: z.string() }).nullable(),
  })
  .meta({ id: 'PlaceDetails' });
export type PlaceDetails = z.infer<typeof PlaceDetails>;

export const AddAddressBody = z
  .object({
    /** From autocomplete, or omit and send lat/lng from "use my current location". */
    placeId: z.string().min(1).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    session: z.string().min(8).max(64).optional(),
    flat: z.string().trim().min(1).max(40),
    floor: z.string().trim().max(40).optional(),
    building: z.string().trim().min(2).max(80),
    gate: z.string().trim().max(120).optional(),
    landmark: z.string().trim().max(80).optional(),
    label: AddressLabel,
  })
  .refine((b) => b.placeId || (b.lat !== undefined && b.lng !== undefined), {
    message: 'Send a placeId or lat and lng',
    path: ['placeId'],
  })
  .meta({ id: 'AddAddressBody' });
export type AddAddressBody = z.infer<typeof AddAddressBody>;

export const Address = z
  .object({
    id: z.string(),
    label: AddressLabel,
    line1: z.string(),
    area: z.string(),
    city: z.string(),
    pincode: z.string(),
    flat: z.string().nullable(),
    gateNotes: z.string().nullable(),
    isDefault: z.boolean(),
    serviceArea: z.string().nullable(),
  })
  .meta({ id: 'Address' });
export type Address = z.infer<typeof Address>;

export const AddressList = z.object({ items: z.array(Address) }).meta({ id: 'AddressList' });
