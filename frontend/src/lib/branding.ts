/* Single source for the hospital's display name in the UI.

   Two layers, in order:
     1. HospitalSettings.name / nameEn — what the hospital admin edits in
        /admin/settings (and on /admin/users). This is what the app shows; see
        lib/useHospitalName.ts.
     2. These constants — the build-time fallback used before that request
        resolves, and by the server-rendered page metadata.

   The real name has not been decided yet, so the placeholder stays until the
   admin sets it. */
export const HOSPITAL_NAME_AR =
  process.env.NEXT_PUBLIC_HOSPITAL_NAME_AR || 'مستشفى النيل التخصصي';
export const HOSPITAL_NAME =
  process.env.NEXT_PUBLIC_HOSPITAL_NAME || 'Nile Specialized Hospital';
