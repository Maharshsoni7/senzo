// Demo data from the approved mockups (G04, G07, G22, C05, C08, C09). Prices in paise.
import { percentOf, type ChefFigure } from '@senzo/schemas';
import { FEES } from '../src/config/fees';
import type { schema } from '../src/db';
import {
  addonKeys,
  ledgerKinds,
  type courseKeys,
  type dishKeys,
  type railChefKeys,
  type SeedIds,
} from './ids';

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert'];
type S = typeof schema;
type RailChef = (typeof railChefKeys)[number];
type DishKey = (typeof dishKeys)[number];
type CourseKey = (typeof courseKeys)[number];

const rupees = (r: number) => r * 100;
const at = (iso: string) => Date.parse(iso);

type ChefSeed = {
  key: RailChef;
  displayName: string;
  headline: string;
  cuisine: string;
  ratingAvg: number;
  fromPrice: number;
  baseLat: number;
  baseLng: number;
  jain?: boolean;
};

const railChefs: ChefSeed[] = [
  {
    key: 'meera',
    displayName: 'Meera Iyer',
    headline: 'South Indian Coastal',
    cuisine: 'South Indian',
    ratingAvg: 4.9,
    fromPrice: 1600,
    baseLat: 23.07,
    baseLng: 72.53,
  },
  {
    key: 'hetal',
    displayName: 'Hetal Desai',
    headline: 'Kathiyawadi Gujarati',
    cuisine: 'Kathiyawadi',
    ratingAvg: 4.8,
    fromPrice: 1500,
    baseLat: 23.02,
    baseLng: 72.55,
    jain: true,
  },
  {
    key: 'jignesh',
    displayName: 'Jignesh Patel',
    headline: 'Surti Gujarati',
    cuisine: 'Surti',
    ratingAvg: 4.7,
    fromPrice: 1400,
    baseLat: 23.05,
    baseLng: 72.57,
  },
  {
    key: 'bhavna',
    displayName: 'Bhavna Trivedi',
    headline: 'Gujarati Jain Thali',
    cuisine: 'Gujarati',
    ratingAvg: 4.9,
    fromPrice: 1600,
    baseLat: 23.03,
    baseLng: 72.5,
    jain: true,
  },
  {
    key: 'rohan',
    displayName: 'Rohan Kapoor',
    headline: 'North Indian Tandoor',
    cuisine: 'North Indian',
    ratingAvg: 4.8,
    fromPrice: 2200,
    baseLat: 23.04,
    baseLng: 72.52,
  },
  {
    key: 'arjun',
    displayName: 'Arjun Rao',
    headline: 'Pan-Asian',
    cuisine: 'Pan-Asian',
    ratingAvg: 4.8,
    fromPrice: 2400,
    baseLat: 23.01,
    baseLng: 72.53,
  },
  {
    key: 'priya',
    displayName: 'Priya Nair',
    headline: 'Desserts & Patisserie',
    cuisine: 'Desserts',
    ratingAvg: 4.9,
    fromPrice: 1500,
    baseLat: 23.0,
    baseLng: 72.51,
  },
];

/** ChefFig looks used for these chefs across the mockups (G01, G04, G05, G11, G24). */
export const figures: Record<string, ChefFigure> = {
  ananya: { skin: '#D9A273', hair: '#1E1612', apron: '#B8361F', longHair: true, beard: false },
  meera: { skin: '#9C6440', hair: '#120E0C', apron: '#2F6B4F', longHair: true, beard: false },
  hetal: { skin: '#C88B5E', hair: '#1B1310', apron: '#2D4E86', longHair: true, beard: false },
  jignesh: { skin: '#B67A4E', hair: '#2A2420', apron: '#3E7A3A', longHair: false, beard: true },
  bhavna: { skin: '#E0B08A', hair: '#8E9196', apron: '#6B2D5C', longHair: true, beard: false },
  rohan: { skin: '#B67A4E', hair: '#1B1714', apron: '#7A3E1D', longHair: false, beard: true },
  arjun: { skin: '#8E5B39', hair: '#151210', apron: '#1F5F6B', longHair: false, beard: false },
  priya: { skin: '#B87D52', hair: '#20150F', apron: '#A23E6B', longHair: true, beard: false },
};

// [name, course, extra ₹/guest, jain flag, needs oven]
const ananyaOptions: [string, string, number, 'ok' | 'jain_version' | 'not_jain', boolean?][] = [
  ['Khandvi Tacos', 'Starter 1', 0, 'ok'],
  ['Dhokla', 'Starter 1', 0, 'ok'],
  ['Paneer Tikka', 'Starter 1', 150, 'jain_version'],
  ['Patra', 'Starter 2', 0, 'ok'],
  ['Sev Khamani', 'Starter 2', 0, 'jain_version'],
  ['Batata Vada', 'Starter 2', 0, 'not_jain'],
  ['Deconstructed Undhiyu', 'Main 1', 0, 'jain_version'],
  ['Sev Tameta', 'Main 1', 0, 'jain_version'],
  ['Paneer Lababdar', 'Main 1', 150, 'jain_version'],
  ['Gujarati Dal', 'Main 2', 0, 'ok'],
  ['Kadhi', 'Main 2', 0, 'ok'],
  ['Dal Makhani', 'Main 2', 100, 'jain_version'],
  ['Phulka & Jeera Rice', 'Bread & rice', 0, 'ok'],
  ['Puri & Veg Pulao', 'Bread & rice', 50, 'jain_version'],
  ['Kesar Shrikhand Tart', 'Dessert', 0, 'ok', true],
  ['Gulab Jamun', 'Dessert', 0, 'ok'],
  ['Mango Rasmalai', 'Dessert', 100, 'ok'],
];

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/_$/, '');
const dishKey = (name: string) => slug(name) as DishKey;
const courseKey = (name: string) => slug(name) as CourseKey;

// Signature dishes and their G07 notes.
const signature = new Map([
  ['Deconstructed Undhiyu', 'Winter vegetables, methi muthia and green garlic'],
  ['Khandvi Tacos', 'Soft khandvi shells with coconut and pomegranate'],
  ['Kesar Shrikhand Tart', 'Saffron shrikhand on a butter crust'],
]);

const courseNames = [...new Set(ananyaOptions.map(([, course]) => course))];

// Mockup totals round GST on the ₹149 fee to ₹27 (business rules Q8).
const convenienceFeePaise = rupees(149);
const feeGstPaise = rupees(27);

/** Same split as the quote engine; the mockup's ₹9,180 for SZ-1042 predates the Q2 default. */
function split(menuTotalPaise: number) {
  const platformFeePaise = percentOf(menuTotalPaise, FEES.platformFeeBps);
  const platformFeeGstPaise = percentOf(platformFeePaise, FEES.platformFeeGstBps);
  return {
    menuTotalPaise,
    convenienceFeePaise,
    feeGstPaise,
    totalPaise: menuTotalPaise + convenienceFeePaise + feeGstPaise,
    platformFeePaise,
    platformFeeGstPaise,
    chefSharePaise: menuTotalPaise - platformFeePaise - platformFeeGstPaise,
  };
}

const sz1042Flow = [
  [null, 'payment_pending', 'guest', '2026-11-04T05:20:00Z'],
  ['payment_pending', 'requested', 'system', '2026-11-04T05:21:00Z'],
  ['requested', 'confirmed', 'chef', '2026-11-04T06:00:00Z'],
  ['confirmed', 'in_progress', 'chef', '2026-11-07T12:05:00Z'],
  ['in_progress', 'completed', 'chef', '2026-11-07T15:45:00Z'],
  ['completed', 'paid_out', 'system', '2026-11-08T15:45:00Z'],
] as const;

export function buildData(ids: SeedIds) {
  const people: Insert<S['users']>[] = [
    { id: ids.users.rahul, phoneE164: '+919800000101', name: 'Rahul Desai', roleFlags: ['guest'] },
    { id: ids.users.krupa, phoneE164: '+919800000102', name: 'Krupa Shah', roleFlags: ['guest'] },
    ...(
      [
        ['ananya', 'Ananya Mehta'],
        ['meera', 'Meera Iyer'],
        ['hetal', 'Hetal Desai'],
        ['jignesh', 'Jignesh Patel'],
        ['bhavna', 'Bhavna Trivedi'],
        ['rohan', 'Rohan Kapoor'],
        ['arjun', 'Arjun Rao'],
        ['priya', 'Priya Nair'],
      ] as const
    ).map(([key, name], i) => ({
      id: ids.users[key],
      phoneE164: `+9198000002${String(i).padStart(2, '0')}`,
      name,
      roleFlags: ['chef' as const],
    })),
  ];
  const users = people.map((u) => ({ ageConfirmedAt: at('2026-10-01T00:00:00Z'), ...u }));

  const serviceAreas: Insert<S['serviceAreas']>[] = [
    {
      id: ids.serviceAreas.ahdWest,
      city: 'Ahmedabad',
      name: 'Ahmedabad West',
      isLive: true,
      polygon: {
        type: 'Polygon',
        coordinates: [
          [
            [72.45, 22.97],
            [72.61, 22.97],
            [72.61, 23.11],
            [72.45, 23.11],
            [72.45, 22.97],
          ],
        ],
      },
    },
  ];

  const ananya = ids.chefs.ananya;

  const chefs: Insert<S['chefs']>[] = [
    {
      id: ananya,
      userId: ids.users.ananya,
      slug: 'ananya-mehta',
      displayName: 'Ananya Mehta',
      figure: figures.ananya,
      headline: 'Modern Gujarati · Bodakdev',
      bio: 'Modern Gujarati home cooking for birthdays, kitty parties and festivals.',
      yearsCooking: 8,
      baseLat: 23.04,
      baseLng: 72.51,
      serviceRadiusKm: 12,
      maxGuests: 40,
      hasHelper: true,
      status: 'live',
      ratingAvg: 4.9,
      ratingCount: 126,
      jobsDone: 212,
      acceptRate: 0.96,
      replyMinutesP50: 12,
    },
    ...railChefs.map((c) => ({
      id: ids.chefs[c.key],
      userId: ids.users[c.key],
      slug: c.displayName.toLowerCase().replace(' ', '-'),
      displayName: c.displayName,
      figure: figures[c.key],
      headline: c.headline,
      yearsCooking: 5,
      baseLat: c.baseLat,
      baseLng: c.baseLng,
      serviceRadiusKm: 10,
      maxGuests: 12,
      status: 'live' as const,
      ratingAvg: c.ratingAvg,
      ratingCount: 40,
      jobsDone: 60,
    })),
  ];

  const chefCuisines: Insert<S['chefCuisines']>[] = [
    { chefId: ananya, cuisine: 'Gujarati', level: 'expert' },
    { chefId: ananya, cuisine: 'Modern Indian', level: 'great' },
    ...railChefs.map((c) => ({
      chefId: ids.chefs[c.key],
      cuisine: c.cuisine,
      level: 'expert' as const,
    })),
  ];

  const chefFoodRules: Insert<S['chefFoodRules']>[] = [
    { chefId: ananya, rule: 'jain' },
    { chefId: ananya, rule: 'no_onion_garlic' },
    ...railChefs
      .filter((c) => c.jain)
      .map((c) => ({ chefId: ids.chefs[c.key], rule: 'jain' as const })),
  ];

  const chefOccasions: Insert<S['chefOccasions']>[] = [
    'Kitty party',
    'Birthday',
    'Festival / puja',
    'Live jalebi',
    'Live khandvi',
  ].map((occasion) => ({ chefId: ananya, occasion }));

  const dishes: Insert<S['dishes']>[] = ananyaOptions.map(([name, course]) => ({
    id: ids.dishes[dishKey(name)],
    chefId: ananya,
    name,
    course,
    foodType: 'veg',
    description: signature.get(name) ?? null,
    isSignature: signature.has(name),
    reviewStatus: 'approved',
  }));

  const setMenus: Insert<S['setMenus']>[] = [
    {
      id: ids.menus.gujaratiClassic,
      chefId: ananya,
      name: 'Gujarati Classic',
      summary: '2 starters · 2 mains · phulka & rice · 1 dessert',
      minBookingPaise: rupees(4000),
      grocerySavingPaise: rupees(250),
      offersJain: true,
      offersNog: true,
      isLive: true,
      sort: 0,
    },
    {
      id: ids.menus.festiveThali,
      chefId: ananya,
      name: 'Festive Thali',
      summary: '3 farsan · 3 shaak · kadhi, dal, rice, puri · 2 sweets · live jalebi',
      minBookingPaise: rupees(8 * 2300),
      grocerySavingPaise: rupees(250),
      offersJain: true,
      isLive: true,
      sort: 1,
    },
    {
      id: ids.menus.everyday,
      chefId: ananya,
      name: 'Everyday Home-style',
      summary: '1 sabzi · dal · rice · rotli · salad · chaas',
      minBookingPaise: rupees(3000),
      grocerySavingPaise: rupees(150),
      offersJain: true,
      isLive: true,
      sort: 2,
    },
    ...railChefs.map((c, i) => ({
      id: ids.signatureMenus[c.key],
      chefId: ids.chefs[c.key],
      name: `${c.headline} Signature`,
      minBookingPaise: rupees(4000),
      offersJain: c.jain ?? false,
      isLive: true,
      sort: i,
    })),
  ];

  const menuBands: Insert<S['menuBands']>[] = [
    ...(
      [
        ['gujaratiClassic', 2, 4, 2200],
        ['gujaratiClassic', 5, 10, 1800],
        ['gujaratiClassic', 11, 20, 1500],
        ['festiveThali', 8, 10, 2300],
        ['festiveThali', 11, 20, 1900],
        ['festiveThali', 21, 40, 1650],
        ['everyday', 2, 4, 1100],
        ['everyday', 5, 10, 900],
        ['everyday', 11, 20, 750],
      ] as const
    ).map(([menu, minGuests, maxGuests, price]) => ({
      menuId: ids.menus[menu],
      minGuests,
      maxGuests,
      pricePerGuestPaise: rupees(price),
    })),
    ...railChefs.map((c) => ({
      menuId: ids.signatureMenus[c.key],
      minGuests: 2,
      maxGuests: 12,
      pricePerGuestPaise: rupees(c.fromPrice),
    })),
  ];

  const menuCourses: Insert<S['menuCourses']>[] = courseNames.map((name, position) => ({
    id: ids.courses[courseKey(name)],
    menuId: ids.menus.gujaratiClassic,
    name,
    position,
  }));

  const menuOptions: Insert<S['menuOptions']>[] = ananyaOptions.map(
    ([name, course, extra, jainFlag, needsOven], i) => ({
      id: ids.options[dishKey(name)],
      courseId: ids.courses[courseKey(course)],
      dishId: ids.dishes[dishKey(name)],
      extraPaise: rupees(extra),
      jainFlag,
      needsOven: needsOven ?? false,
      ovenAltText: needsOven ? 'Served as shrikhand cups' : null,
      position: i,
    }),
  );

  const addonRows: Record<(typeof addonKeys)[number], [string, number, string]> = {
    live_jalebi: ['Live jalebi counter', 120, 'Fried hot at your home'],
    extra_farsan: ['Extra farsan · Khaman', 60, 'A third starter'],
    second_dessert: ['Second dessert · Gulab Jamun', 80, 'Served warm'],
    masala_chaas: ['Masala chaas', 40, 'Spiced buttermilk'],
    papad_salad: ['Papad, salad & pickle', 30, 'On the side'],
  };
  const menuAddons: Insert<S['menuAddons']>[] = addonKeys.map((key) => {
    const [name, price, note] = addonRows[key];
    return {
      id: ids.addons[key],
      menuId: ids.menus.gujaratiClassic,
      name,
      pricePerGuestPaise: rupees(price),
      note,
    };
  });

  const addresses: Insert<S['addresses']>[] = [
    {
      id: ids.addresses.rahulHome,
      userId: ids.users.rahul,
      label: 'home',
      line1: 'Prahlad Nagar',
      area: 'Prahlad Nagar',
      city: 'Ahmedabad',
      pincode: '380015',
      lat: 23.012,
      lng: 72.511,
      serviceAreaId: ids.serviceAreas.ahdWest,
      isDefault: true,
    },
    {
      id: ids.addresses.krupaHome,
      userId: ids.users.krupa,
      label: 'home',
      line1: 'Satellite',
      area: 'Satellite',
      city: 'Ahmedabad',
      pincode: '380015',
      lat: 23.03,
      lng: 72.525,
      serviceAreaId: ids.serviceAreas.ahdWest,
      isDefault: true,
    },
  ];

  const foodProfiles: Insert<S['foodProfiles']>[] = [
    { userId: ids.users.krupa, allergies: ['peanut'], rules: { jainCount: 4 } },
  ];

  const bookings: Insert<S['bookings']>[] = [
    {
      id: ids.bookings.sz1042,
      code: 'SZ-1042',
      guestId: ids.users.rahul,
      chefId: ananya,
      menuId: ids.menus.gujaratiClassic,
      addressId: ids.addresses.rahulHome,
      date: '2026-11-07',
      slot: 'dinner',
      guests: 6,
      foodRule: 'regular',
      groceriesBy: 'chef',
      state: 'paid_out',
      priceSnapshot: { menu: 'Gujarati Classic', band: '5–10', perGuestPaise: rupees(1800) },
      ...split(6 * rupees(1800)),
      allergiesAckAt: at('2026-11-04T06:00:00Z'),
      acceptedAt: at('2026-11-04T06:00:00Z'),
      startedAt: at('2026-11-07T12:05:00Z'),
      doneAt: at('2026-11-07T15:40:00Z'),
      completedAt: at('2026-11-07T15:45:00Z'),
      paidOutAt: at('2026-11-08T15:45:00Z'),
    },
    {
      id: ids.bookings.sz1048,
      code: 'SZ-1048',
      guestId: ids.users.krupa,
      chefId: ananya,
      menuId: ids.menus.festiveThali,
      addressId: ids.addresses.krupaHome,
      date: '2026-11-15',
      slot: 'lunch',
      guests: 10,
      foodRule: 'regular',
      groceriesBy: 'chef',
      state: 'requested',
      priceSnapshot: {
        menu: 'Festive Thali',
        band: '8–10',
        perGuestPaise: rupees(2300),
        addons: ['Live jalebi counter'],
      },
      ...split(10 * (rupees(2300) + rupees(120))),
    },
    // G11/G12 demo for Rahul: one coming up, one the chef didn't take.
    {
      id: ids.bookings.sz1051,
      code: 'SZ-1051',
      guestId: ids.users.rahul,
      chefId: ananya,
      menuId: ids.menus.gujaratiClassic,
      addressId: ids.addresses.rahulHome,
      date: '2026-12-19',
      slot: 'dinner',
      guests: 6,
      foodRule: 'regular',
      groceriesBy: 'chef',
      state: 'confirmed',
      priceSnapshot: { menu: 'Gujarati Classic', band: '5–10', perGuestPaise: rupees(1800) },
      ...split(6 * rupees(1800)),
      allergiesAckAt: at('2026-11-20T06:00:00Z'),
      acceptedAt: at('2026-11-20T06:00:00Z'),
    },
    {
      id: ids.bookings.sz1050,
      code: 'SZ-1050',
      guestId: ids.users.rahul,
      chefId: ids.chefs.rohan,
      menuId: ids.signatureMenus.rohan,
      addressId: ids.addresses.rahulHome,
      date: '2026-12-13',
      slot: 'dinner',
      guests: 6,
      foodRule: 'regular',
      groceriesBy: 'chef',
      state: 'declined',
      priceSnapshot: { menu: 'Signature', band: '2–12', perGuestPaise: rupees(2200) },
      ...split(6 * rupees(2200)),
      cancelledBy: 'system',
      cancelReason: 'No answer in 2 hours',
    },
    // C05 demo for Ananya: a fresh request from Krupa, who has a peanut allergy.
    {
      id: ids.bookings.sz1052,
      code: 'SZ-1052',
      guestId: ids.users.krupa,
      chefId: ananya,
      menuId: ids.menus.gujaratiClassic,
      addressId: ids.addresses.krupaHome,
      date: '2026-12-20',
      slot: 'lunch',
      guests: 8,
      foodRule: 'jain',
      groceriesBy: 'chef',
      state: 'requested',
      priceSnapshot: { menu: 'Gujarati Classic', band: '5–10', perGuestPaise: rupees(1800) },
      ...split(8 * rupees(1800)),
    },
  ];

  const bookingItems: Insert<S['bookingItems']>[] = (
    [
      ['Starter 1', 'Khandvi Tacos'],
      ['Starter 2', 'Patra'],
      ['Main 1', 'Deconstructed Undhiyu'],
      ['Main 2', 'Gujarati Dal'],
      ['Bread & rice', 'Phulka & Jeera Rice'],
      ['Dessert', 'Gulab Jamun'],
    ] as const
  ).map(([course, dishName], i) => ({
    id: ids.bookingItems.sz1051[i]!,
    bookingId: ids.bookings.sz1051,
    course,
    dishName,
  }));

  const bookingEvents: Insert<S['bookingEvents']>[] = [
    ...sz1042Flow.map(([fromState, toState, actor, when], i) => ({
      id: ids.bookingEvents.sz1042[i]!,
      bookingId: ids.bookings.sz1042,
      fromState,
      toState,
      actor,
      at: at(when),
    })),
    ...(
      [
        ['sz1048', 0, null, 'payment_pending', 'guest', '2026-11-12T09:00:00Z'],
        ['sz1048', 1, 'payment_pending', 'requested', 'system', '2026-11-12T09:02:00Z'],
        ['sz1051', 0, null, 'payment_pending', 'guest', '2026-11-20T05:00:00Z'],
        ['sz1051', 1, 'payment_pending', 'requested', 'system', '2026-11-20T05:01:00Z'],
        ['sz1051', 2, 'requested', 'confirmed', 'chef', '2026-11-20T06:00:00Z'],
        ['sz1050', 0, null, 'payment_pending', 'guest', '2026-11-21T05:00:00Z'],
        ['sz1050', 1, 'payment_pending', 'requested', 'system', '2026-11-21T05:01:00Z'],
        ['sz1050', 2, 'requested', 'declined', 'system', '2026-11-21T07:01:00Z'],
        ['sz1052', 0, null, 'payment_pending', 'guest', '2026-11-22T04:00:00Z'],
        ['sz1052', 1, 'payment_pending', 'requested', 'system', '2026-11-22T04:01:00Z'],
      ] as const
    ).map(([code, i, fromState, toState, actor, when]) => ({
      id: ids.bookingEvents[code][i]!,
      bookingId: ids.bookings[code],
      fromState,
      toState,
      actor,
      at: at(when),
    })),
  ];

  const tips: Insert<S['tips']>[] = [
    { id: ids.tips.sz1042, bookingId: ids.bookings.sz1042, amountPaise: rupees(200) },
  ];

  const reviews: Insert<S['reviews']>[] = [
    {
      id: ids.reviews.sz1042Guest,
      bookingId: ids.bookings.sz1042,
      authorSide: 'guest',
      stars: 5,
      text: 'Wonderful dinner for the family.',
    },
  ];

  const promoCodes: Insert<S['promoCodes']>[] = [
    {
      code: 'FIRSTFEAST',
      kind: 'flat',
      amountPaise: rupees(500),
      perDeviceLimit: 1,
      validFrom: at('2026-11-01T00:00:00Z'),
      validTo: at('2027-03-31T18:29:59Z'),
    },
  ];

  const ledgerAccounts: Insert<S['ledgerAccounts']>[] = ledgerKinds.map((kind) => ({
    id: ids.ledgerAccounts[kind],
    kind,
  }));

  // C10: Ananya is off Monday–Wednesday; rail chefs cook lunch and dinner daily.
  const cookingDays: Insert<S['cookingDays']>[] = [
    ...[0, 4, 5, 6].map((weekday) => ({
      chefId: ananya,
      weekday,
      slots: ['lunch' as const, 'dinner' as const, 'late' as const],
    })),
    ...railChefs.flatMap((c) =>
      [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        chefId: ids.chefs[c.key],
        weekday,
        slots: ['lunch' as const, 'dinner' as const],
      })),
    ),
  ];

  const searchSynonyms: Insert<S['searchSynonyms']>[] = [
    { term: 'dhokla', synonym: 'dhokra' },
    { term: 'dhokla', synonym: 'ઢોકળા' },
    { term: 'undhiyu', synonym: 'undhiya' },
  ];

  // G07 shows only verified proofs; the second stays hidden until ops approves it.
  const chefProofs: Insert<S['chefProofs']>[] = [
    {
      id: ids.chefProofs.ananyaKitchen,
      chefId: ananya,
      kind: 'kitchen',
      title: 'Hotel kitchen, Ahmedabad',
      detail: '3 years on the Gujarati line',
      status: 'ok',
    },
    {
      id: ids.chefProofs.ananyaCert,
      chefId: ananya,
      kind: 'certificate',
      title: 'Food safety course',
      status: 'review',
    },
  ];

  return {
    users,
    serviceAreas,
    chefs,
    chefCuisines,
    chefFoodRules,
    chefOccasions,
    cookingDays,
    chefProofs,
    dishes,
    setMenus,
    menuBands,
    menuCourses,
    menuOptions,
    menuAddons,
    addresses,
    foodProfiles,
    bookings,
    bookingItems,
    bookingEvents,
    tips,
    reviews,
    promoCodes,
    ledgerAccounts,
    searchSynonyms,
  };
}
