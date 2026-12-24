import { describe, expect, it } from 'vitest';
import { buildData } from '../../../seed/data';
import { makeIds } from '../../../seed/ids';
import { priceQuote, type MenuForQuote, type QuoteInput } from './engine';

const ids = makeIds();
const seed = buildData(ids);

// Gujarati Classic from the seed (G22 mockup).
const menu: MenuForQuote = {
  id: ids.menus.gujaratiClassic,
  chefId: ids.chefs.ananya,
  bookable: true,
  chefMaxGuests: 40,
  minBookingPaise: 400_000,
  grocerySavingPaise: 25_000,
  offersJain: true,
  offersNog: true,
  bands: seed.menuBands.filter((b) => b.menuId === ids.menus.gujaratiClassic),
  courses: seed.menuCourses.map((c) => ({
    id: c.id!,
    name: c.name,
    position: c.position,
    options: seed.menuOptions
      .filter((o) => o.courseId === c.id)
      .map((o) => ({
        id: o.id!,
        dishName: seed.dishes.find((d) => d.id === o.dishId)!.name,
        extraPaise: o.extraPaise ?? 0,
        jainFlag: o.jainFlag ?? 'ok',
        needsOven: o.needsOven ?? false,
        ovenAltText: o.ovenAltText ?? null,
        position: o.position,
      })),
  })),
  addons: seed.menuAddons.map((a) => ({
    id: a.id!,
    name: a.name,
    pricePerGuestPaise: a.pricePerGuestPaise,
  })),
};

const base: QuoteInput = {
  guests: 6,
  foodRule: 'regular',
  optionIds: [],
  addonIds: [],
  groceriesBy: 'chef',
  kitchen: { gas: true, oven: true },
};
const quote = (over: Partial<QuoteInput> = {}) => priceQuote(menu, { ...base, ...over });

describe('priceQuote', () => {
  it('6 guests at ₹1,800: ₹10 platform fee and processing, guest pays ₹11,072', () => {
    const q = quote();
    expect(q.perGuestPaise).toBe(180_000);
    expect(q.menuTotalPaise).toBe(1_080_000);
    expect(q.convenienceFeePaise + q.convenienceFeeGstPaise).toBe(1_000);
    expect(q.convenienceFeeGstPaise).toBe(153);
    expect(q.processingFeePaise).toBe(26_200);
    expect(q.totalPaise).toBe(1_107_200);
    expect(q.bookable).toBe(true);
    expect(q.items.map((i) => i.dishName)).toEqual([
      'Khandvi Tacos',
      'Patra',
      'Deconstructed Undhiyu',
      'Gujarati Dal',
      'Phulka & Jeera Rice',
      'Kesar Shrikhand Tart',
    ]);
  });

  it('takes a flat ₹10 (GST inside) from the chef, whatever the group size', () => {
    expect(quote().chef).toEqual({
      platformFeePaise: 847,
      platformFeeGstPaise: 153,
      earningsPaise: 1_079_000,
    });
  });

  it.each([
    [2, 220_000],
    [4, 220_000],
    [5, 180_000],
    [10, 180_000],
    [11, 150_000],
    [20, 150_000],
  ])('prices %i guests from the right band', (guests, perGuest) => {
    expect(quote({ guests }).perGuestPaise).toBe(perGuest);
  });

  it.each([1, 21])('rejects %i guests outside every band', (guests) => {
    expect(() => quote({ guests })).toThrow(
      expect.objectContaining({ code: 'GUESTS_OUT_OF_RANGE' }),
    );
  });

  it('caps guests at the chef’s capacity', () => {
    expect(() => priceQuote({ ...menu, chefMaxGuests: 8 }, { ...base, guests: 10 })).toThrow(
      expect.objectContaining({
        code: 'GUESTS_OUT_OF_RANGE',
        detail: 'This menu is for 2–8 guests',
      }),
    );
  });

  it('adds dish upgrades and add-ons per guest', () => {
    const q = quote({
      optionIds: [ids.options.paneer_tikka, ids.options.mango_rasmalai],
      addonIds: [ids.addons.live_jalebi, ids.addons.live_jalebi],
    });
    expect(q.perGuestPaise).toBe(180_000 + 15_000 + 10_000 + 12_000);
    expect(q.addons).toHaveLength(1);
  });

  it('takes the grocery saving off when the guest buys', () => {
    const q = quote({ groceriesBy: 'guest' });
    expect(q.groceriesSavingPerGuestPaise).toBe(25_000);
    expect(q.perGuestPaise).toBe(155_000);
  });

  it('is not bookable below the chef minimum, but still prices', () => {
    expect(quote({ guests: 2 }).bookable).toBe(true);
    const q = quote({ guests: 2, groceriesBy: 'guest' });
    expect(q.menuTotalPaise).toBe(390_000);
    expect(q.bookable).toBe(false);
    expect(q.warnings.map((w) => w.code)).toContain('BELOW_CHEF_MINIMUM');
  });

  it('swaps not-Jain dishes for the first Jain-safe option in Jain mode', () => {
    const q = quote({ foodRule: 'jain', optionIds: [ids.options.batata_vada] });
    const starter2 = q.items.find((i) => i.course === 'Starter 2')!;
    expect(starter2).toMatchObject({ dishName: 'Patra', swappedFrom: 'Batata Vada' });
    expect(q.warnings.map((w) => w.code)).toEqual(['JAIN_SWAPPED']);
    expect(q.perGuestPaise).toBe(quote().perGuestPaise);
  });

  it('keeps not-Jain dishes outside Jain mode and marks Jain versions', () => {
    expect(quote({ optionIds: [ids.options.batata_vada] }).items[1]!.dishName).toBe('Batata Vada');
    const undhiyu = quote({ foodRule: 'jain' }).items.find((i) => i.course === 'Main 1')!;
    expect(undhiyu.jainVersion).toBe(true);
  });

  it('serves oven dishes another way when there is no oven', () => {
    const tart = quote({ kitchen: { gas: true, oven: false } }).items.at(-1)!;
    expect(tart.servedAs).toBe('Served as shrikhand cups');
  });

  it('adds a one-off induction when there is no gas', () => {
    const q = quote({ kitchen: { gas: false, oven: true } });
    expect(q.oneOffs).toEqual([{ kind: 'induction', amountPaise: 20_000 }]);
    expect(q.menuTotalPaise).toBe(1_080_000 + 20_000);
  });

  it('applies a flat promo to what the guest pays, not to the chef', () => {
    const q = quote({
      promo: { code: 'FIRSTFEAST', kind: 'flat', amountPaise: 50_000, percentBps: null },
    });
    expect(q.promo).toEqual({ code: 'FIRSTFEAST', discountPaise: 50_000 });
    expect(q.totalPaise).toBe(1_031_000 + 25_000);
    expect(q.chef.earningsPaise).toBe(1_079_000);
  });

  it('rejects options from another menu or two dishes for one course', () => {
    expect(() => quote({ optionIds: ['opt_other'] })).toThrow(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }),
    );
    expect(() => quote({ optionIds: [ids.options.dhokla, ids.options.khandvi_tacos] })).toThrow(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }),
    );
  });

  it('refuses a food rule the menu does not offer', () => {
    expect(() =>
      priceQuote({ ...menu, offersNog: false }, { ...base, foodRule: 'no_onion_garlic' }),
    ).toThrow(expect.objectContaining({ code: 'FOOD_RULE_UNAVAILABLE' }));
  });
});
