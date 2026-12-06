import { ulid } from 'ulidx';

const fresh = <K extends string>(keys: readonly K[]) =>
  Object.fromEntries(keys.map((k) => [k, ulid()])) as Record<K, string>;
const many = (n: number) => Array.from({ length: n }, () => ulid());

const chefKeys = [
  'ananya',
  'meera',
  'hetal',
  'jignesh',
  'bhavna',
  'rohan',
  'arjun',
  'priya',
] as const;
export const railChefKeys = chefKeys.slice(1);

export const dishKeys = [
  'khandvi_tacos',
  'dhokla',
  'paneer_tikka',
  'patra',
  'sev_khamani',
  'batata_vada',
  'deconstructed_undhiyu',
  'sev_tameta',
  'paneer_lababdar',
  'gujarati_dal',
  'kadhi',
  'dal_makhani',
  'phulka_jeera_rice',
  'puri_veg_pulao',
  'kesar_shrikhand_tart',
  'gulab_jamun',
  'mango_rasmalai',
] as const;

export const courseKeys = [
  'starter_1',
  'starter_2',
  'main_1',
  'main_2',
  'bread_rice',
  'dessert',
] as const;

export const addonKeys = [
  'live_jalebi',
  'extra_farsan',
  'second_dessert',
  'masala_chaas',
  'papad_salad',
] as const;

export const ledgerKinds = [
  'platform_revenue',
  'gateway_fee',
  'gst_payable',
  'tds_payable',
  'promo_expense',
] as const;

/** New ULIDs on every call; the seed wipes the DB first, so nothing has to match a prior run. */
export function makeIds() {
  return {
    users: fresh(['rahul', 'krupa', ...chefKeys]),
    serviceAreas: fresh(['ahdWest']),
    chefs: fresh(chefKeys),
    dishes: fresh(dishKeys),
    menus: fresh(['gujaratiClassic', 'festiveThali', 'everyday']),
    signatureMenus: fresh(railChefKeys),
    courses: fresh(courseKeys),
    options: fresh(dishKeys),
    addons: fresh(addonKeys),
    addresses: fresh(['rahulHome', 'krupaHome']),
    bookings: fresh(['sz1042', 'sz1048', 'sz1050', 'sz1051', 'sz1052']),
    bookingItems: { sz1051: many(6) },
    bookingEvents: {
      sz1042: many(6),
      sz1048: many(2),
      sz1050: many(3),
      sz1051: many(3),
      sz1052: many(2),
    },
    tips: fresh(['sz1042']),
    reviews: fresh(['sz1042Guest']),
    chefProofs: fresh(['ananyaKitchen', 'ananyaCert']),
    ledgerAccounts: fresh(ledgerKinds),
  };
}

export type SeedIds = ReturnType<typeof makeIds>;
