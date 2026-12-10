#!/usr/bin/env node
/* Generates frontend/src/lib/permissions.generated.ts from the backend
   permission catalogue, so the frontend can never drift from it.

   Usage:
     node scripts/sync-permissions.mjs          # write the file
     node scripts/sync-permissions.mjs --check  # fail if the file is stale

   The backend stays the security boundary; this only keeps the UI honest.
*/
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const sourcePath = join(repoRoot, 'backend', 'src', 'constants', 'permissions.ts');
const targetPath = join(here, '..', 'src', 'lib', 'permissions.generated.ts');

const source = readFileSync(sourcePath, 'utf8');

const start = source.indexOf('export const PERMISSIONS = {');
if (start === -1) {
  console.error('Could not find `export const PERMISSIONS = {` in ' + sourcePath);
  process.exit(1);
}
const end = source.indexOf('\n};', start);
if (end === -1) {
  console.error('Could not find the end of the PERMISSIONS object in ' + sourcePath);
  process.exit(1);
}
const body = source.slice(start, end);

const entries = [];
const seen = new Set();
for (const rawLine of body.split('\n')) {
  const match = rawLine.match(/^\s{2}([A-Z][A-Z0-9_]*):\s*'([^']+)',\s*$/);
  if (!match) continue;
  const [, key, value] = match;
  if (seen.has(key)) {
    console.error('Duplicate permission key in backend catalogue: ' + key);
    process.exit(1);
  }
  seen.add(key);
  entries.push([key, value]);
}

if (entries.length < 200) {
  console.error(
    'Only parsed ' + entries.length + ' permissions from ' + sourcePath + ' - refusing to write a truncated catalogue.'
  );
  process.exit(1);
}

const lines = entries.map(([key, value]) => '  ' + key + ": '" + value + "',");

const generated = `/* AUTO-GENERATED - do not edit.
   Source: backend/src/constants/permissions.ts
   Regenerate with \`npm run permissions:sync\` (runs before build and dev). */

export const PERMISSIONS = {
${lines.join('\n')}
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: Permission[] = Object.values(PERMISSIONS);
`;

const check = process.argv.includes('--check');
const current = existsSync(targetPath) ? readFileSync(targetPath, 'utf8') : null;

if (check) {
  if (current === generated) {
    console.log('permissions:check OK - ' + entries.length + ' permissions match the backend catalogue.');
    process.exit(0);
  }
  const currentKeys = new Set(
    (current || '').split('\n').map((l) => (l.match(/^ {2}([A-Z][A-Z0-9_]*):/) || [])[1]).filter(Boolean)
  );
  const missing = entries.map(([k]) => k).filter((k) => !currentKeys.has(k));
  const extra = [...currentKeys].filter((k) => !seen.has(k));
  console.error('permissions:check FAILED - src/lib/permissions.generated.ts is stale.');
  if (missing.length) console.error('  missing in frontend: ' + missing.join(', '));
  if (extra.length) console.error('  no longer in backend: ' + extra.join(', '));
  if (!missing.length && !extra.length) console.error('  same keys, different values or formatting.');
  console.error('  Run `npm run permissions:sync` and commit the result.');
  process.exit(1);
}

writeFileSync(targetPath, generated, 'utf8');
console.log('permissions:sync wrote ' + entries.length + ' permissions to src/lib/permissions.generated.ts');
