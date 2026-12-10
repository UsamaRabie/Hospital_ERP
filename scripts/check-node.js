#!/usr/bin/env node
/* Fails with a readable message instead of a cryptic stack trace when the
   installed Node is older than the frontend needs. Runs on Windows, macOS and
   Linux because it is plain Node with no shell syntax. */
const REQUIRED = [20, 9, 0];

const current = process.versions.node.split('.').map(Number);
const isOlder =
  current[0] < REQUIRED[0] ||
  (current[0] === REQUIRED[0] && current[1] < REQUIRED[1]) ||
  (current[0] === REQUIRED[0] && current[1] === REQUIRED[1] && current[2] < REQUIRED[2]);

if (isOlder) {
  const want = REQUIRED.join('.');
  console.error('');
  console.error('  ✖ إصدار Node.js قديم / Node.js version too old');
  console.error(`    المطلوب: ${want} أو أحدث (يُفضّل 22 LTS) / required: ${want} or newer (22 LTS recommended)`);
  console.error(`    الموجود: ${process.versions.node} / installed: ${process.versions.node}`);
  console.error('');
  console.error('    نزّل الإصدار الجديد من / install it from: https://nodejs.org/en/download');
  console.error('    على ويندوز: شغّل المثبّت ثم افتح نافذة أوامر جديدة.');
  console.error('    Windows: run the installer, then open a new terminal so PATH refreshes.');
  console.error('');
  process.exit(1);
}

if (process.argv.includes('--quiet')) process.exit(0);
console.log(`Node.js ${process.versions.node} ✔ (minimum ${REQUIRED.join('.')})`);
