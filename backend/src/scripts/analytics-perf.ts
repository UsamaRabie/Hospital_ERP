/**
 * PERFORMANCE PROOF — Analytics endpoints (Phase 13)
 * ====================================================
 * Benchmarks all major analytics endpoints with cold and warm requests.
 * Records avg, min, max, p95 for each and prints a formatted results table.
 *
 *  1.  Executive dashboard
 *  2.  Financial dashboard
 *  3.  Clinical dashboard
 *  4.  Insurance dashboard
 *  5.  Treasury dashboard
 *  6.  Doctor performance
 *  7.  Branch performance
 *  8.  Revenue trend
 *  9.  Patient trend
 * 10.  Appointment trend
 *
 * Prereqs: server on :5000, local Mongo on :27017/doctors-zone
 * Run:  npx ts-node --transpile-only src/scripts/analytics-perf.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import User from '../models/User';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5000';
const MONGO_URI = process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = `ANALYTICS-PERF-${Date.now()}`;
const ITERATIONS = 5;

let token = '';
let pass = 0;
let fail = 0;

function check(label: string, cond: boolean, detail?: string) {
  if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`); }
}

function pad(s: string, w: number): string {
  return s.length >= w ? s : s + ' '.repeat(w - s.length);
}

interface BenchResult {
  label: string;
  avg: number;
  min: number;
  max: number;
  p95: number;
}

async function bench(name: string, fn: () => Promise<Response>, iterations = ITERATIONS): Promise<BenchResult> {
  const times: number[] = [];

  /* cold request */
  const coldStart = Date.now();
  await fn();
  times.push(Date.now() - coldStart);

  /* warm requests */
  for (let i = 0; i < iterations; i++) {
    const start = Date.now();
    await fn();
    times.push(Date.now() - start);
  }

  times.sort((a, b) => a - b);
  const avg = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
  const min = times[0];
  const max = times[times.length - 1];
  const p95Idx = Math.min(times.length - 1, Math.floor(times.length * 0.95));
  const p95 = times[p95Idx];

  return { label: name, avg, min, max, p95 };
}

function fmtMs(ms: number): string {
  return `${ms}ms`;
}

function printResults(results: BenchResult[]) {
  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log('  ANALYTICS PERFORMANCE RESULTS');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`  ${pad('Endpoint', 28)} ${pad('Avg', 8)} ${pad('Min', 8)} ${pad('Max', 8)} ${pad('P95', 8)}`);
  console.log('  ' + '─'.repeat(60));
  for (const r of results) {
    console.log(`  ${pad(r.label, 28)} ${pad(fmtMs(r.avg), 8)} ${pad(fmtMs(r.min), 8)} ${pad(fmtMs(r.max), 8)} ${pad(fmtMs(r.p95), 8)}`);
  }
  console.log('═══════════════════════════════════════════════════════════════');
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;

  console.log('\n════════════════════════════════════════');
  console.log('  ANALYTICS PERFORMANCE PROOF');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  const bcrypt = (await import('bcryptjs')).default;
  const hash = await bcrypt.hash('Perf@123456', 10);
  const perfUserId = new mongoose.Types.ObjectId();
  await db.collection('users').insertOne({
    _id: perfUserId, name: `${TAG} admin`, email: `${TAG.toLowerCase()}@test.local`,
    password: hash, role: 'hospital_admin', isVerified: true, isActive: true,
  });

  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${TAG.toLowerCase()}@test.local`, password: 'Perf@123456' }),
  });
  const loginData = await loginRes.json() as any;
  if (!loginData?.token) throw new Error(`login failed: ${JSON.stringify(loginData).slice(0, 120)}`);
  token = loginData.token;
  console.log('  logged in as admin\n');

  try {
    const authHeaders = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };

    const results: BenchResult[] = [];

    /* ════════════════════════════════════════════════════════════
       BENCHMARKS
       ════════════════════════════════════════════════════════════ */
    console.log('▶ BENCHMARKS\n');

    /* 1. Executive dashboard */
    console.log('>> 1) Executive dashboard');
    results.push(await bench('Executive dashboard', () =>
      fetch(`${BASE}/api/analytics/executive`, { headers: authHeaders })
    ));
    check('executive dashboard avg < 2000ms', results[results.length - 1].avg < 2000,
      `${results[results.length - 1].avg}ms`);

    /* 2. Financial dashboard */
    console.log('>> 2) Financial dashboard');
    results.push(await bench('Financial dashboard', () =>
      fetch(`${BASE}/api/analytics/financial`, { headers: authHeaders })
    ));
    check('financial dashboard avg < 2000ms', results[results.length - 1].avg < 2000,
      `${results[results.length - 1].avg}ms`);

    /* 3. Clinical dashboard */
    console.log('>> 3) Clinical dashboard');
    results.push(await bench('Clinical dashboard', () =>
      fetch(`${BASE}/api/analytics/clinical`, { headers: authHeaders })
    ));
    check('clinical dashboard avg < 2000ms', results[results.length - 1].avg < 2000,
      `${results[results.length - 1].avg}ms`);

    /* 4. Insurance dashboard */
    console.log('>> 4) Insurance dashboard');
    results.push(await bench('Insurance dashboard', () =>
      fetch(`${BASE}/api/analytics/insurance`, { headers: authHeaders })
    ));
    check('insurance dashboard avg < 2000ms', results[results.length - 1].avg < 2000,
      `${results[results.length - 1].avg}ms`);

    /* 5. Treasury dashboard */
    console.log('>> 5) Treasury dashboard');
    results.push(await bench('Treasury dashboard', () =>
      fetch(`${BASE}/api/analytics/treasury`, { headers: authHeaders })
    ));
    check('treasury dashboard avg < 2000ms', results[results.length - 1].avg < 2000,
      `${results[results.length - 1].avg}ms`);

    /* 6. Doctor performance */
    console.log('>> 6) Doctor performance');
    results.push(await bench('Doctor performance', () =>
      fetch(`${BASE}/api/analytics/doctors`, { headers: authHeaders })
    ));
    check('doctor performance avg < 2000ms', results[results.length - 1].avg < 2000,
      `${results[results.length - 1].avg}ms`);

    /* 7. Branch performance */
    console.log('>> 7) Branch performance');
    results.push(await bench('Branch performance', () =>
      fetch(`${BASE}/api/analytics/branches`, { headers: authHeaders })
    ));
    check('branch performance avg < 2000ms', results[results.length - 1].avg < 2000,
      `${results[results.length - 1].avg}ms`);

    /* 8. Revenue trend */
    console.log('>> 8) Revenue trend');
    results.push(await bench('Revenue trend', () =>
      fetch(`${BASE}/api/analytics/revenue`, { headers: authHeaders })
    ));
    check('revenue trend avg < 2000ms', results[results.length - 1].avg < 2000,
      `${results[results.length - 1].avg}ms`);

    /* 9. Patient trend */
    console.log('>> 9) Patient trend');
    results.push(await bench('Patient trend', () =>
      fetch(`${BASE}/api/analytics/patients`, { headers: authHeaders })
    ));
    check('patient trend avg < 2000ms', results[results.length - 1].avg < 2000,
      `${results[results.length - 1].avg}ms`);

    /* 10. Appointment trend */
    console.log('>> 10) Appointment trend');
    results.push(await bench('Appointment trend', () =>
      fetch(`${BASE}/api/analytics/appointments`, { headers: authHeaders })
    ));
    check('appointment trend avg < 2000ms', results[results.length - 1].avg < 2000,
      `${results[results.length - 1].avg}ms`);

    /* ── Print formatted results table ── */
    printResults(results);

  } finally {
    console.log('\n▶ CLEANUP');
    await db.collection('users').deleteMany({ email: `${TAG.toLowerCase()}@test.local` });
    console.log('  done');
  }

  console.log('\n════════════════════════════════════════');
  console.log(`  RESULTS: ${pass} passed, ${fail} failed (${pass + fail} total)`);
  console.log('════════════════════════════════════════\n');
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
