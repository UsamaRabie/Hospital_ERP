/* Password policy — applied at every place a password is chosen (register,
   reset, change). It is deliberately NOT a Mongoose validator: the seeded demo
   accounts keep working, while every password a real user sets has to pass. */

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

/* Short list of the passwords that show up first in every credential-stuffing
   list. Cheap to check, catches the "123456" case that used to be accepted. */
const COMMON_PASSWORDS = new Set([
  '123456', '1234567', '12345678', '123456789', '1234567890', '12345678910',
  'password', 'password1', 'password123', 'passw0rd', 'qwerty', 'qwerty123',
  '111111', '000000', '123123', 'abc123', 'admin', 'admin123', 'administrator',
  'iloveyou', 'welcome', 'welcome1', 'letmein', 'monkey', 'dragon', 'sunshine',
  'football', 'baseball', 'master', 'shadow', 'superman', 'trustno1',
  'hospital', 'hospital123', 'doctor123', 'patient123', 'changeme',
]);

/** Returns an Arabic error message, or null when the password is acceptable. */
export function passwordPolicyError(password: unknown): string | null {
  if (typeof password !== 'string' || password.length === 0) {
    return 'كلمة المرور مطلوبة';
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `كلمة المرور يجب أن تكون ${MIN_PASSWORD_LENGTH} أحرف على الأقل`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return 'كلمة المرور طويلة جداً';
  }
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    return 'كلمة المرور شائعة جداً — اختر كلمة أصعب';
  }
  if (!/[A-Za-z\u0600-\u06FF]/.test(password) || !/[0-9]/.test(password)) {
    return 'كلمة المرور يجب أن تحتوي على حرف ورقم على الأقل';
  }
  return null;
}
