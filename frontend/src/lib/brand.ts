/* Single source for the hospital's display name in the UI.
   Override with NEXT_PUBLIC_HOSPITAL_NAME / NEXT_PUBLIC_HOSPITAL_NAME_AR. */
export const HOSPITAL_NAME_AR =
  process.env.NEXT_PUBLIC_HOSPITAL_NAME_AR || 'مستشفى النيل التخصصي';
export const HOSPITAL_NAME =
  process.env.NEXT_PUBLIC_HOSPITAL_NAME || 'Nile Specialized Hospital';
