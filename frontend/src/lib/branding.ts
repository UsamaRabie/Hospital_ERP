/* Single source for the hospital's display name in the UI.
   The real name has not been decided yet, so it comes from the environment and
   falls back to a neutral placeholder instead of the retired booking brand. */
export const HOSPITAL_NAME = process.env.NEXT_PUBLIC_HOSPITAL_NAME || 'نظام إدارة المستشفى';
