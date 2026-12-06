import { getPlatformProxy } from 'wrangler';
import { createDb } from '../src/db';
import type { Bindings } from '../src/env';
import { seed } from '.';

const { env, dispose } = await getPlatformProxy<Bindings>();
const { statements } = await seed(createDb(env.DB));
console.log(`Reset local D1 (senzo-dev) and ran ${statements} seed statements`);
await dispose();
