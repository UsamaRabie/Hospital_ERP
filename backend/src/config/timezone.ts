/* Day boundaries in this app are local midnights.

   An appointment's `date` is the midnight that starts its day, and every
   "today" query recomputes that midnight. If the two are computed in different
   timezones - a database seeded on a machine in Cairo, the API running on a
   host in UTC - the stored midnight lands one day outside the query window, so
   today's appointments, the doctor's queue and the daily reports all come up
   empty even though the rows exist.

   Fixing the process timezone once, before any other module runs, makes every
   day boundary in the API and in the seed come from the same zone whatever the
   host is set to. Data already written as local midnight in this zone stays
   correct, so nothing has to be migrated.

   Set APP_TIMEZONE to the hospital's zone. The default is Cairo. */

import 'dotenv/config';

const DEFAULT_TIMEZONE = 'Africa/Cairo';

export const appTimezone = process.env.APP_TIMEZONE || DEFAULT_TIMEZONE;

try {
  /* Throws for a name the runtime does not know, so a typo cannot silently
     fall back to the host timezone. */
  new Intl.DateTimeFormat('en-US', { timeZone: appTimezone });
} catch {
  throw new Error(`APP_TIMEZONE is not a valid IANA timezone: "${appTimezone}"`);
}

process.env.TZ = appTimezone;
