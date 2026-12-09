import {
  BUDGET_RANGES,
  MAX_PROPOSALS,
  type CreateMenuRequestBody,
  type ProposalBody,
} from '@senzo/schemas';
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db';
import {
  addresses,
  chefs,
  dishes,
  menuRequests,
  outboxEvents,
  proposals,
  requestInvites,
  users,
} from '../../db/schema';
import { ulid } from 'ulidx';
import { AppError } from '../../lib/errors';
import { istDate } from '../../lib/time';
import { listChefs, shortName } from '../discovery/service';
import { earnPerGuest } from '../partner-menus/service';

/** Q5 default (business rules §6): 6 h for chefs to reply. */
export const REPLY_WINDOW_MS = 6 * 3_600_000;
/** Business rules §6: a proposal's price is held for 24 h. */
export const PRICE_HOLD_MS = 24 * 3_600_000;
const MAX_INVITES = 20;

type RequestRow = typeof menuRequests.$inferSelect;
type ProposalRow = typeof proposals.$inferSelect;

const iso = (ms: number) => new Date(ms).toISOString();

function statusOf(r: RequestRow, replies: number, now: number) {
  if (r.status === 'open' && (replies >= MAX_PROPOSALS || now >= r.replyDeadlineAt)) {
    return replies > 0 ? 'closed' : 'expired';
  }
  return r.status;
}

const proposalStatus = (p: ProposalRow, now: number) =>
  p.status === 'sent' && now >= p.heldUntil ? 'expired' : p.status;

function requestView(r: RequestRow, area: string, replies: number, now: number) {
  return {
    id: r.id,
    code: r.code,
    occasion: r.occasion,
    guests: r.guests ?? 0,
    date: r.date,
    slot: r.slot,
    cuisines: r.cuisines,
    foodRule: r.foodRule,
    budgetTier: r.budgetTier,
    mustHaves: r.mustHaves,
    groceries: r.groceries,
    area,
    status: statusOf(r, replies, now),
    replyDeadlineAt: iso(r.replyDeadlineAt),
  };
}

type ProposalMenu = { name: string; dishes: { course: string; name: string }[] };

function proposalView(p: ProposalRow, guests: number, now: number) {
  return {
    id: p.id,
    menu: p.menu as ProposalMenu,
    pricePerGuestPaise: p.pricePerGuestPaise,
    menuTotalPaise: p.pricePerGuestPaise * guests,
    bringsHelper: p.bringsHelper,
    note: p.note,
    heldUntil: iso(p.heldUntil),
    status: proposalStatus(p, now),
  };
}

/**
 * Invites the live chefs that discovery would show for this address, food rule, group size
 * and slot. The address stays on our side; chefs only see its area.
 */
export async function createMenuRequest(
  db: Db,
  guestId: string,
  body: CreateMenuRequestBody,
  now = Date.now(),
) {
  const address = await db
    .select({ lat: addresses.lat, lng: addresses.lng, area: addresses.area })
    .from(addresses)
    .where(and(eq(addresses.id, body.addressId), eq(addresses.userId, guestId)))
    .get();
  if (!address) {
    throw new AppError('VALIDATION_FAILED', 400, 'Pick one of your addresses', {
      addressId: ['Not yours'],
    });
  }
  if (body.date <= istDate(now)) {
    throw new AppError('VALIDATION_FAILED', 400, 'Pick a date from tomorrow', {
      date: ['Too soon'],
    });
  }

  const matched = await listChefs(
    db,
    {
      lat: address.lat,
      lng: address.lng,
      rule: body.foodRule === 'regular' ? undefined : body.foodRule,
      cuisine: body.cuisines.length ? body.cuisines : undefined,
      guests: body.guests,
      date: body.date,
      slot: body.slot,
      limit: MAX_INVITES,
    },
    now,
  );
  const chefIds = matched.items.map((c) => c.id);

  const requestId = ulid();
  await db.batch([
    db.insert(menuRequests).values({
      id: requestId,
      // Next REQ- number in the same statement; the unique index catches a race.
      code: sql`(SELECT 'REQ-' || (COALESCE(MAX(CAST(SUBSTR(code, 5) AS INTEGER)), 200) + 1) FROM menu_requests)`,
      guestId,
      occasion: body.occasion,
      guests: body.guests,
      date: body.date,
      slot: body.slot,
      cuisines: body.cuisines,
      foodRule: body.foodRule,
      budgetTier: body.budgetTier,
      mustHaves: body.mustHaves,
      groceries: body.groceries,
      addressId: body.addressId,
      replyDeadlineAt: now + REPLY_WINDOW_MS,
      createdAt: now,
    }),
    ...(chefIds.length
      ? [
          db
            .insert(requestInvites)
            .values(chefIds.map((chefId) => ({ requestId, chefId, invitedAt: now }))),
        ]
      : []),
    db
      .insert(outboxEvents)
      .values({ type: 'request.created', payload: { requestId }, createdAt: now }),
  ]);
  const { code } = (await db
    .select({ code: menuRequests.code })
    .from(menuRequests)
    .where(eq(menuRequests.id, requestId))
    .get())!;
  return { id: requestId, code, matchedChefs: chefIds.length };
}

async function guestRequest(db: Db, guestId: string, requestId: string) {
  const row = await db
    .select({ request: menuRequests, area: addresses.area })
    .from(menuRequests)
    .innerJoin(addresses, eq(addresses.id, menuRequests.addressId))
    .where(and(eq(menuRequests.id, requestId), eq(menuRequests.guestId, guestId)))
    .get();
  if (!row) throw new AppError('NOT_FOUND', 404, 'Request not found');
  return row;
}

export async function getMenuRequest(db: Db, guestId: string, requestId: string, now = Date.now()) {
  const { request, area } = await guestRequest(db, guestId, requestId);
  const [sent, [invited]] = await db.batch([
    db
      .select({
        proposal: proposals,
        slug: chefs.slug,
        displayName: chefs.displayName,
        figure: chefs.figure,
        ratingAvg: chefs.ratingAvg,
        ratingCount: chefs.ratingCount,
      })
      .from(proposals)
      .innerJoin(chefs, eq(chefs.id, proposals.chefId))
      .where(eq(proposals.requestId, requestId))
      .orderBy(proposals.createdAt),
    db.select({ n: count() }).from(requestInvites).where(eq(requestInvites.requestId, requestId)),
  ]);
  return {
    ...requestView(request, area, sent.length, now),
    invitedChefs: invited?.n ?? 0,
    proposals: sent.map((s) => ({
      ...proposalView(s.proposal, request.guests ?? 0, now),
      chef: {
        id: s.proposal.chefId,
        slug: s.slug,
        displayName: s.displayName,
        figure: s.figure,
        ratingAvg: s.ratingAvg,
        ratingCount: s.ratingCount,
      },
    })),
  };
}

export async function listMenuRequests(db: Db, guestId: string, now = Date.now()) {
  const rows = await db
    .select({ request: menuRequests, area: addresses.area, replies: count(proposals.id) })
    .from(menuRequests)
    .innerJoin(addresses, eq(addresses.id, menuRequests.addressId))
    .leftJoin(proposals, eq(proposals.requestId, menuRequests.id))
    .where(eq(menuRequests.guestId, guestId))
    .groupBy(menuRequests.id)
    .orderBy(desc(menuRequests.createdAt))
    .limit(20);
  return {
    items: rows.map((r) => ({
      ...requestView(r.request, r.area, r.replies, now),
      proposalCount: r.replies,
    })),
  };
}

async function invitedRequest(db: Db, chefId: string, requestId: string) {
  const row = await db
    .select({ request: menuRequests, area: addresses.area, guestName: users.name })
    .from(requestInvites)
    .innerJoin(menuRequests, eq(menuRequests.id, requestInvites.requestId))
    .innerJoin(addresses, eq(addresses.id, menuRequests.addressId))
    .innerJoin(users, eq(users.id, menuRequests.guestId))
    .where(and(eq(requestInvites.requestId, requestId), eq(requestInvites.chefId, chefId)))
    .get();
  if (!row) throw new AppError('NOT_FOUND', 404, 'Request not found');
  return row;
}

async function partnerViews(
  db: Db,
  chefId: string,
  rows: { request: RequestRow; area: string; guestName: string | null }[],
  now: number,
) {
  const ids = rows.map((r) => r.request.id);
  if (ids.length === 0) return [];
  const [sent, invited] = await db.batch([
    db.select().from(proposals).where(inArray(proposals.requestId, ids)),
    db
      .select({ requestId: requestInvites.requestId, n: count() })
      .from(requestInvites)
      .where(inArray(requestInvites.requestId, ids))
      .groupBy(requestInvites.requestId),
  ]);
  return rows.map(({ request: r, area, guestName }) => {
    const replies = sent.filter((p) => p.requestId === r.id);
    const mine = replies.find((p) => p.chefId === chefId);
    return {
      ...requestView(r, area, replies.length, now),
      guestName: shortName(guestName),
      budget: BUDGET_RANGES[r.budgetTier],
      invitedChefs: invited.find((i) => i.requestId === r.id)?.n ?? 0,
      replies: replies.length,
      myProposal: mine ? proposalView(mine, r.guests ?? 0, now) : null,
    };
  });
}

/** Requests the chef was invited to, newest first; closed ones stay so the chef sees the outcome. */
export async function listPartnerRequests(db: Db, chefId: string, now = Date.now()) {
  const rows = await db
    .select({ request: menuRequests, area: addresses.area, guestName: users.name })
    .from(requestInvites)
    .innerJoin(menuRequests, eq(menuRequests.id, requestInvites.requestId))
    .innerJoin(addresses, eq(addresses.id, menuRequests.addressId))
    .innerJoin(users, eq(users.id, menuRequests.guestId))
    .where(eq(requestInvites.chefId, chefId))
    .orderBy(desc(menuRequests.createdAt))
    .limit(30);
  return { items: await partnerViews(db, chefId, rows, now) };
}

export async function getPartnerRequest(
  db: Db,
  chefId: string,
  requestId: string,
  now = Date.now(),
) {
  const row = await invitedRequest(db, chefId, requestId);
  await db
    .update(requestInvites)
    .set({ seenAt: now })
    .where(
      and(
        eq(requestInvites.requestId, requestId),
        eq(requestInvites.chefId, chefId),
        sql`${requestInvites.seenAt} IS NULL`,
      ),
    );
  return (await partnerViews(db, chefId, [row], now))[0]!;
}

/** The chef's "you earn" for a price, so the app never computes money itself. */
export async function proposalEarnings(
  db: Db,
  chefId: string,
  requestId: string,
  pricePerGuestPaise: number,
) {
  const { request } = await invitedRequest(db, chefId, requestId);
  const guests = request.guests ?? 0;
  const earnPaise = earnPerGuest(pricePerGuestPaise) * guests;
  const grossPaise = pricePerGuestPaise * guests;
  return { grossPaise, feePaise: grossPaise - earnPaise, earnPaise };
}

export async function sendProposal(
  db: Db,
  chefId: string,
  requestId: string,
  body: ProposalBody,
  now = Date.now(),
) {
  const { request } = await invitedRequest(db, chefId, requestId);
  const sent = await db.select().from(proposals).where(eq(proposals.requestId, requestId));
  if (sent.some((p) => p.chefId === chefId)) {
    throw new AppError('STATE_CONFLICT', 409, 'You already sent a menu for this request');
  }
  if (statusOf(request, sent.length, now) !== 'open') {
    throw new AppError('STATE_CONFLICT', 409, 'This request is no longer taking menus');
  }

  const own = await db
    .select({ id: dishes.id, name: dishes.name, course: dishes.course })
    .from(dishes)
    .where(and(eq(dishes.chefId, chefId), inArray(dishes.id, body.dishIds)));
  if (own.length !== new Set(body.dishIds).size) {
    throw new AppError('VALIDATION_FAILED', 400, 'Use dishes from your own list', {
      dishIds: ['Unknown dish'],
    });
  }
  const byId = new Map(own.map((d) => [d.id, d]));
  const menu: ProposalMenu = {
    name: body.name,
    dishes: body.dishIds.map((id) => ({ course: byId.get(id)!.course, name: byId.get(id)!.name })),
  };

  const closes = sent.length + 1 >= MAX_PROPOSALS;
  await db.batch([
    db.insert(proposals).values({
      requestId,
      chefId,
      menu,
      pricePerGuestPaise: body.pricePerGuestPaise,
      bringsHelper: body.bringsHelper,
      note: body.note,
      heldUntil: now + PRICE_HOLD_MS,
      createdAt: now,
    }),
    db
      .update(menuRequests)
      .set({ status: closes ? 'closed' : 'open' })
      .where(eq(menuRequests.id, requestId)),
    db.insert(outboxEvents).values({
      type: 'proposal.sent',
      payload: { requestId, chefId },
      createdAt: now,
    }),
  ]);
  return getPartnerRequest(db, chefId, requestId, now);
}
