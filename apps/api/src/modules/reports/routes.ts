import { createRoute, z } from '@hono/zod-openapi';
import { Problem, ReportBody, ReportResult, SosBody, SosResult } from '@senzo/schemas';
import { createRouter } from '../../lib/router';
import { requireAuth } from '../../middleware/auth';
import { raiseSos, reportProblem } from './service';

const json = <T>(description: string, schema: T) => ({
  description,
  content: { 'application/json': { schema } },
});
const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: Problem } },
});
const body = <T>(schema: T) => ({
  body: { required: true, content: { 'application/json': { schema } } },
});
const params = z.object({ bookingId: z.string().min(1) });
const guarded = { tags: ['bookings'], security: [{ bearer: [] }], middleware: [requireAuth] };

export const reportRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'post',
      path: '/{bookingId}/reports',
      operationId: 'reportProblem',
      summary: 'Report a problem; the payout stays on hold until support decides (G19)',
      ...guarded,
      request: { params, ...body(ReportBody) },
      responses: {
        201: json('The SR- ticket and the booking, now disputed', ReportResult),
        400: problem('Bad body'),
        401: problem('Not signed in'),
        404: problem("No such booking, or it isn't this guest's"),
        409: problem('Not during or just after the job, or already reported'),
      },
    }),
    async (c) =>
      c.json(
        await reportProblem(
          c.get('db'),
          c.env.OTP_PEPPER,
          c.get('userId')!,
          c.req.valid('param').bookingId,
          c.req.valid('json'),
        ),
        201,
      ),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/{bookingId}/sos',
      operationId: 'raiseSos',
      summary: 'Alert Senzo support during a job, with location if the guest allows it (G19)',
      ...guarded,
      request: { params, ...body(SosBody) },
      responses: {
        201: json('Support has been alerted', SosResult),
        401: problem('Not signed in'),
        404: problem("No such booking, or it isn't this guest's"),
        409: problem('No job on for this booking'),
      },
    }),
    async (c) =>
      c.json(
        await raiseSos(
          c.get('db'),
          c.get('userId')!,
          c.req.valid('param').bookingId,
          c.req.valid('json'),
        ),
        201,
      ),
  );
