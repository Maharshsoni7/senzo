import { createApp } from './app';
import { createDb } from './db';
import type { Bindings } from './env';
import { log } from './lib/log';
import { dispatchOutbox } from './modules/notifications/service';
import { resumeEndedPauses } from './modules/partner-account/service';
import { sendPendingRefunds } from './modules/payments/refunds';

export { SlotLock } from './durable/slot-lock';
export { BookingTimers } from './workflows/booking-timers';

const app = createApp();

export default {
  fetch: app.fetch,
  scheduled(_controller, env, ctx) {
    const db = createDb(env.DB);
    const run = async () => {
      await dispatchOutbox(db).catch((err: unknown) =>
        log.error('outbox dispatch failed', { error: String(err) }),
      );
      await resumeEndedPauses(db).catch((err: unknown) =>
        log.error('pause resume failed', { error: String(err) }),
      );
      await sendPendingRefunds(env, db).catch((err: unknown) =>
        log.error('refund sweep failed', { error: String(err) }),
      );
    };
    ctx.waitUntil(run());
  },
} satisfies ExportedHandler<Bindings>;
