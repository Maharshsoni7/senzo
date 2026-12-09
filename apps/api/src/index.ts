import { createApp } from './app';
import { createDb } from './db';
import type { Bindings } from './env';
import { log } from './lib/log';
import { dispatchOutbox } from './modules/notifications/service';

export { SlotLock } from './durable/slot-lock';
export { BookingTimers } from './workflows/booking-timers';

const app = createApp();

export default {
  fetch: app.fetch,
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      dispatchOutbox(createDb(env.DB)).catch((err: unknown) =>
        log.error('outbox dispatch failed', { error: String(err) }),
      ),
    );
  },
} satisfies ExportedHandler<Bindings>;
