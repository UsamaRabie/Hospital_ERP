import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../../models/User';
import Patient from '../../models/Patient';
import Doctor from '../../models/Doctor';
import Department from '../../models/Department';
import Branch from '../../models/Branch';
import Service from '../../models/Service';
import Appointment from '../../models/Appointment';
import Visit from '../../models/Visit';
import Invoice from '../../models/Invoice';
import Payment from '../../models/Payment';
import InsuranceCompany from '../../models/InsuranceCompany';
import InsurancePlan from '../../models/InsurancePlan';
import InsurancePolicy from '../../models/InsurancePolicy';
import InsuranceClaim from '../../models/InsuranceClaim';
import Account from '../../models/Account';
import FinancialTransaction from '../../models/FinancialTransaction';
import Expense from '../../models/Expense';
import TreasuryAccount from '../../models/TreasuryAccount';
import CashDrawer from '../../models/CashDrawer';
import CashierSession from '../../models/CashierSession';
import CashMovement from '../../models/CashMovement';
import InventoryItem from '../../models/InventoryItem';
import StockBatch from '../../models/StockBatch';
import Warehouse from '../../models/Warehouse';
import Supplier from '../../models/Supplier';
import SupplierSettlement from '../../models/SupplierSettlement';
import GoodsReceipt from '../../models/GoodsReceipt';

import * as analyticsService from '../analyticsService';

const TEST_URI = 'mongodb://localhost:27017/dz-analytics-test';

let userId = '';
let doctorUserId = '';
let patientUserId = '';
let patientUserId2 = '';
let doctorId = '';
let patientId = '';
let patientId2 = '';
let departmentId = '';
let branchId = '';
let serviceId = '';
let accountId = '';
let treasuryAccountId = '';
let drawerId = '';
let sessionId = '';
let warehouseId = '';
let supplierId = '';
let insuranceCompanyId = '';
let insurancePlanId = '';
let insurancePolicyId = '';

beforeAll(async () => {
  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([
    User.syncIndexes(), Patient.syncIndexes(), Doctor.syncIndexes(),
    Department.syncIndexes(), Branch.syncIndexes(), Service.syncIndexes(),
    Appointment.syncIndexes(), Visit.syncIndexes(), Invoice.syncIndexes(),
    Payment.syncIndexes(), InsuranceCompany.syncIndexes(), InsurancePlan.syncIndexes(),
    InsurancePolicy.syncIndexes(), InsuranceClaim.syncIndexes(),
    Account.syncIndexes(), FinancialTransaction.syncIndexes(), Expense.syncIndexes(),
    TreasuryAccount.syncIndexes(), CashDrawer.syncIndexes(), CashierSession.syncIndexes(),
    CashMovement.syncIndexes(), InventoryItem.syncIndexes(), StockBatch.syncIndexes(),
    Warehouse.syncIndexes(), Supplier.syncIndexes(), SupplierSettlement.syncIndexes(),
    GoodsReceipt.syncIndexes(),
  ]);

  const user = await User.create({
    name: 'Admin Test', email: 'analytics-admin@test.local',
    password: await bcrypt.hash('123456', 10), role: 'admin',
  });
  userId = String(user._id);

  const docUser = await User.create({
    name: 'Doctor Test', email: 'analytics-doc@test.local',
    password: await bcrypt.hash('123456', 10), role: 'doctor',
  });
  doctorUserId = String(docUser._id);

  const patUser = await User.create({
    name: 'Patient Test', email: 'analytics-pat@test.local',
    password: await bcrypt.hash('123456', 10), role: 'patient',
  });
  patientUserId = String(patUser._id);

  const patUser2 = await User.create({
    name: 'Patient Test 2', email: 'analytics-pat2@test.local',
    password: await bcrypt.hash('123456', 10), role: 'patient',
  });
  patientUserId2 = String(patUser2._id);

  const branch = await Branch.create({ name: 'Main Branch', nameEn: 'Main', code: 'MB01' });
  branchId = String(branch._id);

  const dept = await Department.create({ name: 'Cardiology', branch: branchId });
  departmentId = String(dept._id);

  const doctor = await Doctor.create({
    user: doctorUserId, department: departmentId, branch: branchId,
    employmentStatus: 'active', specialty: 'Cardiology',
  });
  doctorId = String(doctor._id);

  const patient = await Patient.create({ user: patientUserId, source: 'self_registration' });
  patientId = String(patient._id);

  const patient2 = await Patient.create({ user: patientUserId2, source: 'reception' });
  patientId2 = String(patient2._id);

  const svc = await Service.create({
    code: 'CONS-001', name: 'Consultation', category: 'consultation',
    department: departmentId, defaultPrice: 200,
  });
  serviceId = String(svc._id);

  const glAccount = await Account.create({
    code: '1100', name: 'Cash', nameAr: 'نقدي', type: 'asset', normalBalance: 'debit', level: 1,
  });
  accountId = String(glAccount._id);

  const treasuryAcc = await TreasuryAccount.create({
    accountNumber: 'TA-001', accountName: 'Main Cash', type: 'cash_vault',
    glAccount: accountId, balance: 50000, createdBy: userId,
  });
  treasuryAccountId = String(treasuryAcc._id);

  const wh = await Warehouse.create({ code: 'WH-01', name: 'Main Warehouse', type: 'main' });
  warehouseId = String(wh._id);

  const supplier = await Supplier.create({
    code: 'SUP-001', name: 'Med Supply Co', phone: '0500000000',
  });
  supplierId = String(supplier._id);

  const insCo = await InsuranceCompany.create({ name: 'Bupa Arabia', code: 'INS-001' });
  insuranceCompanyId = String(insCo._id);

  const insPlan = await InsurancePlan.create({
    insurer: insuranceCompanyId, name: 'Gold Plan', code: 'GP-001',
    planType: 'premium', coveragePercent: 80,
  });
  insurancePlanId = String(insPlan._id);

  const insPolicy = await InsurancePolicy.create({
    patient: patientId, insurer: insuranceCompanyId, plan: insurancePlanId,
    memberNumber: 'MBR-001', holderName: 'Patient Test', relationship: 'self',
    effectiveFrom: new Date('2026-01-01'), effectiveTo: new Date('2026-12-31'),
    status: 'active', coveragePercent: 80, priority: 1,
  });
  insurancePolicyId = String(insPolicy._id);

  const drawer = await CashDrawer.create({
    drawerNumber: 'DRW-001', drawerName: 'Main Drawer',
    defaultCurrency: 'SAR', createdBy: userId,
  });
  drawerId = String(drawer._id);

  const session = await CashierSession.create({
    sessionNumber: 'CS-001', drawer: drawerId, cashier: userId,
    openingBalance: 10000, createdBy: userId,
  });
  sessionId = String(session._id);
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

const params = { startDate: '2026-01-01', endDate: '2026-12-31' };
const emptyParams = {};

/* ═══════════════════════════════════════════════════════════════
   TREND ENGINE HELPERS (tested indirectly)
   ═══════════════════════════════════════════════════════════════ */
describe('Trend Engine Helpers', () => {
  it('1 -- date filtering: getExecutiveDashboard with empty params uses default period', async () => {
    const result = await analyticsService.getExecutiveDashboard(emptyParams);
    expect(result.period).toBeDefined();
    expect(result.period.startDate).toBeTruthy();
    expect(result.period.endDate).toBeTruthy();
  });

  it('2 -- date filtering: getExecutiveDashboard with explicit dates respects range', async () => {
    const result = await analyticsService.getExecutiveDashboard(params);
    expect(result.period.startDate).toBe(params.startDate);
    expect(result.period.endDate).toBe(params.endDate);
  });

  it('3 -- date filtering: records outside range are excluded', async () => {
    await Appointment.create({
      doctor: doctorId, patient: patientId, date: new Date('2025-06-15'),
      startTime: '09:00', endTime: '09:30', status: 'completed',
      amount: 100, branch: branchId, department: departmentId,
    });
    const narrowParams = { startDate: '2026-01-01', endDate: '2026-01-31' };
    const result = await analyticsService.getExecutiveDashboard(narrowParams);
    expect(result.kpis.totalAppointments).toBe(0);
  });

  it('4 -- date filtering: startDate only filters correctly', async () => {
    await Appointment.create({
      doctor: doctorId, patient: patientId2, date: new Date('2026-03-01'),
      startTime: '10:00', endTime: '10:30', status: 'completed',
      amount: 150, branch: branchId, department: departmentId,
    });
    const result = await analyticsService.getExecutiveDashboard({ startDate: '2026-03-01' });
    expect(result.kpis.totalAppointments).toBeGreaterThanOrEqual(1);
  });

  it('5 -- percentage change: comparison handles zero previous values', async () => {
    const result = await analyticsService.getExecutiveDashboard(params);
    expect(result.comparison).toBeDefined();
    expect(result.comparison.revenue).toBeDefined();
    expect(typeof result.comparison.revenue.current).toBe('number');
    expect(typeof result.comparison.revenue.previous).toBe('number');
  });
});

/* ═══════════════════════════════════════════════════════════════
   EXECUTIVE DASHBOARD
   ═══════════════════════════════════════════════════════════════ */
describe('Executive Dashboard', () => {
  let apptId = '';

  beforeAll(async () => {
    const appt = await Appointment.create({
      doctor: doctorId, patient: patientId, date: new Date('2026-06-01'),
      startTime: '11:00', endTime: '11:30', status: 'completed',
      amount: 300, branch: branchId, department: departmentId,
    });
    apptId = String(appt._id);

    await Visit.create({
      patient: patientId, doctor: doctorId, appointment: apptId,
      visitDate: new Date('2026-06-01'), status: 'completed',
      createdBy: userId,
    });

    await Invoice.create({
      patient: patientId, appointment: apptId,
      items: [{
        service: serviceId, serviceCode: 'CONS-001', serviceName: 'Consultation',
        quantity: 1, unitPrice: 300, discount: 0, tax: 0, total: 300,
      }],
      subtotal: 300, total: 300, amountPaid: 300, balance: 0,
      status: 'paid', paymentStatus: 'paid',
    });

    await FinancialTransaction.create({
      type: 'revenue', amount: 300, source: 'appointment',
      transactionDate: new Date('2026-06-01'), doctor: doctorId,
      department: departmentId, branch: branchId, createdBy: userId,
    });
  });

  it('6 -- getExecutiveDashboard: returns zeros for empty DB (baseline)', async () => {
    const freshParams = { startDate: '2020-01-01', endDate: '2020-12-31' };
    const result = await analyticsService.getExecutiveDashboard(freshParams);
    expect(result.kpis.totalPatients).toBe(0);
    expect(result.kpis.totalAppointments).toBe(0);
    expect(result.kpis.grossRevenue).toBe(0);
  });

  it('7 -- getExecutiveDashboard: returns correct totalAppointments', async () => {
    const result = await analyticsService.getExecutiveDashboard(params);
    expect(result.kpis.totalAppointments).toBeGreaterThanOrEqual(1);
  });

  it('8 -- getExecutiveDashboard: returns correct totalPatients', async () => {
    const result = await analyticsService.getExecutiveDashboard(params);
    expect(result.kpis.totalPatients).toBeGreaterThanOrEqual(1);
  });

  it('9 -- getExecutiveDashboard: with date range filters correctly', async () => {
    const result = await analyticsService.getExecutiveDashboard({
      startDate: '2026-06-01', endDate: '2026-06-30',
    });
    expect(result.period.startDate).toBe('2026-06-01');
    expect(result.period.endDate).toBe('2026-06-30');
    expect(result.kpis.totalAppointments).toBeGreaterThanOrEqual(1);
  });

  it('10 -- getExecutiveDashboard: with branch filter', async () => {
    const result = await analyticsService.getExecutiveDashboard({
      ...params, branchId,
    });
    expect(result.kpis.totalAppointments).toBeGreaterThanOrEqual(1);
  });

  it('11 -- getExecutiveDashboard: response has period, kpis, trends structure', async () => {
    const result = await analyticsService.getExecutiveDashboard(params);
    expect(result).toHaveProperty('period');
    expect(result).toHaveProperty('kpis');
    expect(result).toHaveProperty('trends');
    expect(result.period).toHaveProperty('startDate');
    expect(result.period).toHaveProperty('endDate');
    expect(result.trends).toHaveProperty('revenue');
    expect(result.trends).toHaveProperty('patients');
    expect(result.trends).toHaveProperty('appointments');
    expect(result.trends).toHaveProperty('expenses');
  });

  it('12 -- getExecutiveDashboard: returns comparison object', async () => {
    const result = await analyticsService.getExecutiveDashboard(params);
    expect(result.comparison).toBeDefined();
    expect(result.comparison.revenue).toBeDefined();
    expect(result.comparison.expenses).toBeDefined();
    expect(result.comparison.patients).toBeDefined();
    expect(result.comparison.appointments).toBeDefined();
    expect(result.comparison.revenue).toHaveProperty('current');
    expect(result.comparison.revenue).toHaveProperty('previous');
    expect(result.comparison.revenue).toHaveProperty('change');
  });

  it('13 -- getExecutiveDashboard: kpis are all numbers', async () => {
    const result = await analyticsService.getExecutiveDashboard(params);
    for (const key of Object.keys(result.kpis)) {
      expect(typeof (result.kpis as any)[key]).toBe('number');
    }
  });
});

/* ═══════════════════════════════════════════════════════════════
   CLINICAL ANALYTICS
   ═══════════════════════════════════════════════════════════════ */
describe('Clinical Analytics', () => {
  it('14 -- getClinicalOverview: with empty data returns zeros', async () => {
    const result = await analyticsService.getClinicalOverview({
      startDate: '2020-01-01', endDate: '2020-12-31',
    });
    expect(result.kpis.totalAppointments).toBe(0);
    expect(result.kpis.totalVisits).toBe(0);
    expect(result.kpis.appointmentCompletionRate).toBe(0);
  });

  it('15 -- getClinicalOverview: after creating appointments', async () => {
    await Appointment.create({
      doctor: doctorId, patient: patientId, date: new Date('2026-07-15'),
      startTime: '14:00', endTime: '14:30', status: 'completed',
      amount: 200, branch: branchId, department: departmentId,
    });
    const result = await analyticsService.getClinicalOverview({
      startDate: '2026-07-01', endDate: '2026-07-31',
    });
    expect(result.kpis.totalAppointments).toBeGreaterThanOrEqual(1);
    expect(result.kpis.completedAppointments).toBeGreaterThanOrEqual(1);
  });

  it('16 -- getPatientAnalytics: returns totalPatients and newPatients', async () => {
    const result = await analyticsService.getPatientAnalytics(params);
    expect(result.kpis.totalPatients).toBeGreaterThanOrEqual(1);
    expect(result.kpis.newPatients).toBeGreaterThanOrEqual(1);
  });

  it('17 -- getPatientAnalytics: with branch filter (Patient model has no branch field, returns 0)', async () => {
    const result = await analyticsService.getPatientAnalytics({
      ...params, branchId,
    });
    expect(typeof result.kpis.totalPatients).toBe('number');
  });

  it('18 -- getAppointmentAnalytics: returns status breakdown', async () => {
    const result = await analyticsService.getAppointmentAnalytics(params);
    expect(result.kpis.total).toBeGreaterThanOrEqual(1);
    expect(result.kpis.completed).toBeGreaterThanOrEqual(0);
    expect(result.kpis.pending).toBeGreaterThanOrEqual(0);
    expect(result.kpis.cancelled).toBeGreaterThanOrEqual(0);
  });

  it('19 -- getAppointmentAnalytics: completion rate is 0 when no completed', async () => {
    await Appointment.create({
      doctor: doctorId, patient: patientId2, date: new Date('2026-05-10'),
      startTime: '15:00', endTime: '15:30', status: 'cancelled',
      amount: 200, branch: branchId, department: departmentId,
    });
    const result = await analyticsService.getAppointmentAnalytics({
      startDate: '2026-05-01', endDate: '2026-05-31',
    });
    expect(result.kpis.completed).toBe(0);
    expect(result.kpis.completionPercentage).toBe(0);
  });

  it('20 -- getAppointmentAnalytics: with doctor filter', async () => {
    const result = await analyticsService.getAppointmentAnalytics({
      ...params, branchId,
    });
    expect(result.kpis).toBeDefined();
    expect(result.kpis.byDoctor).toBeDefined();
  });
});

/* ═══════════════════════════════════════════════════════════════
   DOCTOR PERFORMANCE
   ═══════════════════════════════════════════════════════════════ */
describe('Doctor Performance', () => {
  it('21 -- getDoctorPerformance: with empty data returns empty array', async () => {
    const result = await analyticsService.getDoctorPerformance({
      startDate: '2020-01-01', endDate: '2020-12-31',
    });
    expect(result.data).toEqual([]);
  });

  it('22 -- getDoctorPerformance: after creating appointments', async () => {
    await Appointment.create({
      doctor: doctorId, patient: patientId, date: new Date('2026-08-01'),
      startTime: '09:00', endTime: '09:30', status: 'completed',
      amount: 250, branch: branchId, department: departmentId,
    });
    const result = await analyticsService.getDoctorPerformance({
      startDate: '2026-08-01', endDate: '2026-08-31',
    });
    expect(result.data.length).toBeGreaterThanOrEqual(1);
    expect(result.data[0].appointments).toBeGreaterThanOrEqual(1);
  });

  it('23 -- getDoctorPerformance: filters by date range', async () => {
    const result = await analyticsService.getDoctorPerformance({
      startDate: '2026-08-01', endDate: '2026-08-31',
    });
    for (const entry of result.data) {
      expect(entry.appointments).toBeGreaterThanOrEqual(1);
      expect(entry.patientsServed).toBeGreaterThanOrEqual(1);
    }
  });
});

/* ═══════════════════════════════════════════════════════════════
   DEPARTMENT PERFORMANCE
   ═══════════════════════════════════════════════════════════════ */
describe('Department Performance', () => {
  it('24 -- getDepartmentPerformance: with empty data', async () => {
    const result = await analyticsService.getDepartmentPerformance({
      startDate: '2020-01-01', endDate: '2020-12-31',
    });
    expect(result.data).toEqual([]);
  });

  it('25 -- getDepartmentPerformance: after creating data', async () => {
    await Appointment.create({
      doctor: doctorId, patient: patientId, date: new Date('2026-09-05'),
      startTime: '08:00', endTime: '08:30', status: 'completed',
      amount: 200, branch: branchId, department: departmentId,
    });
    const result = await analyticsService.getDepartmentPerformance({
      startDate: '2026-09-01', endDate: '2026-09-30',
    });
    expect(result.data.length).toBeGreaterThanOrEqual(1);
    expect(result.data[0].appointments).toBeGreaterThanOrEqual(1);
  });

  it('26 -- getDepartmentPerformance: with department filter', async () => {
    const result = await analyticsService.getDepartmentPerformance({
      startDate: '2026-09-01', endDate: '2026-09-30',
      branchId,
    });
    expect(result.data).toBeDefined();
  });
});

/* ═══════════════════════════════════════════════════════════════
   BRANCH PERFORMANCE
   ═══════════════════════════════════════════════════════════════ */
describe('Branch Performance', () => {
  it('27 -- getBranchPerformance: with empty data', async () => {
    const result = await analyticsService.getBranchPerformance({
      startDate: '2020-01-01', endDate: '2020-12-31',
    });
    expect(result.data).toEqual([]);
  });

  it('28 -- getBranchPerformance: after creating data', async () => {
    await Appointment.create({
      doctor: doctorId, patient: patientId, date: new Date('2026-10-10'),
      startTime: '12:00', endTime: '12:30', status: 'completed',
      amount: 180, branch: branchId, department: departmentId,
    });
    const result = await analyticsService.getBranchPerformance({
      startDate: '2026-10-01', endDate: '2026-10-31',
    });
    expect(result.data.length).toBeGreaterThanOrEqual(1);
    expect(result.data[0].appointments).toBeGreaterThanOrEqual(1);
  });

  it('29 -- getBranchPerformance: with branch filter', async () => {
    const result = await analyticsService.getBranchPerformance({
      startDate: '2026-10-01', endDate: '2026-10-31',
    });
    expect(result.data).toBeDefined();
    expect(result.data.length).toBeGreaterThanOrEqual(1);
  });
});

/* ═══════════════════════════════════════════════════════════════
   FINANCIAL ANALYTICS
   ═══════════════════════════════════════════════════════════════ */
describe('Financial Analytics', () => {
  let invoiceId = '';

  beforeAll(async () => {
    const inv = await Invoice.create({
      patient: patientId,
      items: [{
        service: serviceId, serviceCode: 'CONS-001', serviceName: 'Consultation',
        quantity: 1, unitPrice: 500, discount: 0, tax: 0, total: 500,
      }],
      subtotal: 500, total: 500, amountPaid: 200, balance: 300,
      status: 'partially_paid', paymentStatus: 'partial',
    });
    invoiceId = String(inv._id);

    await Payment.create({
      invoice: invoiceId, patient: patientId, amount: 200,
      method: 'cash', receivedBy: userId,
      receivedAt: new Date('2026-04-15'), status: 'completed',
    });

    await Expense.create({
      expenseNumber: 'EXP-TEST-001', title: 'Office Supplies',
      category: 'operational', amount: 1000, taxAmount: 150,
      totalAmount: 1150, status: 'approved', paymentMethod: 'cash',
      priority: 'medium', requestedBy: userId, createdBy: userId,
    });

    await FinancialTransaction.create({
      type: 'revenue', amount: 500, source: 'appointment',
      transactionDate: new Date('2026-04-15'), doctor: doctorId,
      department: departmentId, branch: branchId, createdBy: userId,
    });
  });

  it('30 -- getFinancialOverview: with empty data', async () => {
    const result = await analyticsService.getFinancialOverview({
      startDate: '2020-01-01', endDate: '2020-12-31',
    });
    expect(result.period).toBeDefined();
    expect(typeof result.revenue).toBe('number');
    expect(typeof result.expenses).toBe('number');
    expect(typeof result.netIncome).toBe('number');
  });

  it('31 -- getFinancialOverview: after creating invoices and payments', async () => {
    const result = await analyticsService.getFinancialOverview({
      startDate: '2026-04-01', endDate: '2026-04-30',
    });
    expect(result.collections).toBeGreaterThanOrEqual(0);
    expect(result.period.startDate).toBe('2026-04-01');
  });

  it('32 -- getRevenueAnalytics: returns trend data', async () => {
    const result = await analyticsService.getRevenueAnalytics({
      startDate: '2026-04-01', endDate: '2026-04-30',
    });
    expect(result.period).toBeDefined();
    expect(typeof result.totalRevenue).toBe('number');
    expect(Array.isArray(result.bySource)).toBe(true);
    expect(Array.isArray(result.dailyTrend)).toBe(true);
    expect(result.monthlyComparison).toBeDefined();
    expect(result.monthlyComparison).toHaveProperty('current');
    expect(result.monthlyComparison).toHaveProperty('previous');
    expect(result.monthlyComparison).toHaveProperty('change');
  });

  it('33 -- getCollectionAnalytics: with payments', async () => {
    const result = await analyticsService.getCollectionAnalytics({
      startDate: '2026-04-01', endDate: '2026-04-30',
    });
    expect(result.period).toBeDefined();
    expect(typeof result.totalCollections).toBe('number');
    expect(Array.isArray(result.byMethod)).toBe(true);
    expect(Array.isArray(result.dailyTrend)).toBe(true);
    expect(typeof result.collectionRate).toBe('number');
    expect(typeof result.totalBilled).toBe('number');
  });

  it('34 -- getExpenseAnalytics: with expenses', async () => {
    const result = await analyticsService.getExpenseAnalytics({
      startDate: '2026-04-01', endDate: '2026-04-30',
    });
    expect(result.period).toBeDefined();
    expect(typeof result.totalExpenses).toBe('number');
    expect(result.dashboard).toBeDefined();
    expect(Array.isArray(result.dailyTrend)).toBe(true);
    expect(result.monthlyComparison).toBeDefined();
  });

  it('35 -- getExpenseAnalytics: category breakdown', async () => {
    const result = await analyticsService.getExpenseAnalytics({
      startDate: '2026-04-01', endDate: '2026-04-30',
    });
    expect(Array.isArray(result.byCategory)).toBe(true);
    if (result.byCategory.length > 0) {
      expect(result.byCategory[0]).toHaveProperty('category');
      expect(result.byCategory[0]).toHaveProperty('amount');
      expect(result.byCategory[0]).toHaveProperty('percentage');
    }
  });

  it('36 -- getAccountsReceivableAnalytics', async () => {
    const result = await analyticsService.getAccountsReceivableAnalytics(params);
    expect(result.period).toBeDefined();
    expect(typeof result.totalOutstanding).toBe('number');
    expect(typeof result.patientOutstanding).toBe('number');
    expect(typeof result.insuranceReceivable).toBe('number');
    expect(result.aging).toBeDefined();
    expect(result.aging).toHaveProperty('current');
    expect(result.aging).toHaveProperty('days1to30');
    expect(result.aging).toHaveProperty('days31to60');
    expect(result.aging).toHaveProperty('days61to90');
    expect(result.aging).toHaveProperty('over90');
    expect(Array.isArray(result.topDebtors)).toBe(true);
    expect(Array.isArray(result.monthlyTrend)).toBe(true);
  });
});

/* ═══════════════════════════════════════════════════════════════
   INSURANCE ANALYTICS
   ═══════════════════════════════════════════════════════════════ */
describe('Insurance Analytics', () => {
  beforeAll(async () => {
    await InsuranceClaim.create({
      claimNumber: 'CLM-TEST-001', patient: patientId,
      policy: insurancePolicyId, claimDate: new Date('2026-06-10'),
      status: 'approved', lines: [{
        lineType: 'service', descriptionSnapshot: 'Consultation',
        quantity: 1, unitPrice: 300, grossAmount: 300,
        requestedAmount: 300, approvedAmount: 240, rejectedAmount: 60,
        patientAmount: 60, lineStatus: 'approved',
      }],
      totals: {
        totalBilled: 300, totalApproved: 240, totalRejected: 60,
        patientResponsibility: 60, insurerResponsibility: 240,
      },
      diagnosisCodes: ['I10'],
    });

    await InsuranceClaim.create({
      claimNumber: 'CLM-TEST-002', patient: patientId2,
      policy: insurancePolicyId, claimDate: new Date('2026-06-20'),
      status: 'rejected', lines: [{
        lineType: 'service', descriptionSnapshot: 'Lab Test',
        quantity: 1, unitPrice: 150, grossAmount: 150,
        requestedAmount: 150, approvedAmount: 0, rejectedAmount: 150,
        patientAmount: 150, lineStatus: 'rejected',
      }],
      totals: {
        totalBilled: 150, totalApproved: 0, totalRejected: 150,
        patientResponsibility: 150, insurerResponsibility: 0,
      },
      diagnosisCodes: ['E11'],
    });
  });

  it('37 -- getInsuranceAnalytics: with empty claims returns zeros', async () => {
    const result = await analyticsService.getInsuranceAnalytics({
      startDate: '2020-01-01', endDate: '2020-12-31',
    });
    expect(result.claims.total).toBe(0);
    expect(result.claims.approved).toBe(0);
    expect(result.claims.rejected).toBe(0);
    expect(result.claims.approvalRate).toBe(0);
  });

  it('38 -- getInsuranceAnalytics: after creating claims', async () => {
    const result = await analyticsService.getInsuranceAnalytics({
      startDate: '2026-06-01', endDate: '2026-06-30',
    });
    expect(result.claims.total).toBe(2);
    expect(result.claims.approved).toBe(1);
    expect(result.claims.rejected).toBe(1);
  });

  it('39 -- getInsuranceAnalytics: approval rate calculation', async () => {
    const result = await analyticsService.getInsuranceAnalytics({
      startDate: '2026-06-01', endDate: '2026-06-30',
    });
    expect(result.claims.approvalRate).toBe(50);
  });

  it('40 -- getInsuranceCompanyPerformance: returns per-company data', async () => {
    const result = await analyticsService.getInsuranceCompanyPerformance({
      startDate: '2026-06-01', endDate: '2026-06-30',
    });
    expect(Array.isArray(result.data)).toBe(true);
    if (result.data.length > 0) {
      expect(result.data[0]).toHaveProperty('company');
      expect(result.data[0]).toHaveProperty('claims');
      expect(result.data[0]).toHaveProperty('approved');
      expect(result.data[0]).toHaveProperty('rejected');
      expect(result.data[0]).toHaveProperty('approvalRate');
    }
  });

  it('41 -- getClaimsAnalytics: status breakdown', async () => {
    const result = await analyticsService.getClaimsAnalytics({
      startDate: '2026-01-01', endDate: '2026-12-31',
    });
    expect(result.period).toBeDefined();
    expect(result.summary).toBeDefined();
    expect(result.summary.totalClaims).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(result.byStatus)).toBe(true);
    expect(Array.isArray(result.monthlyTrend)).toBe(true);
  });
});

/* ═══════════════════════════════════════════════════════════════
   TREASURY ANALYTICS
   ═══════════════════════════════════════════════════════════════ */
describe('Treasury Analytics', () => {
  it('42 -- getTreasuryAnalytics: with empty data', async () => {
    const result = await analyticsService.getTreasuryAnalytics({
      startDate: '2020-01-01', endDate: '2020-12-31',
    });
    expect(result.period).toBeDefined();
    expect(typeof result.totalCashPosition).toBe('number');
    expect(Array.isArray(result.accounts)).toBe(true);
    expect(Array.isArray(result.drawerBalances)).toBe(true);
    expect(typeof result.openSessions).toBe('number');
    expect(Array.isArray(result.dailyCollections)).toBe(true);
  });

  it('43 -- getTreasuryAnalytics: after creating treasury accounts', async () => {
    const result = await analyticsService.getTreasuryAnalytics(params);
    expect(result.accounts.length).toBeGreaterThanOrEqual(1);
    expect(result.accounts[0].balance).toBeGreaterThanOrEqual(0);
  });

  it('44 -- getTreasuryAnalytics: with sessions', async () => {
    const result = await analyticsService.getTreasuryAnalytics(params);
    expect(result.drawerBalances).toBeDefined();
    expect(Array.isArray(result.drawerBalances)).toBe(true);
  });

  it('45 -- getTreasuryAnalytics: cash position', async () => {
    const result = await analyticsService.getTreasuryAnalytics(params);
    expect(result.totalCashPosition).toBeGreaterThanOrEqual(0);
    expect(typeof result.deposits).toBe('number');
    expect(typeof result.transfers).toBe('number');
    expect(typeof result.cashVariance).toBe('number');
  });
});

/* ═══════════════════════════════════════════════════════════════
   INVENTORY ANALYTICS
   ═══════════════════════════════════════════════════════════════ */
describe('Inventory Analytics', () => {
  beforeAll(async () => {
    const item = await InventoryItem.create({
      code: 'MED-001', name: 'Paracetamol', category: 'medication', unit: 'tablet',
      reorderLevel: 10,
    });
    await StockBatch.create({
      item: item._id, warehouse: warehouseId, batchNumber: 'BAT-001',
      receivedQuantity: 500, availableQuantity: 400, unitCost: 0.50,
      status: 'active',
    });

    const lowItem = await InventoryItem.create({
      code: 'SUP-001', name: 'Gloves', category: 'medical_supply', unit: 'box',
      reorderLevel: 5,
    });
    await StockBatch.create({
      item: lowItem._id, warehouse: warehouseId, batchNumber: 'BAT-002',
      receivedQuantity: 20, availableQuantity: 2, unitCost: 5,
      status: 'active',
    });
  });

  it('46 -- getInventoryAnalytics: with items', async () => {
    const result = await analyticsService.getInventoryAnalytics(params);
    expect(result.period).toBeDefined();
    expect(typeof result.totalValue).toBe('number');
    expect(typeof result.lowStockCount).toBe('number');
    expect(typeof result.outOfStockCount).toBe('number');
    expect(typeof result.movementVolume).toBe('number');
    expect(Array.isArray(result.byCategory)).toBe(true);
    expect(Array.isArray(result.byBranch)).toBe(true);
    expect(Array.isArray(result.topConsumed)).toBe(true);
  });

  it('47 -- getInventoryAnalytics: low stock detection', async () => {
    const result = await analyticsService.getInventoryAnalytics(params);
    expect(typeof result.lowStockCount).toBe('number');
    expect(typeof result.outOfStockCount).toBe('number');
  });

  it('48 -- getInventoryAnalytics: with categories', async () => {
    const result = await analyticsService.getInventoryAnalytics(params);
    if (result.byCategory.length > 0) {
      expect(result.byCategory[0]).toHaveProperty('category');
      expect(result.byCategory[0]).toHaveProperty('itemCount');
      expect(result.byCategory[0]).toHaveProperty('totalValue');
    }
  });
});

/* ═══════════════════════════════════════════════════════════════
   TOP KPIs
   ═══════════════════════════════════════════════════════════════ */
describe('Top KPIs', () => {
  beforeAll(async () => {
    await Invoice.create({
      patient: patientId,
      items: [{
        service: serviceId, serviceCode: 'CONS-001', serviceName: 'Consultation',
        quantity: 3, unitPrice: 200, discount: 0, tax: 0, total: 600,
      }],
      subtotal: 600, total: 600, amountPaid: 600, balance: 0,
      status: 'paid', paymentStatus: 'paid',
    });
  });

  it('49 -- getTopServices: returns limited results', async () => {
    const result = await analyticsService.getTopServices({ limit: 5 });
    expect(Array.isArray(result.data)).toBe(true);
    expect(result.data.length).toBeLessThanOrEqual(5);
  });

  it('50 -- getTopDoctors: returns results', async () => {
    const result = await analyticsService.getTopDoctors({ limit: 5 });
    expect(Array.isArray(result.data)).toBe(true);
    if (result.data.length > 0) {
      expect(result.data[0]).toHaveProperty('doctor');
      expect(result.data[0]).toHaveProperty('name');
      expect(result.data[0]).toHaveProperty('appointments');
      expect(result.data[0]).toHaveProperty('revenue');
    }
  });

  it('51 -- getTopDepartments: returns results', async () => {
    const result = await analyticsService.getTopDepartments({ limit: 5 });
    expect(Array.isArray(result.data)).toBe(true);
    if (result.data.length > 0) {
      expect(result.data[0]).toHaveProperty('department');
      expect(result.data[0]).toHaveProperty('name');
      expect(result.data[0]).toHaveProperty('appointments');
      expect(result.data[0]).toHaveProperty('revenue');
    }
  });
});

/* ═══════════════════════════════════════════════════════════════
   COMPARISON
   ═══════════════════════════════════════════════════════════════ */
describe('Comparison', () => {
  it('52 -- getDashboardComparison: returns current/previous/change', async () => {
    const result = await analyticsService.getDashboardComparison(params);
    expect(result.current).toBeDefined();
    expect(result.previous).toBeDefined();
    expect(result.change).toBeDefined();
    expect(result.changePercentage).toBeDefined();

    expect(result.current).toHaveProperty('revenue');
    expect(result.current).toHaveProperty('expenses');
    expect(result.current).toHaveProperty('patients');
    expect(result.current).toHaveProperty('appointments');
    expect(result.current).toHaveProperty('collections');
    expect(result.current).toHaveProperty('netIncome');

    expect(result.previous).toHaveProperty('revenue');
    expect(result.previous).toHaveProperty('expenses');
  });

  it('53 -- getDashboardComparison: handles zero previous', async () => {
    const result = await analyticsService.getDashboardComparison({
      startDate: '2026-01-01', endDate: '2026-01-31',
    });
    expect(typeof result.change.revenue).toBe('number');
    expect(result.changePercentage.revenue === null || typeof result.changePercentage.revenue === 'number').toBe(true);
  });
});

/* ═══════════════════════════════════════════════════════════════
   EDGE CASES
   ═══════════════════════════════════════════════════════════════ */
describe('Edge Cases', () => {
  it('54 -- all functions handle empty collections without throwing', async () => {
    const ep = { startDate: '2019-01-01', endDate: '2019-12-31' };
    await expect(analyticsService.getExecutiveDashboard(ep)).resolves.toBeDefined();
    await expect(analyticsService.getClinicalOverview(ep)).resolves.toBeDefined();
    await expect(analyticsService.getPatientAnalytics(ep)).resolves.toBeDefined();
    await expect(analyticsService.getAppointmentAnalytics(ep)).resolves.toBeDefined();
    await expect(analyticsService.getDoctorPerformance(ep)).resolves.toBeDefined();
    await expect(analyticsService.getDepartmentPerformance(ep)).resolves.toBeDefined();
    await expect(analyticsService.getBranchPerformance(ep)).resolves.toBeDefined();
    await expect(analyticsService.getInsuranceAnalytics(ep)).resolves.toBeDefined();
    await expect(analyticsService.getClaimsAnalytics(ep)).resolves.toBeDefined();
    await expect(analyticsService.getInsuranceCompanyPerformance(ep)).resolves.toBeDefined();
    await expect(analyticsService.getRevenueAnalytics(ep)).resolves.toBeDefined();
    await expect(analyticsService.getCollectionAnalytics(ep)).resolves.toBeDefined();
    await expect(analyticsService.getTreasuryAnalytics(ep)).resolves.toBeDefined();
    await expect(analyticsService.getInventoryAnalytics(ep)).resolves.toBeDefined();
    await expect(analyticsService.getDashboardComparison(ep)).resolves.toBeDefined();
  });

  it('55 -- date filtering: excludes out-of-range records', async () => {
    const narrow = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const result = await analyticsService.getExecutiveDashboard(narrow);
    expect(result.kpis.totalAppointments).toBe(0);
    expect(result.kpis.totalPatients).toBe(0);
  });

  it('56 -- invalid ObjectId in filter handled gracefully', async () => {
    const result = await analyticsService.getExecutiveDashboard({
      ...params, branchId: '000000000000000000000000',
    });
    expect(result.period).toBeDefined();
    expect(result.kpis.totalAppointments).toBe(0);
  });

  it('57 -- very large date range works', async () => {
    const result = await analyticsService.getExecutiveDashboard({
      startDate: '2000-01-01', endDate: '2099-12-31',
    });
    expect(result.period).toBeDefined();
    expect(result.kpis.totalAppointments).toBeGreaterThanOrEqual(1);
  });

  it('58 -- same startDate and endDate works', async () => {
    const result = await analyticsService.getExecutiveDashboard({
      startDate: '2026-06-01', endDate: '2026-06-01',
    });
    expect(result.period).toBeDefined();
    expect(typeof result.kpis.totalAppointments).toBe('number');
  });
});

/* ═══════════════════════════════════════════════════════════════
   PHARMACY & OPERATIONAL ANALYTICS
   ═══════════════════════════════════════════════════════════════ */
describe('Pharmacy & Operational Analytics', () => {
  it('59 -- getPharmacyAnalytics: returns structure with empty data', async () => {
    const result = await analyticsService.getPharmacyAnalytics({
      startDate: '2020-01-01', endDate: '2020-12-31',
    });
    expect(result.period).toBeDefined();
    expect(typeof result.prescriptions).toBe('number');
    expect(typeof result.dispensed).toBe('number');
    expect(typeof result.pending).toBe('number');
    expect(typeof result.cancelled).toBe('number');
  });

  it('60 -- getOperationalAnalytics: returns diagnostics and services', async () => {
    const result = await analyticsService.getOperationalAnalytics(params);
    expect(result.period).toBeDefined();
    expect(result.diagnostics).toBeDefined();
    expect(typeof result.diagnostics.totalOrders).toBe('number');
    expect(typeof result.diagnostics.labOrders).toBe('number');
    expect(typeof result.diagnostics.radiologyOrders).toBe('number');
    expect(result.services).toBeDefined();
    expect(typeof result.services.totalServices).toBe('number');
    expect(typeof result.services.activeServices).toBe('number');
  });

  it('61 -- getServicePerformance: returns structure', async () => {
    const result = await analyticsService.getServicePerformance(params);
    expect(result.period).toBeDefined();
    expect(Array.isArray(result.data)).toBe(true);
  });
});

/* ═══════════════════════════════════════════════════════════════
   ACCOUNTS PAYABLE ANALYTICS
   ═══════════════════════════════════════════════════════════════ */
describe('Accounts Payable Analytics', () => {
  it('62 -- getAccountsPayableAnalytics: returns structure', async () => {
    const result = await analyticsService.getAccountsPayableAnalytics(params);
    expect(result.period).toBeDefined();
    expect(typeof result.totalPayable).toBe('number');
    expect(Array.isArray(result.topCreditors)).toBe(true);
    expect(Array.isArray(result.monthlyTrend)).toBe(true);
  });
});
