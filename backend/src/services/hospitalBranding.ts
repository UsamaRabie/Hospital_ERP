import HospitalSettings from '../models/HospitalSettings';
import { HOSPITAL_NAME, HOSPITAL_NAME_AR } from '../config/branding';

/* The hospital's display name has two layers:
     - the .env defaults in config/branding.ts (what a fresh install starts with)
     - the HospitalSettings singleton, which the hospital admin edits in
       /admin/settings (name / nameEn)

   Everything the user reads should follow the edited value, so the places that
   print a hospital name (receipts, appointment messages) ask here instead of
   reading the constant directly. Short cache: a rename shows up within a minute
   even in another process, and the settings save invalidates it immediately. */

const TTL_MS = 60 * 1000;

let cache: { ar: string; en: string; at: number } | null = null;

export function invalidateHospitalBranding(): void {
  cache = null;
}

export async function getHospitalNames(): Promise<{ ar: string; en: string }> {
  if (cache && Date.now() - cache.at < TTL_MS) return { ar: cache.ar, en: cache.en };
  try {
    const settings = await HospitalSettings.getSingleton();
    const ar = String(settings.name || '').trim() || HOSPITAL_NAME_AR;
    const en = String(settings.nameEn || '').trim() || HOSPITAL_NAME;
    cache = { ar, en, at: Date.now() };
    return { ar, en };
  } catch {
    /* Never let a branding read break a receipt or a reminder */
    return { ar: HOSPITAL_NAME_AR, en: HOSPITAL_NAME };
  }
}
