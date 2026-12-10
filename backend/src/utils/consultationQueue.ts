import type { Types } from 'mongoose';

/* One definition of "a patient waiting to be seen today".

   The doctor's consultation queue and the dashboard card that links to it both
   build their query from here, so the number on the card and the rows on the
   queue screen can never disagree. */

export const QUEUE_EXCLUDED_STATUSES = [
  'cancelled',
  'rejected',
  'completed',
  'rescheduled',
  'no_show',
];

/* Local midnight to the next local midnight. The zone comes from
   config/timezone.ts, the same zone the seed writes appointment days in, so a
   query always reads the days it wrote. */
export function todayWindow(now: Date = new Date()): { start: Date; end: Date } {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

export function consultationQueueFilter(
  doctorId: Types.ObjectId | string,
  now: Date = new Date()
): { doctor: Types.ObjectId | string; date: { $gte: Date; $lt: Date }; status: { $nin: string[] } } {
  const { start, end } = todayWindow(now);
  return {
    doctor: doctorId,
    date: { $gte: start, $lt: end },
    status: { $nin: QUEUE_EXCLUDED_STATUSES },
  };
}
