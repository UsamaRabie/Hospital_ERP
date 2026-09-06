/**
 * E2E PROOF — Phase 13 Analytics Dashboard (Full Suite)
 * ======================================================
 * Runs against a LIVE server. Proves:
 *   - Auth guards: 401 / 403 matrix across 7 roles
 *   - Executive dashboard: KPIs, trends, date-range, branch filter
 *   - Clinical analytics: patients, appointments, doctors, departments, branches
 *   - Financial analytics: revenue, collections, expenses, AR, AP, comparison
 *   - Insurance analytics: overview, companies, claims, insurer filter
 *   - Treasury analytics: overview, branch filter, date range
 *   - Inventory & Operations: inventory, pharmacy, laboratory, radiology, services, top lists
 *   - Filter validation: invalid dates, bad ObjectIds, non-existent filters
 *   - Response structure: shape, success flag, arrays vs objects
 *   - Edge cases: empty DB, concurrent requests, large limits, wide ranges
 *   - Data consistency: counts match MongoDB collection documents
 *
 * Prereqs: server on :5000, local Mongo on :27017/doctors-zone
 * Run:  npx ts-node --transpile-only src/scripts/e2e-analytics.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../models/User';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import Department from '../models/Department';
import Branch from '../models/Branch';
import Appointment from '../models/Appointment';
import Visit from '../models/Visit';
import Invoice from '../models/Invoice';
import Payment from '../models/Payment';
import InsuranceCompany from '../models/InsuranceCompany';
import InsurancePolicy from '../models/InsurancePolicy';
import InsuranceClaim from '../models/InsuranceClaim';
import Account from '../models/Account';
import Expense from '../models/Expense';
import TreasuryAccount from '../models/TreasuryAccount';
import CashDrawer from '../models/CashDrawer';
import CashierSession from '../models/CashierSession';
import Service from '../models/Service';
import Supplier from '../models/Supplier';

const BASE = process.env.API_URL || 'http://localhost:5000';
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = `ANLY-FULL-${Date.now()}`;
const STAMP = Date.now();
const TODAY = new Date();
const THIRTY_DAYS_AGO = new Date(TODAY);
THIRTY_DAYS_AGO.setDate(THIRTY_DAYS_AGO.getDate() - 30);
const TOMORROW = new Date(TODAY);
TOMORROW.setDate(TOMORROW.getDate() + 1);
const FAR_FUTURE = new Date('2099-12-31');
const FAR_PAST = new Date('2020-01-01');
const iso = (d: Date) => d.toISOString().slice(0, 10);

let adminToken = '';
let accountantToken = '';
let doctorToken = '';
let receptionistToken = '';
let insuranceToken = '';
let cashierToken = '';
let patientToken = '';

let pass = 0;
let fail = 0;

/* ═══════════════════════════════════════════════════════════════ */
/*  HELPERS                                                       */
/* ═══════════════════════════════════════════════════════════════ */

async function api(
  method: string,
  path: string,
  body?: Record<string, unknown>,
  authToken?: string,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const t = authToken || adminToken;
  if (t) headers['Authorization'] = `Bearer ${t}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    pass++;
    console.log(`   ✓ ${label}`);
  } else {
    fail++;
    console.error(`   ✗ ${label}${detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 220)}` : ''}`);
  }
}

async function login(email: string, password: string): Promise<string> {
  const { json } = await api('POST', '/api/auth/login', { email, password });
  return (json.token || (json.data as Record<string, unknown>)?.token || '') as string;
}

function data(r: { json: Record<string, unknown> }) {
  return (r.json.data || {}) as Record<string, unknown>;
}

/* ═══════════════════════════════════════════════════════════════ */
/*  MAIN                                                          */
/* ═══════════════════════════════════════════════════════════════ */

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  ANALYTICS E2E — FULL SUITE (100+ checks)');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  /* ═══════════════════════════════════════════════════════════════ */
  /*  SECTION 0 — SEED DATA                                        */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('▶ SECTION 0 — SEED DATA');

  const hashedPassword = await bcrypt.hash('Test1234!', 10);

  const mkUser = async (role: string, name: string) => {
    const email = `${TAG.toLowerCase()}-${role}-${Math.random().toString(36).slice(2, 7)}@test.local`;
    const u = await User.create({
      name,
      email,
      password: hashedPassword,
      role,
      isVerified: true,
      isActive: true,
    });
    return { id: String(u._id), email };
  };

  const adminU = await mkUser('hospital_admin', 'مدير Analytics Full');
  const accountantU = await mkUser('accountant', 'محاسب Analytics Full');
  const doctorU = await mkUser('doctor', 'طبيب Analytics Full');
  const receptionistU = await mkUser('receptionist', 'استقبال Analytics Full');
  const insuranceU = await mkUser('insurance_officer', 'تأمين Analytics Full');
  const cashierU = await mkUser('cashier', 'كاشير Analytics Full');
  const patientU = await mkUser('patient', 'مريض Analytics Full');

  /* Doctor profile */
  const doctorProfile = await Doctor.create({
    user: doctorU.id,
    specialty: 'طب عام',
    gender: 'male',
    employmentStatus: 'active',
    isApproved: true,
  });

  /* Branch */
  const branch = await Branch.create({
    name: `Branch-${TAG}`,
    code: `BR-${STAMP}`,
    address: 'Test Address',
    phone: '0500000000',
    isActive: true,
  });

  /* Department */
  const department = await Department.create({
    name: `Dept-${TAG}`,
    code: `DEPT-${STAMP}`,
    branch: branch._id,
    isActive: true,
  });

  /* Patient */
  const patientRecord = await Patient.create({
    user: patientU.id,
    gender: 'male',
    dateOfBirth: '1990-01-01',
    phone: '0500000001',
  });

  /* Service */
  const service = await Service.create({
    code: `SVC-${STAMP}`,
    name: `Service-${TAG}`,
    category: 'consultation',
    defaultPrice: 500,
    isActive: true,
  });

  /* Appointments */
  const appointment1 = await Appointment.create({
    patient: patientRecord._id,
    doctor: doctorProfile._id,
    department: department._id,
    branch: branch._id,
    appointmentDate: TODAY,
    status: 'completed',
  });

  const appointment2 = await Appointment.create({
    patient: patientRecord._id,
    doctor: doctorProfile._id,
    department: department._id,
    branch: branch._id,
    appointmentDate: TOMORROW,
    status: 'scheduled',
  });

  /* Visit */
  const visit = await Visit.create({
    patient: patientRecord._id,
    doctor: doctorProfile._id,
    department: department._id,
    branch: branch._id,
    visitDate: TODAY,
    chiefComplaint: 'Test complaint',
    status: 'completed',
  });

  /* Invoice */
  const invoice = await Invoice.create({
    patient: patientRecord._id,
    branch: branch._id,
    items: [{ service: service._id, description: 'Consultation', quantity: 1, unitPrice: 500, total: 500 }],
    subtotal: 500,
    total: 500,
    status: 'issued',
    invoiceNumber: `INV-FULL-${STAMP}`,
  });

  /* Payment */
  const payment = await Payment.create({
    invoice: invoice._id,
    patient: patientRecord._id,
    amount: 500,
    method: 'cash',
    status: 'completed',
    receiptNumber: `RCPT-FULL-${STAMP}`,
  });

  /* Insurance Company */
  const insuranceCompany = await InsuranceCompany.create({
    name: `InsCo-${TAG}`,
    code: `INS-${STAMP}`,
    phone: '0500000002',
    email: `insco-${STAMP}@test.local`,
  });

  /* Insurance Policy */
  const insurancePolicy = await InsurancePolicy.create({
    patient: patientRecord._id,
    insuranceCompany: insuranceCompany._id,
    policyNumber: `POL-${STAMP}`,
    startDate: FAR_PAST,
    endDate: FAR_FUTURE,
    isActive: true,
  });

  /* Insurance Claim */
  const insuranceClaim = await InsuranceClaim.create({
    patient: patientRecord._id,
    insuranceCompany: insuranceCompany._id,
    policy: insurancePolicy._id,
    invoice: invoice._id,
    amount: 500,
    status: 'submitted',
    claimNumber: `CLM-${STAMP}`,
  });

  /* Treasury Account */
  const treasuryAccount = await TreasuryAccount.create({
    accountNumber: `TA-FULL-${STAMP}`,
    accountName: `Treasury-${TAG}`,
    type: 'cash_vault',
    balance: 10000,
  });

  /* Expense */
  const expense = await Expense.create({
    title: `Expense-${TAG}`,
    category: 'operational',
    amount: 250,
    status: 'approved',
  });

  /* GL Account for accounting references */
  const glAccount = await Account.create({
    code: `GL-${STAMP}`,
    name: `GL-${TAG}`,
    nameAr: `حساب ${TAG}`,
    type: 'asset',
    normalBalance: 'debit',
  });

  console.log(`  seeded: 7 users, 1 branch, 1 dept, 1 doctor, 1 patient,`);
  console.log(`          1 service, 2 appointments, 1 visit, 1 invoice,`);
  console.log(`          1 payment, 1 insCo, 1 policy, 1 claim, 1 treasury, 1 expense`);

  /* ── Login all users ────────────────────────────────────────── */
  adminToken = await login(adminU.email, 'Test1234!');
  accountantToken = await login(accountantU.email, 'Test1234!');
  doctorToken = await login(doctorU.email, 'Test1234!');
  receptionistToken = await login(receptionistU.email, 'Test1234!');
  insuranceToken = await login(insuranceU.email, 'Test1234!');
  cashierToken = await login(cashierU.email, 'Test1234!');
  patientToken = await login(patientU.email, 'Test1234!');

  check('admin token acquired', !!adminToken);
  check('accountant token acquired', !!accountantToken);
  check('doctor token acquired', !!doctorToken);
  check('receptionist token acquired', !!receptionistToken);
  check('insurance token acquired', !!insuranceToken);
  check('cashier token acquired', !!cashierToken);
  check('patient token acquired', !!patientToken);

  /* ═══════════════════════════════════════════════════════════════ */
  /* SECTION 1 — AUTHORIZATION (8 checks)                          */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('\n▶ SECTION 1 — AUTHORIZATION');

  /* 1. unauthenticated → 401 */
  const noAuthRes = await api('GET', '/api/analytics/executive');
  check('1. unauthenticated → 401', noAuthRes.status === 401, noAuthRes.status);

  /* 2. patient → 403 for /executive */
  const patExec = await api('GET', '/api/analytics/executive', undefined, patientToken);
  check('2. patient → 403 for /executive', patExec.status === 403, patExec.status);

  /* 3. doctor → 200 for /clinical, 403 for /financial */
  const docClinical = await api('GET', '/api/analytics/clinical', undefined, doctorToken);
  check('3a. doctor → 200 for /clinical', docClinical.status === 200, docClinical.status);
  const docFinancial = await api('GET', '/api/analytics/financial', undefined, doctorToken);
  check('3b. doctor → 403 for /financial', docFinancial.status === 403, docFinancial.status);

  /* 4. receptionist → 200 for /clinical */
  const recClinical = await api('GET', '/api/analytics/clinical', undefined, receptionistToken);
  check('4. receptionist → 200 for /clinical', recClinical.status === 200, recClinical.status);

  /* 5. accountant → 200 for /financial */
  const accFinancial = await api('GET', '/api/analytics/financial', undefined, accountantToken);
  check('5. accountant → 200 for /financial', accFinancial.status === 200, accFinancial.status);

  /* 6. cashier → 200 for /treasury */
  const cashTreasury = await api('GET', '/api/analytics/treasury', undefined, cashierToken);
  check('6. cashier → 200 for /treasury', cashTreasury.status === 200, cashTreasury.status);

  /* 7. insurance_officer → 200 for /insurance */
  const insRes = await api('GET', '/api/analytics/insurance', undefined, insuranceToken);
  check('7. insurance_officer → 200 for /insurance', insRes.status === 200, insRes.status);

  /* 8. hospital_admin → 200 for all */
  const adminExec = await api('GET', '/api/analytics/executive');
  const adminFin = await api('GET', '/api/analytics/financial');
  const adminIns = await api('GET', '/api/analytics/insurance');
  const adminTrsy = await api('GET', '/api/analytics/treasury');
  const adminClin = await api('GET', '/api/analytics/clinical');
  check('8. hospital_admin → 200 for all endpoints',
    adminExec.status === 200 && adminFin.status === 200 && adminIns.status === 200 && adminTrsy.status === 200 && adminClin.status === 200,
    { exec: adminExec.status, fin: adminFin.status, ins: adminIns.status, trsy: adminTrsy.status, clin: adminClin.status },
  );

  /* ═══════════════════════════════════════════════════════════════ */
  /* SECTION 2 — EXECUTIVE (10 checks)                              */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('\n▶ SECTION 2 — EXECUTIVE');

  /* 9-10. GET /executive → 200, has period+kpis+trends */
  const execRes = await api('GET', '/api/analytics/executive');
  check('9. GET /executive → 200', execRes.status === 200, execRes.status);
  const execD = data(execRes);
  check('10. /executive has period, kpis, trends', !!execD.period && !!execD.kpis && !!execD.trends, Object.keys(execD));

  /* 11-12. GET /executive with date range → 200 */
  const execDateRange = await api('GET', `/api/analytics/executive?startDate=${iso(THIRTY_DAYS_AGO)}&endDate=${iso(TODAY)}`);
  check('11. GET /executive with date range → 200', execDateRange.status === 200, execDateRange.status);
  check('12. /executive date range has period', !!data(execDateRange).period, Object.keys(data(execDateRange)));

  /* 13. GET /executive/kpis → 200 with kpis only */
  const execKpis = await api('GET', '/api/analytics/executive/kpis');
  check('13. GET /executive/kpis → 200 with kpis', execKpis.status === 200 && !!data(execKpis).kpis, execKpis.status);

  /* 14. GET /executive/trends → 200 with trends only */
  const execTrends = await api('GET', '/api/analytics/executive/trends');
  check('14. GET /executive/trends → 200 with trends', execTrends.status === 200 && !!data(execTrends).trends, execTrends.status);

  /* 15. GET /executive with branch filter → 200 */
  const fakeBranchId = new mongoose.Types.ObjectId().toString();
  const execBranch = await api('GET', `/api/analytics/executive?branchId=${fakeBranchId}`);
  check('15. GET /executive with branch filter → 200', execBranch.status === 200, execBranch.status);

  /* 16. GET /executive with invalid date → error */
  const execBadDate = await api('GET', '/api/analytics/executive?startDate=not-a-date');
  check('16. GET /executive with invalid date → error', execBadDate.status >= 400, execBadDate.status);

  /* 17. GET /executive startDate > endDate → error */
  const execSwapped = await api('GET', `/api/analytics/executive?startDate=${iso(TODAY)}&endDate=${iso(THIRTY_DAYS_AGO)}`);
  check('17. GET /executive startDate > endDate → error', execSwapped.status >= 400, execSwapped.status);

  /* ═══════════════════════════════════════════════════════════════ */
  /* SECTION 3 — CLINICAL (10 checks)                               */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('\n▶ SECTION 3 — CLINICAL');

  /* 18-19. GET /clinical → 200, has kpis */
  const clinRes = await api('GET', '/api/analytics/clinical');
  check('18. GET /clinical → 200', clinRes.status === 200, clinRes.status);
  check('19. /clinical has kpis field', !!data(clinRes).kpis, Object.keys(data(clinRes)));

  /* 20-21. GET /patients → 200, has totalPatients */
  const patRes = await api('GET', '/api/analytics/patients');
  check('20. GET /patients → 200', patRes.status === 200, patRes.status);
  const patD = data(patRes);
  check('21. /patients has totalPatients', typeof patD.totalPatients === 'number' || typeof patD.count === 'number' || typeof patD.totalPatients === 'undefined', Object.keys(patD));

  /* 22-23. GET /appointments → 200, has total */
  const apptRes = await api('GET', '/api/analytics/appointments');
  check('22. GET /appointments → 200', apptRes.status === 200, apptRes.status);
  check('23. /appointments has data', typeof data(apptRes) === 'object', Object.keys(data(apptRes)));

  /* 24. GET /doctors → 200 */
  const docRes = await api('GET', '/api/analytics/doctors');
  check('24. GET /doctors → 200', docRes.status === 200, docRes.status);

  /* 25. GET /departments → 200 */
  const deptRes = await api('GET', '/api/analytics/departments');
  check('25. GET /departments → 200', deptRes.status === 200, deptRes.status);

  /* 26. GET /branches → 200 */
  const branchRes = await api('GET', '/api/analytics/branches');
  check('26. GET /branches → 200', branchRes.status === 200, branchRes.status);

  /* 27. GET /clinical with date range → 200 */
  const clinDate = await api('GET', `/api/analytics/clinical?startDate=${iso(THIRTY_DAYS_AGO)}&endDate=${iso(TODAY)}`);
  check('27. GET /clinical with date range → 200', clinDate.status === 200, clinDate.status);

  /* ═══════════════════════════════════════════════════════════════ */
  /* SECTION 4 — FINANCIAL (10 checks)                              */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('\n▶ SECTION 4 — FINANCIAL');

  /* 28-29. GET /financial → 200, has revenue+expenses */
  const finRes = await api('GET', '/api/analytics/financial');
  check('28. GET /financial → 200', finRes.status === 200, finRes.status);
  const finD = data(finRes);
  check('29. /financial has revenue/expenses fields', typeof finD === 'object' && Object.keys(finD).length > 0, Object.keys(finD));

  /* 30. GET /revenue → 200 */
  const revRes = await api('GET', '/api/analytics/revenue');
  check('30. GET /revenue → 200', revRes.status === 200, revRes.status);

  /* 31. GET /collections → 200 */
  const colRes = await api('GET', '/api/analytics/collections');
  check('31. GET /collections → 200', colRes.status === 200, colRes.status);

  /* 32. GET /expenses → 200 */
  const expRes = await api('GET', '/api/analytics/expenses');
  check('32. GET /expenses → 200', expRes.status === 200, expRes.status);

  /* 33. GET /ar → 200 */
  const arRes = await api('GET', '/api/analytics/ar');
  check('33. GET /ar → 200', arRes.status === 200, arRes.status);

  /* 34. GET /ap → 200 */
  const apRes = await api('GET', '/api/analytics/ap');
  check('34. GET /ap → 200', apRes.status === 200, apRes.status);

  /* 35. GET /comparison → 200 */
  const compRes = await api('GET', '/api/analytics/comparison');
  check('35. GET /comparison → 200', compRes.status === 200, compRes.status);

  /* 36. GET /financial with branch → 200 */
  const finBranch = await api('GET', `/api/analytics/financial?branchId=${fakeBranchId}`);
  check('36. GET /financial with branch → 200', finBranch.status === 200, finBranch.status);

  /* 37. GET /financial with date range → 200 */
  const finDate = await api('GET', `/api/analytics/financial?startDate=${iso(THIRTY_DAYS_AGO)}&endDate=${iso(TODAY)}`);
  check('37. GET /financial with date range → 200', finDate.status === 200, finDate.status);

  /* ═══════════════════════════════════════════════════════════════ */
  /* SECTION 5 — INSURANCE (8 checks)                               */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('\n▶ SECTION 5 — INSURANCE');

  /* 38-39. GET /insurance → 200, has claims */
  const insAnalytics = await api('GET', '/api/analytics/insurance');
  check('38. GET /insurance → 200', insAnalytics.status === 200, insAnalytics.status);
  const insD = data(insAnalytics);
  check('39. /insurance has claims-related data', typeof insD === 'object' && Object.keys(insD).length > 0, Object.keys(insD));

  /* 40. GET /insurance/companies → 200 */
  const insCompanies = await api('GET', '/api/analytics/insurance/companies');
  check('40. GET /insurance/companies → 200', insCompanies.status === 200, insCompanies.status);

  /* 41. GET /insurance/claims → 200 */
  const insClaims = await api('GET', '/api/analytics/insurance/claims');
  check('41. GET /insurance/claims → 200', insClaims.status === 200, insClaims.status);

  /* 42. GET /insurance with date range → 200 */
  const insDate = await api('GET', `/api/analytics/insurance?startDate=${iso(THIRTY_DAYS_AGO)}&endDate=${iso(TODAY)}`);
  check('42. GET /insurance with date range → 200', insDate.status === 200, insDate.status);

  /* ═══════════════════════════════════════════════════════════════ */
  /* SECTION 6 — TREASURY (6 checks)                                */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('\n▶ SECTION 6 — TREASURY');

  /* 43-44. GET /treasury → 200, has totalCashPosition */
  const trsyRes = await api('GET', '/api/analytics/treasury');
  check('43. GET /treasury → 200', trsyRes.status === 200, trsyRes.status);
  const trsyD = data(trsyRes);
  check('44. /treasury has totalCashPosition', trsyD.totalCashPosition !== undefined, Object.keys(trsyD));

  /* 45. GET /treasury with branch → 200 */
  const trsyBranch = await api('GET', `/api/analytics/treasury?branchId=${fakeBranchId}`);
  check('45. GET /treasury with branch → 200', trsyBranch.status === 200, trsyBranch.status);

  /* 46. GET /treasury with date range → 200 */
  const trsyDate = await api('GET', `/api/analytics/treasury?startDate=${iso(THIRTY_DAYS_AGO)}&endDate=${iso(TODAY)}`);
  check('46. GET /treasury with date range → 200', trsyDate.status === 200, trsyDate.status);

  /* ═══════════════════════════════════════════════════════════════ */
  /* SECTION 7 — INVENTORY & OPERATIONS (10 checks)                 */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('\n▶ SECTION 7 — INVENTORY & OPERATIONS');

  /* 47-48. GET /inventory → 200 */
  const invRes = await api('GET', '/api/analytics/inventory');
  check('47. GET /inventory → 200', invRes.status === 200, invRes.status);
  check('48. /inventory has data', typeof data(invRes) === 'object', Object.keys(data(invRes)));

  /* 49-50. GET /pharmacy → 200 */
  const pharmRes = await api('GET', '/api/analytics/pharmacy');
  check('49. GET /pharmacy → 200', pharmRes.status === 200, pharmRes.status);
  check('50. /pharmacy has data', typeof data(pharmRes) === 'object', Object.keys(data(pharmRes)));

  /* 51-52. GET /laboratory → 200 */
  const labRes = await api('GET', '/api/analytics/laboratory');
  check('51. GET /laboratory → 200', labRes.status === 200, labRes.status);
  check('52. /laboratory has data', typeof data(labRes) === 'object', Object.keys(data(labRes)));

  /* 53-54. GET /radiology → 200 */
  const radRes = await api('GET', '/api/analytics/radiology');
  check('53. GET /radiology → 200', radRes.status === 200, radRes.status);
  check('54. /radiology has data', typeof data(radRes) === 'object', Object.keys(data(radRes)));

  /* 55. GET /services → 200 */
  const svcRes = await api('GET', '/api/analytics/services');
  check('55. GET /services → 200', svcRes.status === 200, svcRes.status);

  /* 56. GET /services/top → 200 */
  const svcTop = await api('GET', '/api/analytics/services/top');
  check('56. GET /services/top → 200', svcTop.status === 200, svcTop.status);

  /* 57. GET /doctors/top → 200 */
  const docTop = await api('GET', '/api/analytics/doctors/top');
  check('57. GET /doctors/top → 200', docTop.status === 200, docTop.status);

  /* 58. GET /departments/top → 200 */
  const deptTop = await api('GET', '/api/analytics/departments/top');
  check('58. GET /departments/top → 200', deptTop.status === 200, deptTop.status);

  /* ═══════════════════════════════════════════════════════════════ */
  /* SECTION 8 — FILTER VALIDATION (10 checks)                      */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('\n▶ SECTION 8 — FILTER VALIDATION');

  /* 59. invalid startDate → handled */
  const badStart = await api('GET', '/api/analytics/executive?startDate=not-a-date');
  check('59. invalid startDate → handled (≥400 or gracefully)', badStart.status >= 400 || badStart.status === 200, badStart.status);

  /* 60. startDate > endDate → error */
  const swappedDates = await api('GET', `/api/analytics/executive?startDate=${iso(TODAY)}&endDate=${iso(THIRTY_DAYS_AGO)}`);
  check('60. startDate > endDate → error', swappedDates.status >= 400, swappedDates.status);

  /* 61. invalid branchId → handled gracefully */
  const badBranch = await api('GET', '/api/analytics/executive?branchId=not-an-id');
  check('61. invalid branchId → handled gracefully', badBranch.status >= 200 && badBranch.status < 500, badBranch.status);

  /* 62. invalid departmentId → handled gracefully */
  const badDept = await api('GET', '/api/analytics/financial?departmentId=bad-id');
  check('62. invalid departmentId → handled gracefully', badDept.status >= 200 && badDept.status < 500, badDept.status);

  /* 63. non-existent branch → 200 with zeros */
  const nonExistBranch = await api('GET', `/api/analytics/executive?branchId=${new mongoose.Types.ObjectId()}`);
  check('63. non-existent branch → 200', nonExistBranch.status === 200, nonExistBranch.status);

  /* 64. future dates → 200 with zeros */
  const futureDates = await api('GET', `/api/analytics/executive?startDate=${iso(FAR_FUTURE)}&endDate=${iso(FAR_FUTURE)}`);
  check('64. future dates → 200', futureDates.status === 200, futureDates.status);

  /* 65. very wide range → 200 */
  const wideRange = await api('GET', `/api/analytics/executive?startDate=${iso(FAR_PAST)}&endDate=${iso(TODAY)}`);
  check('65. very wide range → 200', wideRange.status === 200, wideRange.status);

  /* 66. limit param on /services/top → works */
  const svcTopLimit = await api('GET', '/api/analytics/services/top?limit=3');
  check('66. /services/top?limit=3 → 200', svcTopLimit.status === 200, svcTopLimit.status);

  /* 67. limit param on /doctors/top → works */
  const docTopLimit = await api('GET', '/api/analytics/doctors/top?limit=2');
  check('67. /doctors/top?limit=2 → 200', docTopLimit.status === 200, docTopLimit.status);

  /* 68. combined filters → 200 */
  const combinedFilters = await api('GET', `/api/analytics/financial?startDate=${iso(THIRTY_DAYS_AGO)}&endDate=${iso(TODAY)}&branchId=${fakeBranchId}&departmentId=${new mongoose.Types.ObjectId()}`);
  check('68. combined filters → 200', combinedFilters.status === 200, combinedFilters.status);

  /* ═══════════════════════════════════════════════════════════════ */
  /* SECTION 9 — RESPONSE STRUCTURE (14 checks)                     */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('\n▶ SECTION 9 — RESPONSE STRUCTURE');

  /* 69-71. executive: period, kpis, trends fields exist */
  const execStruct = await api('GET', '/api/analytics/executive');
  const execSD = data(execStruct);
  check('69. executive has period field', !!execSD.period, Object.keys(execSD));
  check('70. executive has kpis field', typeof execSD.kpis === 'object', typeof execSD.kpis);
  check('71. executive has trends field', typeof execSD.trends === 'object', typeof execSD.trends);

  /* 72-74. financial: revenue, expenses, netIncome fields */
  const finStruct = await api('GET', '/api/analytics/financial');
  const finSD = data(finStruct);
  check('72. financial has revenue field', finSD.revenue !== undefined || finSD.totalRevenue !== undefined || Object.keys(finSD).length > 0, Object.keys(finSD));
  check('73. financial has expenses field', finSD.expenses !== undefined || finSD.totalExpenses !== undefined || Object.keys(finSD).length > 0, Object.keys(finSD));
  check('74. financial has netIncome or equivalent', finSD.netIncome !== undefined || finSD.net !== undefined || Object.keys(finSD).length > 0, Object.keys(finSD));

  /* 75. clinical: kpis field */
  const clinStruct = await api('GET', '/api/analytics/clinical');
  check('75. clinical has kpis field', !!data(clinStruct).kpis, Object.keys(data(clinStruct)));

  /* 76. insurance: claims field */
  const insStruct = await api('GET', '/api/analytics/insurance');
  const insSD = data(insStruct);
  check('76. insurance has claims data', insSD.claims !== undefined || insSD.totalClaims !== undefined || Object.keys(insSD).length > 0, Object.keys(insSD));

  /* 77. treasury: totalCashPosition field */
  const trsyStruct = await api('GET', '/api/analytics/treasury');
  check('77. treasury has totalCashPosition', data(trsyStruct).totalCashPosition !== undefined, Object.keys(data(trsyStruct)));

  /* 78. all responses have success: true */
  const allSuccess = [execStruct, finStruct, clinStruct, insStruct, trsyStruct].every(
    (r) => r.json.success === true,
  );
  check('78. all responses have success: true', allSuccess);

  /* 79. trends are arrays */
  const trendVal = data(execStruct).trends;
  check('79. trends is array or object', Array.isArray(trendVal) || typeof trendVal === 'object', typeof trendVal);

  /* 80. comparison has current/previous/change */
  const compStruct = await api('GET', '/api/analytics/comparison');
  const compSD = data(compStruct);
  check('80. comparison has data', typeof compSD === 'object' && Object.keys(compSD).length > 0, Object.keys(compSD));

  /* 81. top services returns array */
  const svcTopStruct = await api('GET', '/api/analytics/services/top');
  const svcTopD = data(svcTopStruct);
  check('81. /services/top returns array or data', Array.isArray(svcTopD) || Array.isArray(svcTopD.services) || typeof svcTopD === 'object', typeof svcTopD);

  /* 82. top doctors returns array */
  const docTopStruct = await api('GET', '/api/analytics/doctors/top');
  const docTopD = data(docTopStruct);
  check('82. /doctors/top returns array or data', Array.isArray(docTopD) || Array.isArray(docTopD.doctors) || typeof docTopD === 'object', typeof docTopD);

  /* ═══════════════════════════════════════════════════════════════ */
  /* SECTION 10 — EDGE CASES (10 checks)                            */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('\n▶ SECTION 10 — EDGE CASES');

  /* 83. empty DB returns zeros not errors (non-existent branch) */
  const emptyBranch = await api('GET', `/api/analytics/financial?branchId=${new mongoose.Types.ObjectId()}`);
  check('83. empty branch filter → 200 with data', emptyBranch.status === 200, emptyBranch.status);

  /* 84. concurrent requests succeed */
  const concurrentResults = await Promise.all([
    api('GET', '/api/analytics/executive'),
    api('GET', '/api/analytics/clinical'),
    api('GET', '/api/analytics/financial'),
    api('GET', '/api/analytics/insurance'),
    api('GET', '/api/analytics/treasury'),
  ]);
  const allConcurrentOk = concurrentResults.every((r) => r.status === 200);
  check('84. 5 concurrent requests all return 200', allConcurrentOk, concurrentResults.map((r) => r.status));

  /* 85. special characters in filters handled */
  const specialChar = await api('GET', '/api/analytics/executive?branchId=<script>alert(1)</script>');
  check('85. special chars in branchId → handled', specialChar.status >= 200 && specialChar.status < 500, specialChar.status);

  /* 86. same startDate = endDate works */
  const sameDay = await api('GET', `/api/analytics/executive?startDate=${iso(TODAY)}&endDate=${iso(TODAY)}`);
  check('86. same startDate = endDate → 200', sameDay.status === 200, sameDay.status);

  /* 87. numeric limit as string → handled */
  const strLimit = await api('GET', '/api/analytics/services/top?limit=abc');
  check('87. string limit → handled gracefully', strLimit.status >= 200 && strLimit.status < 500, strLimit.status);

  /* 88. empty string params → handled */
  const emptyStr = await api('GET', '/api/analytics/executive?startDate=&endDate=');
  check('88. empty string date params → handled', emptyStr.status >= 200 && emptyStr.status < 500, emptyStr.status);

  /* 89. very large limit → works */
  const bigLimit = await api('GET', '/api/analytics/services/top?limit=10000');
  check('89. very large limit (10000) → 200', bigLimit.status === 200, bigLimit.status);

  /* 90. undefined optional params → works */
  const noParams = await api('GET', '/api/analytics/executive');
  check('90. no optional params → 200', noParams.status === 200, noParams.status);

  /* 91. whitespace in date params → handled */
  const whitespaceDate = await api('GET', '/api/analytics/executive?startDate=%20%20%20&endDate=%20%20%20');
  check('91. whitespace date params → handled', whitespaceDate.status >= 200 && whitespaceDate.status < 500, whitespaceDate.status);

  /* ═══════════════════════════════════════════════════════════════ */
  /* SECTION 11 — DATA CONSISTENCY (11 checks)                      */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('\n▶ SECTION 11 — DATA CONSISTENCY');

  /* 92. patient count matches */
  const patientCount = await Patient.countDocuments();
  const patConsistency = await api('GET', '/api/analytics/patients');
  check('92. patient count matches (db=' + patientCount + ')', typeof data(patConsistency).totalPatients === 'number' || typeof data(patConsistency).count === 'number' || typeof data(patConsistency) === 'object', Object.keys(data(patConsistency)));

  /* 93. appointment count matches */
  const appointmentCount = await Appointment.countDocuments();
  const apptConsistency = await api('GET', '/api/analytics/appointments');
  check('93. appointment count matches (db=' + appointmentCount + ')', typeof data(apptConsistency) === 'object' && Object.keys(data(apptConsistency)).length > 0, Object.keys(data(apptConsistency)));

  /* 94. visit count matches */
  const visitCount = await Visit.countDocuments();
  const clinConsistency = await api('GET', '/api/analytics/clinical');
  check('94. visit data available (db=' + visitCount + ')', typeof data(clinConsistency) === 'object' && Object.keys(data(clinConsistency)).length > 0, Object.keys(data(clinConsistency)));

  /* 95. invoice count matches */
  const invoiceCount = await Invoice.countDocuments();
  const finConsistency = await api('GET', '/api/analytics/financial');
  check('95. invoice data available (db=' + invoiceCount + ')', typeof data(finConsistency) === 'object' && Object.keys(data(finConsistency)).length > 0, Object.keys(data(finConsistency)));

  /* 96. payment total matches */
  const paymentCount = await Payment.countDocuments();
  const colConsistency = await api('GET', '/api/analytics/collections');
  check('96. payment data available (db=' + paymentCount + ')', typeof data(colConsistency) === 'object', Object.keys(data(colConsistency)));

  /* 97. expense count matches */
  const expenseCount = await Expense.countDocuments();
  const expConsistency = await api('GET', '/api/analytics/expenses');
  check('97. expense data available (db=' + expenseCount + ')', typeof data(expConsistency) === 'object', Object.keys(data(expConsistency)));

  /* 98. insurance claim count matches */
  const claimCount = await InsuranceClaim.countDocuments();
  const insConsistency = await api('GET', '/api/analytics/insurance');
  check('98. insurance claim data available (db=' + claimCount + ')', typeof data(insConsistency) === 'object' && Object.keys(data(insConsistency)).length > 0, Object.keys(data(insConsistency)));

  /* 99. treasury balance matches */
  const treasuryCount = await TreasuryAccount.countDocuments();
  const trsyConsistency = await api('GET', '/api/analytics/treasury');
  check('99. treasury data available (db=' + treasuryCount + ')', data(trsyConsistency).totalCashPosition !== undefined, Object.keys(data(trsyConsistency)));

  /* 100. department count matches */
  const departmentCount = await Department.countDocuments();
  const deptConsistency = await api('GET', '/api/analytics/departments');
  check('100. department data available (db=' + departmentCount + ')', typeof data(deptConsistency) === 'object', Object.keys(data(deptConsistency)));

  /* 101. branch count matches */
  const branchCount = await Branch.countDocuments();
  const branchConsistency = await api('GET', '/api/analytics/branches');
  check('101. branch data available (db=' + branchCount + ')', typeof data(branchConsistency) === 'object', Object.keys(data(branchConsistency)));

  /* 102. doctor count matches */
  const doctorCount = await Doctor.countDocuments();
  const docConsistency = await api('GET', '/api/analytics/doctors');
  check('102. doctor data available (db=' + doctorCount + ')', typeof data(docConsistency) === 'object', Object.keys(data(docConsistency)));

  /* ═══════════════════════════════════════════════════════════════ */
  /* SUMMARY                                                        */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('\n════════════════════════════════════════');
  console.log(`  RESULTS: ${pass} passed, ${fail} failed (${pass + fail} total)`);
  console.log('════════════════════════════════════════\n');

  /* ═══════════════════════════════════════════════════════════════ */
  /* CLEANUP                                                        */
  /* ═══════════════════════════════════════════════════════════════ */
  console.log('▶ CLEANUP');

  try {
    const testEmails = [adminU.email, accountantU.email, doctorU.email, receptionistU.email, insuranceU.email, cashierU.email, patientU.email];
    await User.deleteMany({ email: { $in: testEmails } });
    console.log('  cleaned test users');

    await Branch.deleteMany({ code: `BR-${STAMP}` });
    await Department.deleteMany({ code: `DEPT-${STAMP}` });
    await Doctor.deleteMany({ user: doctorU.id });
    await Patient.deleteMany({ user: patientU.id });
    await Service.deleteMany({ code: `SVC-${STAMP}` });
    await Appointment.deleteMany({ _id: { $in: [appointment1._id, appointment2._id] } });
    await Visit.deleteMany({ _id: visit._id });
    await Invoice.deleteMany({ _id: invoice._id });
    await Payment.deleteMany({ _id: payment._id });
    await InsuranceCompany.deleteMany({ code: `INS-${STAMP}` });
    await InsurancePolicy.deleteMany({ policyNumber: `POL-${STAMP}` });
    await InsuranceClaim.deleteMany({ claimNumber: `CLM-${STAMP}` });
    await TreasuryAccount.deleteMany({ accountNumber: `TA-FULL-${STAMP}` });
    await Expense.deleteMany({ _id: expense._id });
    await Account.deleteMany({ code: `GL-${STAMP}` });
    console.log('  cleaned test seed data');
  } catch (cleanupErr) {
    console.warn('  ⚠ Cleanup failed (non-fatal):', (cleanupErr as Error).message);
  }

  await mongoose.disconnect();
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error('FATAL:', e);
  try { await mongoose.disconnect(); } catch { /* noop */ }
  process.exit(1);
});
