import { z } from 'zod';
import { ChefFigure } from './discovery';
import { BudgetTier, FoodRule, GroceriesBy, Slot } from './enums';
import { Paise } from './money';

export const MAX_PROPOSALS = 3;

/** Business rules §6, per guest; `maxPaise` null = no upper end. */
export const BUDGET_RANGES = {
  simple: { minPaise: 50_000, maxPaise: 80_000 },
  special: { minPaise: 80_000, maxPaise: 150_000 },
  premium: { minPaise: 150_000, maxPaise: null },
} as const satisfies Record<
  z.infer<typeof BudgetTier>,
  { minPaise: number; maxPaise: number | null }
>;

export const CreateMenuRequestBody = z
  .object({
    occasion: z.string().trim().min(1).max(40),
    guests: z.number().int().min(2).max(100),
    date: z.iso.date(),
    slot: Slot,
    cuisines: z.array(z.string().trim().min(1).max(30)).max(6).default([]),
    foodRule: FoodRule.default('regular'),
    budgetTier: BudgetTier,
    mustHaves: z.string().trim().max(200).nullable().default(null),
    groceries: GroceriesBy.default('chef'),
    addressId: z.string().min(1),
  })
  .meta({ id: 'CreateMenuRequestBody' });
export type CreateMenuRequestBody = z.infer<typeof CreateMenuRequestBody>;

export const MenuRequestStatusView = z.enum(['open', 'closed', 'booked', 'expired']);

const RequestFields = z.object({
  id: z.string(),
  code: z.string(),
  occasion: z.string(),
  guests: z.number().int(),
  date: z.iso.date(),
  slot: Slot,
  cuisines: z.array(z.string()),
  foodRule: FoodRule,
  budgetTier: BudgetTier,
  mustHaves: z.string().nullable(),
  groceries: GroceriesBy,
  area: z.string(),
  /** `expired` once the reply window passed with fewer than 3 menus. */
  status: MenuRequestStatusView,
  replyDeadlineAt: z.iso.datetime(),
});

export const ProposalMenu = z
  .object({
    name: z.string(),
    dishes: z.array(z.object({ course: z.string(), name: z.string() })),
  })
  .meta({ id: 'ProposalMenu' });

export const Proposal = z
  .object({
    id: z.string(),
    chef: z.object({
      id: z.string(),
      slug: z.string(),
      displayName: z.string(),
      figure: ChefFigure.nullable(),
      ratingAvg: z.number().nullable(),
      ratingCount: z.number().int(),
    }),
    menu: ProposalMenu,
    pricePerGuestPaise: Paise,
    /** Price × guests before fees; the booking quote adds the rest. */
    menuTotalPaise: Paise,
    bringsHelper: z.boolean(),
    note: z.string().nullable(),
    heldUntil: z.iso.datetime(),
    status: z.enum(['sent', 'chosen', 'expired', 'withdrawn']),
  })
  .meta({ id: 'Proposal' });

export const MenuRequest = RequestFields.extend({
  invitedChefs: z.number().int(),
  proposals: z.array(Proposal),
}).meta({ id: 'MenuRequest' });
export type MenuRequest = z.infer<typeof MenuRequest>;

export const MenuRequestList = z
  .object({ items: z.array(RequestFields.extend({ proposalCount: z.number().int() })) })
  .meta({ id: 'MenuRequestList' });

/** C21: the chef never sees the guest's address or number. */
export const PartnerMenuRequest = RequestFields.extend({
  guestName: z.string(),
  budget: z.object({ minPaise: Paise, maxPaise: Paise.nullable() }),
  invitedChefs: z.number().int(),
  replies: z.number().int(),
  myProposal: Proposal.omit({ chef: true }).nullable(),
}).meta({ id: 'PartnerMenuRequest' });
export type PartnerMenuRequest = z.infer<typeof PartnerMenuRequest>;

export const PartnerMenuRequestList = z
  .object({ items: z.array(PartnerMenuRequest) })
  .meta({ id: 'PartnerMenuRequestList' });

export const ProposalBody = z
  .object({
    name: z.string().trim().min(1).max(60),
    dishIds: z.array(z.string()).min(1).max(20),
    pricePerGuestPaise: Paise.min(10_000),
    bringsHelper: z.boolean().default(false),
    note: z.string().trim().max(300).nullable().default(null),
  })
  .meta({ id: 'ProposalBody' });
export type ProposalBody = z.infer<typeof ProposalBody>;

export const ProposalEarnings = z
  .object({ grossPaise: Paise, feePaise: Paise, earnPaise: Paise })
  .meta({ id: 'ProposalEarnings' });

export const ProposalEarningsQuery = z.object({
  pricePerGuestPaise: z.coerce.number().int().min(0),
});

export const MenuRequestCreated = z
  .object({ id: z.string(), code: z.string(), matchedChefs: z.number().int() })
  .meta({ id: 'MenuRequestCreated' });
