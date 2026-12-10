/* One place for how numbers and dates are displayed across the app.

   Numbers: Latin digits with a comma thousands separator and a dot decimal
   separator (1,500 / 1,234.50), the same on every screen, in tables, totals,
   reports and printouts. Dates keep their current field order and Arabic
   month names; only the digits follow the same convention.

   Change a locale here and every formatted number and date in the app
   follows. Never pass a locale literal to toLocaleString / toLocaleDateString
   directly: use these constants (or the helpers below) so the format cannot
   drift between screens. */

/** Plain numbers, quantities, counters: 1500 -> "1,500" */
export const NUMBER_LOCALE = 'en-US';

/** Dates and timestamps: keeps the Arabic field order and month names, Latin digits. */
export const DATE_LOCALE = 'ar-EG-u-nu-latn';

/** Same as DATE_LOCALE but for the long written-out form (weekday + month name). */
export const LONG_DATE_LOCALE = 'ar-SA-u-nu-latn';

/** Currency amounts: keeps the Arabic currency layout, Latin digits and separators. */
export const CURRENCY_LOCALE = 'ar-SA-u-nu-latn';

/** Two decimals, for money: 1234.5 -> "1,234.50" */
export const AMOUNT_OPTIONS: Intl.NumberFormatOptions = {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
};

/** Format any number-ish value with the app's number format. Blank for null/undefined/NaN. */
export function formatNumber(
  value: number | string | null | undefined,
  options?: Intl.NumberFormatOptions
): string {
  if (value === null || value === undefined || value === '') return '';
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '';
  return n.toLocaleString(NUMBER_LOCALE, options);
}

/** Format a money amount with two decimals and the app's number format. */
export function formatAmount(value: number | string | null | undefined): string {
  return formatNumber(value, AMOUNT_OPTIONS);
}

/** Format a date with the app's date format. Blank for missing values. */
export function formatDate(
  value: string | number | Date | null | undefined,
  options?: Intl.DateTimeFormatOptions
): string {
  if (value === null || value === undefined || value === '') return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(DATE_LOCALE, options);
}

/** Format a date and time with the app's date format. Blank for missing values. */
export function formatDateTime(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(DATE_LOCALE);
}
