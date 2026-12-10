/* Single source for the hospital's display name.
   The real name has not been decided, so this is the agreed placeholder. Change
   it here or override HOSPITAL_NAME / HOSPITAL_NAME_AR in .env — nothing else
   in the backend hardcodes a hospital name. */

export const HOSPITAL_NAME = process.env.HOSPITAL_NAME || 'Nile Specialized Hospital';
export const HOSPITAL_NAME_AR = process.env.HOSPITAL_NAME_AR || 'مستشفى النيل التخصصي';
