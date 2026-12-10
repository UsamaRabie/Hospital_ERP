#!/usr/bin/env node
/* Per-role API matrix.
 *
 * Mounts every backend router the way src/server.ts does, tags the auth guards
 * as Express builds its stack, creates one user per role, and calls every route
 * once per role with a real JWT. Each call is compared against the guard that is
 * actually attached to the route (read from Express's own stack, not from
 * source text), so the result does not depend on parsing the route files.
 *
 * Outcomes:
 *   deny/pass   the role should be refused but the API did not answer 401/403.
 *               A guard that does not bite.
 *   allow/fail  the role holds the required permission but got 403. A screen
 *               for that role cannot work.
 *   allow/5xx   the handler was reached and crashed. A real handler bug.
 *
 * Usage:
 *   cd backend && npx tsc              # the matrix runs the compiled dist/
 *   npm i -D mongodb-memory-server     # or export MONGODB_URI and skip this
 *   node tests/role-matrix.js
 *
 * Env:
 *   MONGODB_URI   use this database instead of an in-memory one
 *   MATRIX_OUT    write every row to this file as JSON
 *   ONLY_ROLE     run a single role
 */
'use strict';

const fs = require('fs');
const path = require('path');

const BACKEND = path.resolve(__dirname, '..');
const DIST = process.env.HARNESS_DIST || path.join(BACKEND, 'dist');
const SRC = path.join(BACKEND, 'src');

function norm(p) {
  p = p.replace(/\$\{[^}]*\}/g, ':p');
  p = p.replace(/:[A-Za-z_][A-Za-z0-9_]*/g, ':p');
  p = p.replace(/\([^)]*\)/g, '');
  p = p.replace(/\/+/g, '/');
  return p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p;
}

/* server.ts mount list: [prefix, route module name] */
function mounts() {
  const server = fs.readFileSync(path.join(SRC, 'server.ts'), 'utf8');
  const imports = {};
  for (const m of server.matchAll(/import\s+(\w+)\s+from\s+'\.\/routes\/([^']+)'/g)) imports[m[1]] = m[2];
  const out = [];
  for (const m of server.matchAll(/app\.use\(\s*'([^']+)'\s*,\s*(\w+)\s*\)/g)) {
    if (imports[m[2]]) out.push([m[1], imports[m[2]]]);
  }
  return out;
}

/* Walk a mounted router's own stack: exact paths, methods and guard tags. */
function routesOf(router, prefix) {
  const out = [];
  const stack = router.stack || [];
  for (const layer of stack) {
    if (!layer.route) continue;
    const guards = [];
    for (const h of layer.route.stack) if (h.handle && h.handle.__guard) guards.push(h.handle.__guard);
    const perms = guards.filter((g) => g.kind === 'requirePermission').flatMap((g) => g.args);
    const anyPerms = guards.filter((g) => g.kind === 'requireAnyPermission').flatMap((g) => g.args);
    const roles = guards.filter((g) => g.kind === 'authorize').flatMap((g) => g.args);
    for (const method of Object.keys(layer.route.methods)) {
      out.push({
        method: method.toUpperCase(),
        path: norm(prefix + '/' + String(layer.route.path).replace(/^\//, '')),
        perm: perms,
        anyPerm: anyPerms,
        auth: roles,
      });
    }
  }
  return out;
}

(async () => {
  const mongod = await (async () => {
    if (process.env.MONGODB_URI) return null;
    let MongoMemoryServer;
    try {
      ({ MongoMemoryServer } = require('mongodb-memory-server'));
    } catch {
      console.error('mongodb-memory-server is not installed. Run: npm i -D mongodb-memory-server');
      console.error('or set MONGODB_URI to a disposable database.');
      process.exit(2);
    }
    return MongoMemoryServer.create();
  })();

  process.env.MONGODB_URI = process.env.MONGODB_URI || (await mongod).getUri('role_matrix');
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'role-matrix-harness-secret-0123456789';
  process.env.NODE_ENV = 'test';

  require('express-async-errors'); // same patch server.ts relies on
  const mongoose = require('mongoose');
  const express = require('express');
  const jwt = require('jsonwebtoken');

  await mongoose.connect(process.env.MONGODB_URI);

  /* Tag the guards before any route module loads, so every attached guard
     carries the permission values it was actually called with. */
  const auth = require(path.join(DIST, 'middleware/auth'));
  let lastBlock = null; // requests run one at a time, so a single slot is enough
  for (const kind of ['requirePermission', 'requireAnyPermission', 'authorize']) {
    const original = auth[kind];
    auth[kind] = (...args) => {
      const mw = original(...args);
      const tagged = (req, res, next) => {
        let passed = false;
        mw(req, res, (err) => { passed = true; next(err); });
        /* a guard that answered instead of calling next() is the one that blocked */
        if (!passed) lastBlock = { kind, args };
      };
      tagged.__guard = { kind, args };
      return tagged;
    };
  }

  const { ROLE_PERMISSIONS, getPermissionsForRole } = require(path.join(DIST, 'constants/permissions'));
  const User = require(path.join(DIST, 'models/User')).default;

  const oid = () => new mongoose.Types.ObjectId();
  const users = {};
  let seq = 1;
  for (const role of Object.keys(ROLE_PERMISSIONS)) {
    if (process.env.ONLY_ROLE && process.env.ONLY_ROLE !== role) continue;
    const _id = oid();
    await User.collection.insertOne({
      _id, name: `Harness ${role}`, email: `${role}@matrix.test`, role,
      isActive: true, isVerified: true, createdAt: new Date(), updatedAt: new Date(),
    });
    users[role] = {
      token: jwt.sign({ id: String(_id), role }, process.env.JWT_SECRET),
      perms: new Set(getPermissionsForRole(role)),
      ip: `10.9.${Math.floor(seq / 250)}.${(seq++ % 250) + 1}`,
    };
  }

  const app = express();
  app.set('trust proxy', 1); // one hop, so each role's X-Forwarded-For is its own rate-limit bucket
  app.use(express.json({ limit: '1mb' }));

  const routes = [];
  for (const [prefix, modName] of mounts()) {
    const mod = require(path.join(DIST, 'routes', modName));
    const router = mod.default || mod;
    app.use(prefix, router);
    routes.push(...routesOf(router, prefix));
  }
  app.use((_req, res) => res.status(404).json({ message: 'no such route' }));
  app.use((err, _req, res, _next) => res.status(err.statusCode || err.status || 500).json({ message: String(err.message || err) }));

  process.on('unhandledRejection', () => {}); // one bad route must not end the run
  const listener = app.listen(0);
  const port = listener.address().port;

  const counts = { calls: 0, 'allow/ok': 0, 'deny/ok': 0, 'deny/pass': 0, 'allow/fail': 0, 'allow/5xx': 0, 'denied-in-handler': 0, 'allow/unavailable': 0, 'rate-limited': 0 };
  const rows = [];

  for (const r of routes) {
    for (const [role, u] of Object.entries(users)) {
      const denyByRole = r.auth.length > 0 && !r.auth.includes(role);
      const missing = r.perm.filter((p) => !u.perms.has(p));
      const denyByAny = r.anyPerm.length > 0 && !r.anyPerm.some((p) => u.perms.has(p));
      const guarded = r.perm.length > 0 || r.anyPerm.length > 0 || r.auth.length > 0;
      const expectedDeny = denyByRole || missing.length > 0 || denyByAny;

      let status;
      lastBlock = null;
      try {
        const res = await fetch(`http://127.0.0.1:${port}${r.path.replace(/:p/g, String(oid()))}`, {
          method: r.method,
          headers: { Authorization: `Bearer ${u.token}`, 'Content-Type': 'application/json', 'X-Forwarded-For': u.ip },
          body: ['POST', 'PUT', 'PATCH'].includes(r.method) ? '{}' : undefined,
        });
        status = res.status;
      } catch (e) {
        status = `ERR ${e.message}`;
      }

      counts.calls += 1;
      let verdict;
      if (status === 429) verdict = 'rate-limited';
      else if (expectedDeny) verdict = status === 401 || status === 403 ? 'deny/ok' : 'deny/pass';
      else if (status === 403) verdict = lastBlock ? 'allow/fail' : 'denied-in-handler';
      else if (status === 503) verdict = 'allow/unavailable'; // deliberate: dependency not configured
      else if (typeof status === 'number' && status >= 500) verdict = 'allow/5xx';
      else verdict = 'allow/ok';
      counts[verdict] += 1;
      rows.push({ role, method: r.method, path: r.path, status, expectedDeny, blockedBy: lastBlock, guard: { perm: r.perm, anyPerm: r.anyPerm, auth: r.auth }, verdict });
    }
  }

  listener.close();

  const pick = (v) => rows.filter((x) => x.verdict === v);
  const denyPass = pick('deny/pass');
  const allowFail = pick('allow/fail');
  const fivexx = pick('allow/5xx');

  console.log(`\nroutes: ${routes.length}   roles: ${Object.keys(users).length}   calls: ${counts.calls}`);
  console.log(`allow/ok ${counts['allow/ok']}   deny/ok ${counts['deny/ok']}   deny/pass ${counts['deny/pass']}   allow/fail ${counts['allow/fail']}   allow/5xx ${counts['allow/5xx']}   denied-in-handler ${counts['denied-in-handler']}   allow/unavailable ${counts['allow/unavailable']}   rate-limited ${counts['rate-limited']}`);

  console.log(`\n=== deny/pass: should be refused, was not (${denyPass.length}) ===`);
  for (const x of denyPass) console.log(`  ${x.role.padEnd(22)} ${x.method.padEnd(6)} ${x.path.padEnd(48)} ${String(x.status).padEnd(4)} needs ${x.guard.perm.join(',') || x.guard.auth.join(',')}`);

  console.log(`\n=== allow/fail: holds the permission, guard refused it (${allowFail.length}) ===`);
  for (const x of allowFail) console.log(`  ${x.role.padEnd(22)} ${x.method.padEnd(6)} ${x.path.padEnd(48)} ${String(x.status).padEnd(4)} needs ${x.guard.perm.join(',') || x.guard.auth.join(',')}`);

  console.log(`\n=== allow/5xx: handler reached and crashed (${fivexx.length}) ===`);
  for (const x of fivexx) console.log(`  ${x.role.padEnd(22)} ${x.method.padEnd(6)} ${x.path.padEnd(48)} ${x.status}`);

  if (process.env.MATRIX_OUT) {
    fs.writeFileSync(process.env.MATRIX_OUT, JSON.stringify({ counts, routes: routes.length, rows }, null, 1));
    console.log(`\nfull matrix: ${process.env.MATRIX_OUT}`);
  }

  await mongoose.disconnect();
  if (mongod) await mongod.stop();
  process.exit(0);
})().catch((e) => {
  console.error('MATRIX ERROR', e);
  process.exit(1);
});
