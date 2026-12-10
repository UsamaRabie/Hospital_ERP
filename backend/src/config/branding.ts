/* Single source for the hospital's display name.
   The real hospital name has not been decided yet, so it comes from the
   environment and falls back to a neutral placeholder instead of the retired
   booking product's brand. Set HOSPITAL_NAME / HOSPITAL_NAME_AR in .env. */

export const HOSPITAL_NAME = process.env.HOSPITAL_NAME || 'Hospital ERP';
export const HOSPITAL_NAME_AR = process.env.HOSPITAL_NAME_AR || 'المستشفى';
