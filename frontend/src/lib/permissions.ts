/* Frontend mirror of backend/src/constants/permissions.ts.
   The backend remains the security boundary; these helpers only drive UI.

   PERMISSIONS is generated from the backend catalogue by
   `npm run permissions:sync` (it also runs before build and dev), so a
   permission added on the backend is usable here without a second edit.
   Never edit src/lib/permissions.generated.ts by hand. */

import type { Permission } from './permissions.generated';

export { PERMISSIONS, ALL_PERMISSIONS } from './permissions.generated';
export type { Permission } from './permissions.generated';

export function normalizeRole(role?: string): string {
  return role || '';
}

export function hasPermission(userPermissions: string[] | undefined, permission: Permission): boolean {
  if (!userPermissions) return false;
  return userPermissions.includes(permission);
}

export function hasAnyPermission(userPermissions: string[] | undefined, permissions: Permission[]): boolean {
  if (!userPermissions) return false;
  return permissions.some((p) => userPermissions.includes(p));
}
