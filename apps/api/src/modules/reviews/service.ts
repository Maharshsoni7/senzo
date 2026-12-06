import type { RateGuestBody, ReviewChefBody } from '@senzo/schemas';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../../db';
import { chefs, reviews } from '../../db/schema';
import { AppError } from '../../lib/errors';
import * as repo from './repo';

const FINISHED = ['completed', 'paid_out'];

type Side = 'guest' | 'chef';

async function rateable(db: Db, bookingId: string, side: Side, isOwner: (b: Booking) => boolean) {
  const b = await repo.bookingFor(db, bookingId);
  if (!b || !isOwner(b)) throw new AppError('NOT_FOUND', 404, 'Booking not found');
  if (!FINISHED.includes(b.state)) {
    throw new AppError('STATE_CONFLICT', 409, 'You can rate once the job is finished');
  }
  if (await repo.reviewBy(db, bookingId, side)) {
    throw new AppError('STATE_CONFLICT', 409, 'Already rated');
  }
  return b;
}
type Booking = NonNullable<Awaited<ReturnType<typeof repo.bookingFor>>>;

/** The unique (booking, side) index catches a double tap that slips past the check above. */
async function once<T>(write: () => Promise<T>) {
  try {
    return await write();
  } catch (err) {
    if (String(err).includes('UNIQUE')) throw new AppError('STATE_CONFLICT', 409, 'Already rated');
    throw err;
  }
}

/** G13. Public review; the chef's average moves in the same batch. */
export async function reviewChef(db: Db, guestId: string, bookingId: string, body: ReviewChefBody) {
  const b = await rateable(db, bookingId, 'guest', (x) => x.guestId === guestId);
  const [[row]] = await once(() =>
    db.batch([
      db
        .insert(reviews)
        .values({ bookingId, authorSide: 'guest', stars: body.stars, text: body.text || null })
        .returning({ id: reviews.id, stars: reviews.stars }),
      db
        .update(chefs)
        .set({
          ratingAvg: sql`(coalesce(${chefs.ratingAvg}, 0) * ${chefs.ratingCount} + ${body.stars}) * 1.0 / (${chefs.ratingCount} + 1)`,
          ratingCount: sql`${chefs.ratingCount} + 1`,
        })
        .where(eq(chefs.id, b.chefId)),
    ]),
  );
  return row!;
}

/** C15. Private to Senzo's team; never shown to the guest or in public reviews. */
export async function rateGuest(db: Db, chefId: string, bookingId: string, body: RateGuestBody) {
  await rateable(db, bookingId, 'chef', (x) => x.chefId === chefId);
  const [row] = await once(() =>
    db
      .insert(reviews)
      .values({
        bookingId,
        authorSide: 'chef',
        stars: body.stars,
        tags: [...new Set(body.tags)],
        text: body.note || null,
        isPrivate: true,
        doNotMatch: body.doNotMatch,
      })
      .returning({ id: reviews.id, stars: reviews.stars }),
  );
  return row!;
}

export const myReview = async (db: Db, bookingId: string) => {
  const r = await repo.reviewBy(db, bookingId, 'guest');
  return r ? { stars: r.stars } : null;
};

export const guestRated = async (db: Db, bookingId: string) =>
  !!(await repo.reviewBy(db, bookingId, 'chef'));
