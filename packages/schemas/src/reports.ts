import { z } from 'zod';
import { BookingDetail } from './bookings';
import { ReportCategory } from './enums';

export const ReportBody = z
  .object({ category: ReportCategory, details: z.string().trim().max(1000).optional() })
  .meta({ id: 'ReportBody' });
export type ReportBody = z.infer<typeof ReportBody>;

export const ReportResult = z
  .object({ code: z.string(), booking: BookingDetail })
  .meta({ id: 'ReportResult' });

/** Location is optional: SOS must work when the guest refuses location. */
export const SosBody = z
  .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
  .partial()
  .meta({ id: 'SosBody' });

export const SosResult = z.object({ at: z.iso.datetime() }).meta({ id: 'SosResult' });
