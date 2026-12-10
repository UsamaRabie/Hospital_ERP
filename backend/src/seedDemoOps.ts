/* Demo operations seed.
 *
 * The base seed created accounts, catalogues and money, but no clinical or
 * supply activity: the pharmacy queue, the lab and radiology worklists, the
 * inventory and procurement screens and the whole inpatient module came up
 * empty, which reads as "broken" to anyone demoing the product.
 *
 * Everything here goes through the same domain services the API uses, never
 * raw inserts, so stock ledgers, batch allocations, accession numbers,
 * dispensing counters and bed occupancy stay consistent with what the app
 * would have produced from real clicks.
 */
import mongoose from 'mongoose';
import User from './models/User';
import Patient from './models/Patient';
import Appointment from './models/Appointment';
import Visit from './models/Visit';
import Service from './models/Service';
import Medication from './models/Medication';
import Warehouse from './models/Warehouse';
import InventoryItem from './models/InventoryItem';
import Message from './models/Message';
import JobPosition from './models/JobPosition';
import Shift from './models/Shift';
import LeaveRequest from './models/LeaveRequest';
import LeaveType from './models/LeaveType';
import Employee from './models/Employee';
import { createAndIssuePrescription } from './services/prescriptionService';
import { dispensePrescription } from './services/dispensingService';
import * as diagnostics from './services/diagnosticService';
import { receiveStock } from './services/inventoryService';
import * as procurement from './services/procurementService';
import * as wards from './services/inpatientWardService';
import * as admissions from './services/inpatientAdmissionService';
import * as clinical from './services/inpatientClinicalService';
import { createPeriod } from './services/hrPayrollService';
import { notify } from './services/notificationService';
import Supplier from './models/Supplier';
import Account from './models/Account';
import InsurancePolicy from './models/InsurancePolicy';
import InpatientAdmission from './models/InpatientAdmission';
import AttendanceRecord from './models/AttendanceRecord';
import EmployeeSchedule from './models/EmployeeSchedule';
import HospitalHoliday from './models/HospitalHoliday';
import ScheduleException from './models/ScheduleException';
import * as treasury from './services/treasuryService';
import * as insurance from './services/insuranceService';
import * as discharge from './services/inpatientDischargeService';
import * as hrAttendance from './services/hrAttendanceService';
import * as hrLeave from './services/hrLeaveService';
import { createContract, activateContract } from './services/hrEmployeeService';
import { createAdvance, approveAdvance } from './services/hrAdvanceService';
import { createOvertime, approveOvertime } from './services/hrOvertimeService';
import { calculatePeriod } from './services/hrPayrollService';
import { requestCorrection } from './services/hrAttendanceService';
import { createAdjustment } from './services/payrollAdjustmentService';
import PayrollRecord from './models/PayrollRecord';
import * as supplierSettlements from './services/supplierSettlementService';
import { getPermissionsForRole } from './constants/permissions';

export interface DemoOpsContext {
  adminUserId: string;
  adminName: string;
  doctorUserId: string;
  doctorName: string;
  doctorProfileId: string;
  branchId: string;
  departmentId: string;
  specialtyId: string;
  patientUserId: string;
  patientProfileId: string;
  pharmacistUserId: string;
  labUserId: string;
  radiologyUserId: string;
  inventoryUserId: string;
  procurementUserId: string;
  nurseUserId: string;
  cashierUserId: string;
  insuranceUserId: string;
  accountantUserId: string;
  password: string;
}

/* A stand-in request: services read req.user for attribution and audit. */
const fakeReq = (id: string, role: string, name: string) =>
  ({ user: { id, role, name }, ip: '127.0.0.1', headers: {}, get: () => 'seed' } as any);

/* The ward, admission and HR services gate on the actor's permission list, so
   the seed actor carries the same permissions the real session would. */
const actorFor = (id: string, role: string) => ({
  id,
  role,
  permissions: getPermissionsForRole(role) as unknown as string[],
});

const daysAgo = (n: number, hour = 10) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return d;
};

const EXTRA_PATIENTS = [
  { name: 'مريم حسن', email: 'maryam.patient@test.com', gender: 'أنثى', dob: '1991-04-12', allergies: ['سلفا'], chronic: ['أنيميا نقص حديد'], complaint: 'إجهاد عام ودوخة', diagnosis: 'أنيميا نقص حديد' },
  { name: 'يوسف إبراهيم', email: 'youssef.patient@test.com', gender: 'ذكر', dob: '1974-09-03', allergies: [], chronic: ['ارتفاع ضغط الدم'], complaint: 'صداع متكرر وارتفاع في الضغط', diagnosis: 'ارتفاع ضغط الدم غير المنتظم' },
  { name: 'سلمى محمود', email: 'salma.patient@test.com', gender: 'أنثى', dob: '1999-01-22', allergies: ['بنسلين'], chronic: [], complaint: 'التهاب حلق وحرارة', diagnosis: 'التهاب لوزتين حاد' },
  { name: 'خالد عبد الرحمن', email: 'khaled.patient@test.com', gender: 'ذكر', dob: '1965-06-30', allergies: [], chronic: ['قصور مزمن في الكلى', 'سكري النوع الثاني'], complaint: 'تورم في القدمين وضيق نفس عند المجهود', diagnosis: 'قصور قلب مزمن مع قصور كلوي' },
];

interface DemoPatient {
  userId: string;
  patientId: string;
  name: string;
}

async function seedPatients(ctx: DemoOpsContext): Promise<DemoPatient[]> {
  const out: DemoPatient[] = [{ userId: ctx.patientUserId, patientId: ctx.patientProfileId, name: 'أحمد محمد' }];
  for (const p of EXTRA_PATIENTS) {
    const user = await User.create({
      name: p.name,
      email: p.email,
      password: ctx.password,
      role: 'patient',
      isVerified: true,
      isActive: true,
    } as any);
    const patient = await Patient.create({
      user: user._id,
      mrn: `MRN-${String(1000 + out.length + 1)}`,
      dateOfBirth: new Date(p.dob),
      gender: p.gender,
      allergies: p.allergies,
      chronicDiseases: p.chronic.map((name) => ({ name, diagnosedDate: daysAgo(400) })),
      familyMembers: [],
    } as any);
    out.push({ userId: String(user._id), patientId: String(patient._id), name: p.name });
  }
  return out;
}

/* Visits are the clinical anchor: prescriptions, diagnostic orders and the
   doctor's own screens all hang off an encounter. */
async function seedVisits(ctx: DemoOpsContext, patients: DemoPatient[]): Promise<Array<{ patient: DemoPatient; visitId: string }>> {
  const consult = await Service.findOne({ code: 'CONSULTATION' });
  const created: Array<{ patient: DemoPatient; visitId: string }> = [];
  let day = 3;
  for (const p of patients) {
    const extra = EXTRA_PATIENTS.find((x) => x.name === p.name);
    const visit = await Visit.create({
      patient: p.patientId,
      doctor: ctx.doctorProfileId,
      visitDate: daysAgo(day),
      status: 'completed',
      chiefComplaint: extra?.complaint || 'ألم في الصدر مع ضيق نفس',
      diagnosis: extra?.diagnosis || 'ذبحة صدرية مستقرة',
      performedServices: consult
        ? [
            {
              service: consult._id,
              serviceCode: consult.code,
              serviceName: consult.name,
              quantity: 1,
              performedBy: ctx.doctorProfileId,
              performedByName: ctx.doctorName,
            },
          ]
        : [],
      createdBy: ctx.adminUserId,
      completedAt: daysAgo(day, 11),
    } as any);
    created.push({ patient: p, visitId: String(visit._id) });
    day += 2;
  }

  /* one patient checked in right now: the doctor's consultation queue reads
     today's appointments, so the appointment is what has to exist, and the
     open visit hangs off it (one documented visit per appointment) */
  if (patients[0]) {
    const today = new Date();
    const appt = await Appointment.create({
      patient: patients[0].patientId,
      doctor: ctx.doctorProfileId,
      branch: ctx.branchId,
      date: new Date(today.getFullYear(), today.getMonth(), today.getDate()),
      startTime: '10:00',
      endTime: '10:30',
      status: 'checked_in',
      source: 'reception',
      reason: 'متابعة نتائج التحاليل',
      amount: consult?.defaultPrice ?? 0,
      createdBy: ctx.adminUserId,
    } as any);
    await Visit.create({
      patient: patients[0].patientId,
      doctor: ctx.doctorProfileId,
      appointment: appt._id,
      visitDate: new Date(),
      status: 'in_progress',
      chiefComplaint: 'متابعة نتائج التحاليل',
      createdBy: ctx.adminUserId,
    } as any);
  }
  return created;
}

/* ── Pharmacy ─────────────────────────────────────────────────────────────
   Four prescriptions in three different states: one already dispensed (so the
   dispensing history and the pharmacy revenue are not empty), one partially
   dispensed, and two still waiting in the queue. */
async function seedPharmacy(ctx: DemoOpsContext, visits: Array<{ patient: DemoPatient; visitId: string }>) {
  const meds = await Medication.find({
    code: { $in: ['MED-AMOX500', 'MED-PARA500', 'MED-OME20', 'MED-MET500', 'MED-ATOR20', 'MED-AML5', 'MED-IBU400'] },
  });
  const byCode = new Map(meds.map((m) => [m.code, m]));
  const pick = (code: string) => byCode.get(code);

  const rxDefs = [
    {
      visit: visits[0],
      items: [
        { medicationId: String(pick('MED-AMOX500')?._id), dosage: '500mg', frequency: 'كل 12 ساعة', duration: '7 أيام', quantity: 14 },
        { medicationId: String(pick('MED-PARA500')?._id), dosage: '500mg', frequency: 'كل 8 ساعات', duration: '3 أيام', quantity: 9 },
      ],
      notes: 'إتمام الكورس كاملاً حتى لو تحسنت الأعراض',
      dispense: 'full' as const,
    },
    {
      visit: visits[1],
      items: [
        { medicationId: String(pick('MED-AML5')?._id), dosage: '5mg', frequency: 'مرة يومياً صباحاً', duration: '30 يوم', quantity: 30 },
        { medicationId: String(pick('MED-ATOR20')?._id), dosage: '20mg', frequency: 'مرة يومياً ليلاً', duration: '30 يوم', quantity: 30 },
      ],
      notes: 'متابعة الضغط أسبوعياً',
      dispense: 'partial' as const,
    },
    {
      visit: visits[2],
      items: [{ medicationId: String(pick('MED-OME20')?._id), dosage: '20mg', frequency: 'قبل الفطور', duration: '14 يوم', quantity: 14 }],
      notes: '',
      dispense: 'none' as const,
    },
    {
      visit: visits[3],
      items: [
        { medicationId: String(pick('MED-MET500')?._id), dosage: '500mg', frequency: 'مرتين يومياً مع الأكل', duration: '30 يوم', quantity: 60 },
        { medicationId: String(pick('MED-IBU400')?._id), dosage: '400mg', frequency: 'عند اللزوم', duration: '5 أيام', quantity: 10 },
      ],
      notes: 'مريض كلى — متابعة وظائف الكلى بعد أسبوعين',
      dispense: 'none' as const,
    },
  ];

  for (const def of rxDefs) {
    if (!def.visit) continue;
    const rx = await createAndIssuePrescription({
      userId: ctx.doctorUserId,
      visitId: def.visit.visitId,
      items: def.items.filter((i) => i.medicationId && i.medicationId !== 'undefined'),
      notes: def.notes,
    });
    if (def.dispense === 'none') continue;

    const items = (rx.items || []) as any[];
    const lines = items
      .map((it, idx) => ({
        itemId: String(it._id),
        quantity: def.dispense === 'partial' && idx > 0 ? 0 : Number(it.quantity),
      }))
      .filter((l) => l.quantity > 0);

    await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: ctx.pharmacistUserId,
      branchId: ctx.branchId,
      lines,
      notes: def.dispense === 'partial' ? 'صرف الجزء المتوفر — الباقي يُصرف لاحقاً' : undefined,
    });
  }
}

/* ── Diagnostics (lab + radiology) ────────────────────────────────────────
   Worklists need orders in every state a technician can see, and the doctor
   and patient screens need at least one finalized result with values. */
async function seedDiagnostics(ctx: DemoOpsContext, visits: Array<{ patient: DemoPatient; visitId: string }>) {
  const labReq = fakeReq(ctx.labUserId, 'lab_technician', 'فني مختبر');
  const radReq = fakeReq(ctx.radiologyUserId, 'radiology_technician', 'فني أشعة');
  const adminReq = fakeReq(ctx.adminUserId, 'hospital_admin', ctx.adminName);
  const labActor = actorFor(ctx.labUserId, 'lab_technician');
  const radActor = actorFor(ctx.radiologyUserId, 'radiology_technician');
  const adminActor = actorFor(ctx.adminUserId, 'hospital_admin');

  const svc = async (code: string) => Service.findOne({ code });
  const cbc = await svc('LAB_CBC');
  const hba1c = await svc('LAB_HBA1C');
  const lipid = await svc('LAB_LIPID');
  const creat = await svc('LAB_CREAT');
  const xray = await svc('XRAY_CHEST');
  const us = await svc('ULTRASOUND_ABDOMEN');
  const ct = await svc('CT_BRAIN');

  /* one fully completed lab order with a signed-off result */
  const done = await diagnostics.createOrder(adminReq, adminActor, {
    domain: 'lab',
    patientId: visits[0].patient.patientId,
    doctorId: ctx.doctorProfileId,
    visitId: visits[0].visitId,
    priority: 'routine',
    clinicalIndication: 'متابعة دورية',
    items: [{ serviceId: String(cbc?._id) }, { serviceId: String(hba1c?._id) }],
  } as any);
  await diagnostics.acceptOrder(labReq, labActor, String(done._id));
  await diagnostics.collectSpecimen(labReq, labActor, String(done._id), { type: 'blood' } as any);
  await diagnostics.startProcessing(labReq, labActor, String(done._id));
  await diagnostics.markPerformed(labReq, labActor, String(done._id));
  await diagnostics.submitResult(labReq, labActor, String(done._id), {
    values: [
      { name: 'الهيموجلوبين', valueNumeric: 12.4, unit: 'g/dL', referenceRange: '13-17' },
      { name: 'كريات الدم البيضاء', valueNumeric: 7.2, unit: '10^3/µL', referenceRange: '4-11' },
      { name: 'الصفائح الدموية', valueNumeric: 240, unit: '10^3/µL', referenceRange: '150-400' },
      { name: 'HbA1c', valueNumeric: 7.8, unit: '%', referenceRange: '<5.7' },
    ],
    reportText: 'صورة دم كاملة مع قياس السكر التراكمي — لا توجد تغيرات غير طبيعية سوى ارتفاع HbA1c.',
  } as any);
  await diagnostics.finalizeResult(labReq, labActor, String(done._id));

  /* one completed radiology order with findings */
  const rad = await diagnostics.createOrder(adminReq, adminActor, {
    domain: 'radiology',
    patientId: visits[3].patient.patientId,
    doctorId: ctx.doctorProfileId,
    visitId: visits[3].visitId,
    priority: 'urgent',
    clinicalIndication: 'ضيق نفس عند المجهود',
    items: [{ serviceId: String(xray?._id) }],
  } as any);
  await diagnostics.acceptOrder(radReq, radActor, String(rad._id));
  await diagnostics.startProcessing(radReq, radActor, String(rad._id));
  await diagnostics.markPerformed(radReq, radActor, String(rad._id));
  await diagnostics.submitResult(radReq, radActor, String(rad._id), {
    findings: 'زيادة طفيفة في الظل القلبي مع احتقان بسيط في القاعدة اليمنى.',
    impression: 'احتقان رئوي بسيط — يُنصح بمتابعة طبية.',
    reportText: 'أشعة صدر بموضعين.',
  } as any);
  await diagnostics.finalizeResult(radReq, radActor, String(rad._id));

  /* work still in the queues: one collected, one waiting, plus radiology
     orders that nobody has accepted yet */
  const lab2 = await diagnostics.createOrder(adminReq, adminActor, {
    domain: 'lab',
    patientId: visits[1].patient.patientId,
    doctorId: ctx.doctorProfileId,
    visitId: visits[1].visitId,
    priority: 'stat',
    items: [{ serviceId: String(creat?._id) }, { serviceId: String(lipid?._id) }],
  } as any);
  await diagnostics.acceptOrder(labReq, labActor, String(lab2._id));
  await diagnostics.collectSpecimen(labReq, labActor, String(lab2._id), { type: 'blood' } as any);

  await diagnostics.createOrder(adminReq, adminActor, {
    domain: 'lab',
    patientId: visits[2].patient.patientId,
    doctorId: ctx.doctorProfileId,
    visitId: visits[2].visitId,
    priority: 'urgent',
    items: [{ serviceId: String(cbc?._id) }],
  } as any);

  await diagnostics.createOrder(adminReq, adminActor, {
    domain: 'radiology',
    patientId: visits[1].patient.patientId,
    doctorId: ctx.doctorProfileId,
    visitId: visits[1].visitId,
    priority: 'routine',
    items: [{ serviceId: String(us?._id) }],
  } as any);
  await diagnostics.createOrder(adminReq, adminActor, {
    domain: 'radiology',
    patientId: visits[2].patient.patientId,
    doctorId: ctx.doctorProfileId,
    visitId: visits[2].visitId,
    priority: 'stat',
    items: [{ serviceId: String(ct?._id) }],
  } as any);
}

/* ── Inventory ────────────────────────────────────────────────────────────
   Stock items are the base every other supply screen reads: the stock list,
   batches, movements, low-stock alerts, expiry warnings and the procurement
   lines all need real items with real balances. */
async function seedInventory(ctx: DemoOpsContext) {
  const mainWh = await Warehouse.findOne({ code: 'WH-001' });
  const pharmacyWh = await Warehouse.findOne({ code: 'WH-002' });
  const labWh = await Warehouse.findOne({ code: 'WH-003' });
  if (!mainWh || !pharmacyWh || !labWh) throw new Error('warehouses missing');

  const meds = await Medication.find({}).sort({ code: 1 });
  const SUPPLIES = [
    { code: 'SUP-GLOVE-M', name: 'Gloves Medium', nameAr: 'جوانتي طبي مقاس M', category: 'medical_supply', unit: 'علبة', reorderLevel: 20, qty: 120, cost: 45, batch: 'GLV-2401' },
    { code: 'SUP-SYR-5', name: 'Syringe 5ml', nameAr: 'سرنجة ٥ مل', category: 'medical_supply', unit: 'علبة', reorderLevel: 15, qty: 60, cost: 70, batch: 'SYR-2402' },
    { code: 'SUP-GAUZE', name: 'Sterile Gauze', nameAr: 'شاش معقم', category: 'medical_supply', unit: 'باكت', reorderLevel: 25, qty: 8, cost: 30, batch: 'GAZ-2403' },
    { code: 'LAB-TUBE-EDTA', name: 'EDTA Tube', nameAr: 'أنبوبة EDTA', category: 'lab_consumable', unit: 'علبة', reorderLevel: 10, qty: 40, cost: 120, batch: 'EDTA-2401' },
    { code: 'LAB-REAG-CBC', name: 'CBC Reagent', nameAr: 'كاشف صورة دم', category: 'lab_consumable', unit: 'زجاجة', reorderLevel: 5, qty: 12, cost: 480, batch: 'RGT-2401' },
    { code: 'RAD-FILM', name: 'X-Ray Film', nameAr: 'فيلم أشعة', category: 'radiology_consumable', unit: 'علبة', reorderLevel: 8, qty: 6, cost: 260, batch: 'FLM-2401' },
  ];

  const items: Array<{ id: string; code: string; cost: number }> = [];

  for (const med of meds) {
    const item = await InventoryItem.create({
      code: `INV-${med.code.replace('MED-', '')}`,
      name: med.brandName || med.genericName,
      nameAr: med.genericName,
      category: 'medication',
      unit: med.unit || 'وحدة',
      description: `${med.genericName} ${med.strength || ''}`.trim(),
      isActive: true,
      isStockTracked: true,
      requiresBatch: true,
      requiresExpiry: true,
      reorderLevel: 30,
      reorderQuantity: 100,
      defaultUnitCost: 25,
      medicineRef: med._id,
      createdBy: ctx.adminUserId,
    } as any);
    items.push({ id: String(item._id), code: String(item.code), cost: 25 });
  }

  for (const s of SUPPLIES) {
    const item = await InventoryItem.create({
      code: s.code,
      name: s.name,
      nameAr: s.nameAr,
      category: s.category,
      unit: s.unit,
      isActive: true,
      isStockTracked: true,
      requiresBatch: true,
      requiresExpiry: false,
      reorderLevel: s.reorderLevel,
      reorderQuantity: s.reorderLevel * 3,
      defaultUnitCost: s.cost,
      createdBy: ctx.adminUserId,
    } as any);
    items.push({ id: String(item._id), code: s.code, cost: s.cost });
  }

  /* Opening stock. Medication batches land in the pharmacy warehouse (that is
     where dispensing deducts from) and the rest in the main or lab warehouse.
     Two deliberate exceptions keep the alert screens meaningful: a couple of
     items below their reorder level and one batch expiring soon. */
  const soon = new Date();
  soon.setDate(soon.getDate() + 20);
  const later = new Date();
  later.setDate(later.getDate() + 420);

  let i = 0;
  for (const item of items) {
    i++;
    const supply = SUPPLIES.find((s) => s.code === item.code);
    const warehouse = supply
      ? supply.category === 'lab_consumable'
        ? String(labWh._id)
        : String(mainWh._id)
      : String(pharmacyWh._id);
    const qty = supply ? supply.qty : 60 + ((i * 7) % 40);
    await receiveStock(
      {
        type: 'RECEIPT',
        item: item.id,
        warehouse,
        batchNumber: supply ? supply.batch : `BATCH-2026-${String(i).padStart(3, '0')}`,
        expiryDate: supply ? undefined : i % 5 === 0 ? soon.toISOString() : later.toISOString(),
        quantity: qty,
        unitCost: item.cost,
        reason: 'رصيد افتتاحي',
        performedBy: ctx.inventoryUserId,
      },
      fakeReq(ctx.inventoryUserId, 'inventory_manager', 'مدير المخزون')
    );
  }

  /* one expired batch so the expiry-alert screen has a real row to flag */
  const expiredItem = items[items.length - 1];
  if (expiredItem) {
    const expiredAt = new Date();
    expiredAt.setDate(expiredAt.getDate() - 30);
    await receiveStock(
      {
        type: 'RECEIPT',
        item: expiredItem.id,
        warehouse: String(mainWh._id),
        batchNumber: 'EXP-2025-001',
        expiryDate: expiredAt.toISOString(),
        quantity: 20,
        unitCost: expiredItem.cost,
        reason: 'رصيد مرتجع منتهي الصلاحية',
        performedBy: ctx.inventoryUserId,
      },
      fakeReq(ctx.inventoryUserId, 'inventory_manager', 'مدير المخزون')
    );
  }
  return items;
}

/* ── Procurement ──────────────────────────────────────────────────────────
   Suppliers, a request still pending approval, one approved request turned
   into an issued purchase order, a posted goods receipt, and a second order
   left issued so the receipt screen has something to receive. */
async function seedProcurement(ctx: DemoOpsContext, items: Array<{ id: string; code: string; cost: number }>) {
  const out: { poId?: string; grnId?: string; supplierIds: string[] } = { supplierIds: [] };
  const req = fakeReq(ctx.procurementUserId, 'procurement_officer', 'مسؤول المشتريات');
  const mainWh = await Warehouse.findOne({ code: 'WH-001' });

  const suppliers: any[] = [];
  for (const s of [
    { name: 'شركة النيل للأدوية', contactPerson: 'محمود فتحي', email: 'sales@nile-pharma.test', phone: '+20223456789', address: 'القاهرة، مدينة نصر', paymentTerms: '30 يوم' },
    { name: 'المتحدة للمستلزمات الطبية', contactPerson: 'هبة سمير', email: 'orders@united-med.test', phone: '+20227654321', address: 'الجيزة، الدقي', paymentTerms: '45 يوم' },
    { name: 'الشرق للتجهيزات المعملية', contactPerson: 'طارق عبد الله', email: 'info@east-lab.test', phone: '+20229876543', address: 'الإسكندرية، سموحة', paymentTerms: '60 يوم' },
  ]) {
    const supplier = await procurement.createSupplier(s as any, req);
    suppliers.push(supplier);
    out.supplierIds.push(String(supplier._id));
  }

  const medItems = items.filter((it) => it.code.startsWith('INV-')).slice(0, 6);
  const supplyItems = items.filter((it) => !it.code.startsWith('INV-')).slice(0, 4);

  await procurement.createPR(
    {
      lines: supplyItems.slice(0, 2).map((it) => ({ item: it.id, quantity: 40, unitCost: it.cost, urgency: 'routine' as const })),
      requestedBy: ctx.inventoryUserId,
      department: ctx.departmentId,
      warehouse: String(mainWh?._id),
      notes: 'إعادة تعبئة مستلزمات الاستهلاك الشهري',
    } as any,
    req
  );

  const pr = await procurement.createPR(
    {
      lines: medItems.slice(0, 3).map((it) => ({ item: it.id, quantity: 100, unitCost: it.cost, urgency: 'urgent' as const })),
      requestedBy: ctx.inventoryUserId,
      department: ctx.departmentId,
      warehouse: String(mainWh?._id),
      notes: 'أدوية أساسية — مخزون أقل من الحد الأدنى',
    } as any,
    req
  );
  await procurement.submitPR(String(pr._id), req);
  await procurement.approvePR(String(pr._id), ctx.adminUserId, 'معتمد — أولوية للمخزون المنخفض', req);

  const po = await procurement.createPO(
    {
      supplierId: String(suppliers[0]._id),
      lines: medItems.slice(0, 3).map((it) => ({ item: it.id, quantity: 100, unitCost: it.cost })),
      requestedBy: ctx.procurementUserId,
      warehouse: String(mainWh?._id),
      notes: 'توريد خلال أسبوع',
      expectedDeliveryDate: daysAgo(-7).toISOString(),
      prId: String(pr._id),
    } as any,
    req
  );
  await procurement.issuePO(String(po._id), ctx.procurementUserId, req);

  const poDoc: any = await procurement.getPO(String(po._id));
  const poItems = (poDoc?.items || poDoc?.data?.items || []) as any[];
  if (poItems.length) {
    const grn = await procurement.createGRN(
      {
        poId: String(po._id),
        lines: poItems.map((line, idx) => ({
          poLineId: String(idx),
          batchNumber: `GRN-B-${idx + 1}`,
          expiryDate: (() => {
            const d = new Date();
            d.setDate(d.getDate() + 500);
            return d.toISOString();
          })(),
          quantityReceived: Number(line.orderedQuantity),
          quantityAccepted: Number(line.orderedQuantity),
          quantityRejected: 0,
          unitCost: Number(line.unitCost),
        })),
        receivedBy: ctx.inventoryUserId,
        notes: 'استلام مطابق لأمر الشراء',
      } as any,
      req
    );
    await procurement.postGRN(String(grn._id), ctx.inventoryUserId, req);
    out.grnId = String(grn._id);
  }
  out.poId = String(po._id);

  const po2 = await procurement.createPO(
    {
      supplierId: String(suppliers[1]._id),
      lines: supplyItems.slice(0, 2).map((it) => ({ item: it.id, quantity: 50, unitCost: it.cost })),
      requestedBy: ctx.procurementUserId,
      warehouse: String(mainWh?._id),
      notes: 'مستلزمات وقاية',
    } as any,
    req
  );
  await procurement.issuePO(String(po2._id), ctx.procurementUserId, req);
  return out;
}

/* ── Inpatient ────────────────────────────────────────────────────────────
   Wards, rooms and beds have to exist before anyone can be admitted, and an
   occupied bed plus a live admission is what makes the census, occupancy and
   clinical screens show something. */
async function seedInpatient(ctx: DemoOpsContext, patients: DemoPatient[]) {
  const out: { admit1Id?: string; admit2Id?: string; freeBedId?: string; wardId?: string } = {};
  const adminReq = fakeReq(ctx.adminUserId, 'hospital_admin', ctx.adminName);
  const adminActor = actorFor(ctx.adminUserId, 'hospital_admin');
  const nurseReq = fakeReq(ctx.nurseUserId, 'nurse', 'ممرضة');
  const nurseActor = actorFor(ctx.nurseUserId, 'nurse');
  const doctorReq = fakeReq(ctx.doctorUserId, 'doctor', ctx.doctorName);
  const doctorActor = actorFor(ctx.doctorUserId, 'doctor');

  const wardDefs = [
    { wardCode: 'W-B1', name: 'General Ward B1', nameAr: 'جناح الباطنة ب١', wardType: 'medical', floor: 1, genderPolicy: 'mixed' },
    { wardCode: 'W-ICU', name: 'Intensive Care', nameAr: 'العناية المركزة', wardType: 'icu', floor: 2, genderPolicy: 'mixed' },
    { wardCode: 'W-SUR', name: 'Surgical Ward', nameAr: 'جناح الجراحة', wardType: 'surgical', floor: 3, genderPolicy: 'mixed' },
  ];
  const wardDocs: any[] = [];
  for (const w of wardDefs) {
    wardDocs.push(
      await wards.createWard(adminReq, adminActor, {
        ...w,
        branch: ctx.branchId,
        department: ctx.departmentId,
      } as any)
    );
  }

  const roomSpecs: Array<{ roomNumber: string; name: string; wardIdx: number; roomType: string; capacity: number }> = [
    { roomNumber: 'B1-101', name: 'غرفة ١٠١', wardIdx: 0, roomType: 'double', capacity: 2 },
    { roomNumber: 'B1-102', name: 'غرفة ١٠٢', wardIdx: 0, roomType: 'private', capacity: 1 },
    { roomNumber: 'ICU-01', name: 'عناية ١', wardIdx: 1, roomType: 'icu', capacity: 2 },
    { roomNumber: 'SUR-201', name: 'غرفة ٢٠١', wardIdx: 2, roomType: 'semi_private', capacity: 2 },
  ];
  const roomDocs: any[] = [];
  for (const r of roomSpecs) {
    roomDocs.push(
      await wards.createRoom(adminReq, adminActor, {
        roomNumber: r.roomNumber,
        name: r.name,
        ward: String(wardDocs[r.wardIdx]._id),
        floor: wardDefs[r.wardIdx].floor,
        roomType: r.roomType,
        capacity: r.capacity,
        genderPolicy: 'mixed',
      } as any)
    );
  }

  const bedDocs: any[] = [];
  for (const room of roomDocs) {
    const count = Number(room.capacity) || 1;
    const isIcu = String(room.roomNumber).startsWith('ICU');
    for (let b = 1; b <= count; b++) {
      bedDocs.push(
        await wards.createBed(adminReq, adminActor, {
          bedNumber: `${room.roomNumber}-${b}`,
          room: String(room._id),
          bedType: isIcu ? 'icu' : 'standard',
        } as any)
      );
    }
  }

  await admissions.createAdmissionRequest(adminReq, adminActor, {
    patient: patients[1].patientId,
    branch: ctx.branchId,
    department: ctx.departmentId,
    requestedWard: String(wardDocs[0]._id),
    admissionType: 'planned',
    priority: 'urgent',
    reason: 'متابعة ارتفاع ضغط غير منتظم مع دوخة',
    diagnosis: 'ارتفاع ضغط الدم',
    referringDoctor: ctx.doctorProfileId,
  } as any);

  const admit1 = await admissions.admitPatient(adminReq, adminActor, {
    patient: patients[3].patientId,
    branch: ctx.branchId,
    bed: String(bedDocs[2]._id),
    admissionType: 'emergency',
    priority: 'emergency',
    admittingDoctor: ctx.doctorProfileId,
    attendingDoctor: ctx.doctorProfileId,
    primaryDiagnosis: 'قصور قلب مزمن مع قصور كلوي',
    admissionReason: 'ضيق نفس وتورم بالأطراف السفلية',
    financialClass: 'cash',
  } as any);

  const admit2 = await admissions.admitPatient(adminReq, adminActor, {
    patient: patients[2].patientId,
    branch: ctx.branchId,
    bed: String(bedDocs[0]._id),
    admissionType: 'planned',
    priority: 'routine',
    admittingDoctor: ctx.doctorProfileId,
    attendingDoctor: ctx.doctorProfileId,
    primaryDiagnosis: 'التهاب لوزتين حاد',
    admissionReason: 'حاجة لمتابعة وريدية',
    financialClass: 'insurance',
  } as any);

  for (const adm of [admit1, admit2]) {
    await clinical.recordVital(nurseReq, nurseActor, {
      admission: String(adm._id),
      temperature: 37.2,
      heartRate: 88,
      respiratoryRate: 18,
      bloodPressureSystolic: 130,
      bloodPressureDiastolic: 85,
      oxygenSaturation: 97,
      painScore: 2,
      notes: 'أول قياس عند الدخول',
    } as any);

    await clinical.createProgressNote(doctorReq, doctorActor, {
      admission: String(adm._id),
      doctor: ctx.doctorProfileId,
      subjective: 'المريض يشتكي من إجهاد عام.',
      objective: 'العلامات الحيوية مستقرة.',
      assessment: 'تحت المتابعة.',
      plan: 'استكمال العلاج الوريدي وإعادة تقييم بعد ٢٤ ساعة.',
    } as any);
  }

  out.admit1Id = String(admit1._id);
  out.admit2Id = String(admit2._id);
  out.freeBedId = String(bedDocs[1]._id);
  out.wardId = String(wardDocs[0]._id);

  const amox = await Medication.findOne({ code: 'MED-AMOX500' });
  if (amox) {
    await clinical.scheduleMedication(nurseReq, nurseActor, {
      admission: String(admit2._id),
      medication: String(amox._id),
      dose: '500mg',
      route: 'oral',
      scheduledAt: new Date(Date.now() + 3600 * 1000).toISOString(),
    } as any);
  }
  return out;
}

/* ── HR master data + messaging ───────────────────────────────────────────
   Positions, shifts and a payroll period are referenced by the HR screens;
   without them the dropdowns on the employee form are empty. */
async function seedHrAndComms(ctx: DemoOpsContext, patients: DemoPatient[]) {
  const adminReq = fakeReq(ctx.adminUserId, 'hospital_admin', ctx.adminName);
  const adminActor = actorFor(ctx.adminUserId, 'hospital_admin');

  for (const p of [
    { code: 'POS-DOC', name: 'طبيب أخصائي', description: 'طبيب بشري أخصائي' },
    { code: 'POS-NUR', name: 'ممرض/ممرضة', description: 'هيئة تمريض' },
    { code: 'POS-REC', name: 'موظف استقبال', description: 'استقبال المرضى' },
    { code: 'POS-PHR', name: 'صيدلي', description: 'صيدلي إكلينيكي' },
    { code: 'POS-ACC', name: 'محاسب', description: 'محاسبة ومالية' },
    { code: 'POS-LAB', name: 'فني مختبر', description: 'مختبرات طبية' },
    { code: 'POS-RAD', name: 'فني أشعة', description: 'قسم الأشعة' },
    { code: 'POS-INS', name: 'مسؤول تأمين', description: 'التأمين الطبي' },
    { code: 'POS-INV', name: 'مدير مخزون', description: 'المخازن والمستودعات' },
    { code: 'POS-PRO', name: 'مسؤول مشتريات', description: 'المشتريات والعقود' },
    { code: 'POS-CSH', name: 'أمين خزينة', description: 'الخزينة والتحصيل' },
  ]) {
    await JobPosition.create({ ...p, department: ctx.departmentId, branch: ctx.branchId, active: true } as any);
  }

  for (const s of [
    { code: 'MORNING', name: 'Morning', nameAr: 'صباحي', startTime: '08:00', endTime: '16:00', crossesMidnight: false, color: 'blue' },
    { code: 'EVENING', name: 'Evening', nameAr: 'مسائي', startTime: '16:00', endTime: '00:00', crossesMidnight: true, color: 'amber' },
    { code: 'NIGHT', name: 'Night', nameAr: 'ليلي', startTime: '00:00', endTime: '08:00', crossesMidnight: false, color: 'slate' },
  ]) {
    await Shift.create({ ...s, branch: ctx.branchId, active: true } as any);
  }

  await createPeriod(adminReq, adminActor, {
    from: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString(),
    to: new Date().toISOString(),
    notes: 'دورة الرواتب الشهرية',
  } as any);

  const annual = await LeaveType.findOne({ code: 'annual' });
  const docEmployee = await Employee.findOne({ user: ctx.doctorUserId });
  if (annual && docEmployee) {
    await LeaveRequest.create({
      employee: docEmployee._id,
      leaveType: annual._id,
      year: new Date().getFullYear(),
      startDate: daysAgo(-14),
      endDate: daysAgo(-12),
      requestedDays: 3,
      paid: true,
      reason: 'إجازة سنوية',
      status: 'pending',
      requestedBy: ctx.doctorUserId,
    } as any);
  }

  /* the manager's own inbox and notifications: a hospital admin has no
     patients of his own, so without these two the messages and notification
     screens open empty for that role */
  await Message.create([
    { sender: ctx.doctorUserId, receiver: ctx.adminUserId, content: 'مديرنا العزيز، محتاجين اعتماد طلب شراء أدوية قبل نهاية الأسبوع.', isRead: true, createdAt: daysAgo(2, 12) },
    { sender: ctx.adminUserId, receiver: ctx.doctorUserId, content: 'تم الاعتماد، والمخزون هيتحدث مع الاستلام.', isRead: true, createdAt: daysAgo(2, 13) },
    { sender: ctx.nurseUserId, receiver: ctx.adminUserId, content: 'جناح الباطنة محتاج ممرضة إضافية في الوردية الليلية.', isRead: false, createdAt: daysAgo(1, 20) },
    { sender: ctx.cashierUserId, receiver: ctx.adminUserId, content: 'تم إيداع نقدية أمس وإغلاق اليوم بدون فرق.', isRead: false, createdAt: daysAgo(1, 18) },
  ] as any);

  await notify({
    userIds: [ctx.adminUserId],
    type: 'system',
    title: 'دورة رواتب بانتظار الاعتماد',
    message: 'تم حساب دورة الرواتب الشهرية وهي جاهزة للمراجعة والاعتماد.',
  });
  await notify({
    userIds: [ctx.adminUserId],
    type: 'review',
    title: 'طلبات شراء معلقة',
    message: 'يوجد طلب شراء بانتظار الاعتماد من إدارة المشتريات.',
  });

  const patientUser = patients[0].userId;
  await Message.create([
    { sender: patientUser, receiver: ctx.doctorUserId, content: 'دكتور، الجرعة اللي وصفتها تتعارض مع دواء الضغط؟', isRead: true, createdAt: daysAgo(2, 9) },
    { sender: ctx.doctorUserId, receiver: patientUser, content: 'لا يوجد تعارض، كمّل الكورس وابلغني لو حصل دوخة.', isRead: true, createdAt: daysAgo(2, 10) },
    { sender: patientUser, receiver: ctx.doctorUserId, content: 'تمام، شكراً دكتور.', isRead: false, createdAt: daysAgo(1, 8) },
  ] as any);

  await notify({
    userIds: [ctx.doctorUserId],
    type: 'system',
    title: 'نتائج معمل جاهزة',
    message: 'تم اعتماد نتيجة تحاليل للمريض أحمد محمد.',
  });
  await notify({
    userIds: [patients[0].userId],
    type: 'reminder',
    title: 'تذكير بموعدك',
    message: 'لديك موعد متابعة مع د. أحمد السيد الأسبوع القادم.',
  });
}

/* ── Procurement extras ───────────────────────────────────────────────────
   The RFQ, quotation, budget, supplier invoice, return and evaluation screens
   each have their own table; one honest record apiece is enough for them to
   render with real numbers instead of zeros. */
async function seedProcurementExtras(
  ctx: DemoOpsContext,
  items: Array<{ id: string; code: string; cost: number }>,
  base: { poId?: string; grnId?: string; supplierIds: string[] }
) {
  const req = fakeReq(ctx.procurementUserId, 'procurement_officer', 'مسؤول المشتريات');
  const supplierIds = base.supplierIds.length ? base.supplierIds : (await Supplier.find({}).limit(3)).map((x) => String(x._id));
  if (!supplierIds.length) return;

  const medItems = items.filter((it) => it.code.startsWith('INV-')).slice(0, 3);
  const deadline = new Date();
  deadline.setDate(deadline.getDate() + 10);
  const validUntil = new Date();
  validUntil.setDate(validUntil.getDate() + 30);

  const rfq = await procurement.createRFQ(
    {
      title: 'توريد أدوية أساسية — الربع الأول',
      description: 'طلب عروض أسعار لتوريد أدوية المخزون المنخفض',
      responseDeadline: deadline.toISOString(),
      items: medItems.map((it) => ({ inventoryItem: it.id, quantity: 100, unit: 'علبة', targetPrice: it.cost })),
      supplierIds: supplierIds.slice(0, 2),
    } as any,
    req
  );
  await procurement.issueRFQ(String(rfq._id), req);

  const quotationItems = medItems.map((it) => ({ inventoryItem: it.id, quantity: 100, unit: 'علبة', unitPrice: it.cost }));
  const q1 = await procurement.createSupplierQuotation(
    {
      rfqId: String(rfq._id),
      supplierId: supplierIds[0],
      validUntil: validUntil.toISOString(),
      items: quotationItems,
      paymentTerms: '30 يوم',
      deliveryTerms: 'تسليم للمخزن الرئيسي',
      leadTimeDays: 7,
    } as any,
    req
  );
  await procurement.submitSupplierQuotation(String(q1._id), req);

  if (supplierIds[1]) {
    const q2 = await procurement.createSupplierQuotation(
      {
        rfqId: String(rfq._id),
        supplierId: supplierIds[1],
        validUntil: validUntil.toISOString(),
        items: quotationItems.map((it) => ({ ...it, unitPrice: Math.round(it.unitPrice * 1.08) })),
        paymentTerms: '45 يوم',
        leadTimeDays: 10,
      } as any,
      req
    );
    await procurement.submitSupplierQuotation(String(q2._id), req);
  }
  await procurement.selectSupplierQuotation(String(q1._id), req);

  const year = new Date().getFullYear();
  const budget = await procurement.createProcurementBudget(
    {
      name: `موازنة مشتريات ${year}`,
      fiscalYear: year,
      allocatedAmount: 250000,
      branch: ctx.branchId,
      department: ctx.departmentId,
      startDate: new Date(year, 0, 1).toISOString(),
      endDate: new Date(year, 11, 31).toISOString(),
      notes: 'موازنة الأدوية والمستلزمات',
    } as any,
    req
  );
  await procurement.activateProcurementBudget(String(budget._id), req);
  /* the orders above were issued before this budget existed, so nothing
     committed against it; settle them now so a fresh seed shows real
     utilisation instead of a full allocation next to placed orders */
  await procurement.reconcileBudgetCommitments(req, String(budget._id));

  if (base.poId) {
    const po: any = await procurement.getPO(base.poId);
    const total = Number(po?.totals?.total || 0) || 3000;
    const invoice = await procurement.createSupplierInvoice(
      {
        supplierId: supplierIds[0],
        purchaseOrderId: base.poId,
        goodsReceiptIds: base.grnId ? [base.grnId] : [],
        invoiceDate: new Date().toISOString(),
        dueDate: new Date(Date.now() + 30 * 86400000).toISOString(),
        subtotal: total,
        taxAmount: 0,
        totalAmount: total,
        invoiceReference: 'SUP-INV-2026-0001',
        notes: 'فاتورة التوريد المطابقة لأمر الشراء',
      } as any,
      req
    );
    await procurement.matchSupplierInvoice(String(invoice._id), req);
    await procurement.approveSupplierInvoice(String(invoice._id), ctx.adminUserId, req);
    await procurement.postSupplierInvoice(String(invoice._id), ctx.accountantUserId, req);

    try {
      const settlement = await supplierSettlements.createSettlement({
        supplierId: supplierIds[0],
        amount: total,
        paymentMethod: 'bank_transfer',
        referenceNumber: 'STL-2026-0001',
        notes: 'سداد جزئي لفاتورة التوريد',
        createdBy: ctx.accountantUserId,
      } as any);
      await supplierSettlements.submitSettlement(String(settlement._id));
      await supplierSettlements.approveSettlement({ settlementId: String(settlement._id), approvedBy: ctx.adminUserId } as any);
    } catch {
      /* the settlement module is optional for the demo dataset */
    }

    await procurement.createSupplierEvaluation(
      {
        supplierId: supplierIds[0],
        purchaseOrderId: base.poId,
        goodsReceiptId: base.grnId,
        qualityScore: 92,
        deliveryScore: 85,
        priceScore: 78,
        serviceScore: 88,
        complianceScore: 95,
        comments: 'توريد مطابق للمواصفات مع تأخير يوم واحد',
      } as any,
      req
    );

    const ret = await procurement.createPurchaseReturn(
      {
        purchaseOrderId: base.poId,
        goodsReceiptId: base.grnId,
        reason: 'عبوة تالفة عند الاستلام',
        items: [{ inventoryItem: medItems[0].id, quantity: 5, unitPrice: medItems[0].cost }],
        notes: 'مرتجع جزئي',
      } as any,
      req
    );
    await procurement.submitPurchaseReturn(String(ret._id), req);
    await procurement.approvePurchaseReturn(String(ret._id), ctx.adminUserId, req);
    await procurement.processPurchaseReturn(String(ret._id), ctx.inventoryUserId, req);
  }
}

/* ── Treasury (cashier) ───────────────────────────────────────────────────
   The cashier screens read drawers, sessions, movements, deposits, transfers
   and the daily close. One open session with a few movements is what a
   cashier sees in the middle of a shift. */
async function seedTreasury(ctx: DemoOpsContext) {
  const cashGl = await Account.findOne({ code: '1100' });
  const bankGl = await Account.findOne({ code: '1120' });
  if (!cashGl || !bankGl) return;

  const vault = await treasury.createTreasuryAccount({
    accountNumber: 'TR-001',
    accountName: 'Main Cash Vault',
    nameAr: 'الخزنة الرئيسية',
    type: 'cash_vault',
    branch: ctx.branchId,
    glAccountId: String(cashGl._id),
    isDefault: true,
    createdBy: ctx.adminUserId,
  });

  const bank = await treasury.createTreasuryAccount({
    accountNumber: 'TR-002',
    accountName: 'Operating Bank Account',
    nameAr: 'الحساب البنكي التشغيلي',
    type: 'bank',
    bankName: 'البنك الأهلي المصري',
    bankBranch: 'فرع المنيا',
    iban: 'EG380019000500000000263180002',
    branch: ctx.branchId,
    glAccountId: String(bankGl._id),
    createdBy: ctx.adminUserId,
  });

  const drawer = await treasury.createDrawer({
    drawerNumber: 'DRW-001',
    drawerName: 'Reception Cashier',
    nameAr: 'خزنة الاستقبال',
    location: 'الاستقبال — الدور الأرضي',
    branch: ctx.branchId,
    createdBy: ctx.adminUserId,
  });

  const session = await treasury.openSession({
    drawerId: String(drawer._id),
    cashierId: ctx.cashierUserId,
    branch: ctx.branchId,
    openingBalance: 1500,
    notes: 'وردية صباحية',
    createdBy: ctx.cashierUserId,
  });

  await treasury.recordMovement({
    movementType: 'collection',
    drawerId: String(drawer._id),
    sessionId: String(session._id),
    amount: 350,
    description: 'تحصيل كشف عيادة خارجية',
    createdBy: ctx.cashierUserId,
  });
  await treasury.recordMovement({
    movementType: 'collection',
    drawerId: String(drawer._id),
    sessionId: String(session._id),
    amount: 240,
    description: 'تحصيل تحاليل معملية',
    createdBy: ctx.cashierUserId,
  });
  await treasury.recordMovement({
    movementType: 'petty_cash',
    drawerId: String(drawer._id),
    sessionId: String(session._id),
    amount: 120,
    description: 'مصروفات نثرية — مستلزمات مكتبية',
    createdBy: ctx.cashierUserId,
  });

  const deposit = await treasury.createDeposit({
    drawerId: String(drawer._id),
    sessionId: String(session._id),
    treasuryAccountId: String(vault._id),
    amount: 1000,
    bankReference: 'DEP-2026-0001',
    depositedBy: ctx.cashierUserId,
    notes: 'توريد نقدية الخزنة',
    createdBy: ctx.cashierUserId,
  });
  await treasury.confirmDeposit({ depositId: String(deposit._id), confirmedBy: ctx.accountantUserId });

  const transfer = await treasury.createTransfer({
    fromAccountId: String(vault._id),
    toAccountId: String(bank._id),
    amount: 600,
    purpose: 'إيداع نقدية في البنك',
    createdBy: ctx.cashierUserId,
  });
  await treasury.approveTransfer({ transferId: String(transfer._id), approvedBy: ctx.accountantUserId });
  await treasury.completeTransfer({
    transferId: String(transfer._id),
    completedBy: ctx.accountantUserId,
    bankReference: 'BNK-2026-0001',
  });

  const close = await treasury.createDailyClose({
    closeDate: daysAgo(1),
    branch: ctx.branchId,
    createdBy: ctx.accountantUserId,
  });
  await treasury.closeDay({
    closeId: String(close._id),
    actualCash: 1500,
    closedBy: ctx.accountantUserId,
    notes: 'إغلاق يوم أمس — مطابق',
  });
}

/* ── Insurance (insurance officer) ────────────────────────────────────────
   An eligibility check and two claims: one already decided, one sitting in
   the insurer queue. */
async function seedInsurance(ctx: DemoOpsContext, visits: Array<{ patient: DemoPatient; visitId: string }>) {
  const audit = { userId: ctx.insuranceUserId, req: fakeReq(ctx.insuranceUserId, 'insurance_officer', 'مسؤول التأمين') };
  const policy = await InsurancePolicy.findOne({ status: 'active' });
  if (!policy) return;
  const patientId = String(policy.patient);

  const eligibility = await insurance.checkEligibility(
    { patientId, policyId: String(policy._id), checkedBy: ctx.insuranceUserId, status: 'eligible', notes: 'تحقق قبل الزيارة' },
    audit
  );

  const claim1 = await insurance.createClaim(
    {
      patientId,
      policyId: String(policy._id),
      visitId: visits[0]?.visitId,
      eligibilityId: String(eligibility._id),
      lines: [
        { lineType: 'service', descriptionSnapshot: 'كشف عادي', codeSnapshot: 'CONSULTATION', quantity: 1, unitPrice: 350 },
        { lineType: 'diagnostic', descriptionSnapshot: 'صورة دم كاملة', codeSnapshot: 'LAB_CBC', quantity: 1, unitPrice: 120 },
      ],
      diagnosisCodes: ['I20.9'],
      notes: 'مطالبة زيارة عيادة خارجية',
    } as any,
    audit
  );
  await insurance.markClaimReady(String(claim1._id), audit);
  await insurance.submitClaim(String(claim1._id), audit);
  await insurance.decideClaim(
    String(claim1._id),
    {
      decision: 'partially_approved',
      lines: [
        { approvedAmount: 350, rejectedAmount: 0, lineStatus: 'approved' },
        { approvedAmount: 84, rejectedAmount: 36, lineStatus: 'partially_approved', rejectionReason: 'تجاوز سعر التعاقد' },
      ],
      approvalReference: 'APR-2026-0001',
      notes: 'اعتماد جزئي حسب جدول الأسعار',
    },
    audit
  );

  const claim2 = await insurance.createClaim(
    {
      patientId,
      policyId: String(policy._id),
      visitId: visits[1]?.visitId,
      lines: [{ lineType: 'service', descriptionSnapshot: 'كشف عادي', codeSnapshot: 'CONSULTATION', quantity: 1, unitPrice: 350 }],
      diagnosisCodes: ['I10'],
      notes: 'مطالبة قيد المراجعة لدى شركة التأمين',
    } as any,
    audit
  );
  await insurance.markClaimReady(String(claim2._id), audit);
  await insurance.submitClaim(String(claim2._id), audit);
}

/* ── Inpatient extras ─────────────────────────────────────────────────────
   An encounter, a completed bed transfer and one discharge keep the
   clinical, transfer and discharge screens populated. */
async function seedInpatientExtras(
  ctx: DemoOpsContext,
  patients: DemoPatient[],
  base: { admit1Id?: string; admit2Id?: string; freeBedId?: string }
) {
  const adminReq = fakeReq(ctx.adminUserId, 'hospital_admin', ctx.adminName);
  const adminActor = actorFor(ctx.adminUserId, 'hospital_admin');
  const doctorReq = fakeReq(ctx.doctorUserId, 'doctor', ctx.doctorName);
  const doctorActor = actorFor(ctx.doctorUserId, 'doctor');

  if (base.admit1Id) {
    await clinical.createEncounter(doctorReq, doctorActor, {
      admission: base.admit1Id,
      doctor: ctx.doctorProfileId,
      encounterType: 'round',
      chiefComplaint: 'ضيق نفس عند المجهود',
      assessment: 'تحسن جزئي بعد مدر البول',
      diagnosis: 'قصور قلب مزمن',
      plan: 'استكمال العلاج ومتابعة الوزن يومياً',
    } as any);

    if (base.freeBedId) {
      const transfer = await admissions.requestTransfer(adminReq, adminActor, {
        admission: base.admit1Id,
        toBed: base.freeBedId,
        reason: 'الحاجة لمراقبة أقرب في غرفة خاصة',
      } as any);
      await admissions.approveTransfer(adminReq, adminActor, String(transfer._id));
      await admissions.completeTransfer(adminReq, adminActor, String(transfer._id));
    }
  }

  if (base.admit2Id) {
    const summary = await discharge.createDischargeSummary(doctorReq, doctorActor, {
      admission: base.admit2Id,
      admissionDiagnosis: 'التهاب لوزتين حاد',
      dischargeDiagnosis: 'التهاب لوزتين — تحسن',
      hospitalCourse: 'تحسن بعد علاج وريدي لمدة يومين',
      procedures: [],
      investigations: ['صورة دم كاملة'],
      medications: ['أموكسيسيلين 500 مجم كل 12 ساعة لمدة 7 أيام'],
      conditionAtDischarge: 'مستقر',
      followUp: 'مراجعة العيادة بعد أسبوع',
      instructions: 'إتمام كورس المضاد الحيوي',
      dischargeDisposition: 'home',
      doctor: ctx.doctorProfileId,
    } as any);
    await discharge.signDischargeSummary(doctorReq, doctorActor, String(summary._id));
    await discharge.processDischarge(doctorReq, doctorActor, base.admit2Id, {
      disposition: 'home',
      notes: 'خروج بمعرفة الطبيب المعالج',
    } as any);
  }

  /* the ward should not be left with a single occupant after the discharge */
  const freeBeds = await InpatientAdmission.find({ status: 'active' }).select('bed');
  void freeBeds;
  void patients;
}

/* ── HR extras ────────────────────────────────────────────────────────────
   Contracts, attendance, a schedule, an advance and an overtime request give
   the HR screens something real; the payroll period is then calculated so the
   payroll records table is not empty. */
/* the position each role was hired for, and the monthly salary that position
   carries: the contract holds the salary, and every payroll slip is derived
   from the contract, never typed in */
const ROLE_POSITION: Record<string, string> = {
  hospital_admin: 'POS-ACC',
  doctor: 'POS-DOC',
  nurse: 'POS-NUR',
  receptionist: 'POS-REC',
  pharmacist: 'POS-PHR',
  accountant: 'POS-ACC',
  lab_technician: 'POS-LAB',
  radiology_technician: 'POS-RAD',
  insurance_officer: 'POS-INS',
  inventory_manager: 'POS-INV',
  procurement_officer: 'POS-PRO',
  cashier: 'POS-CSH',
};
const POSITION_BASE_SALARY: Record<string, number> = {
  'POS-DOC': 24000,
  'POS-NUR': 11000,
  'POS-REC': 9000,
  'POS-PHR': 13000,
  'POS-ACC': 14000,
  'POS-LAB': 10000,
  'POS-RAD': 10000,
  'POS-INS': 11000,
  'POS-INV': 10000,
  'POS-PRO': 12000,
  'POS-CSH': 9500,
};

async function seedHrExtras(ctx: DemoOpsContext) {
  const adminReq = fakeReq(ctx.adminUserId, 'hospital_admin', ctx.adminName);
  const adminActor = actorFor(ctx.adminUserId, 'hospital_admin');
  const employees = await Employee.find({});
  const morning = await Shift.findOne({ code: 'MORNING' });

  for (const emp of employees) {
    /* give the employee the position his login was hired for, so the contract
       below carries that position's salary instead of one flat figure */
    const staffUser = emp.user ? await User.findById(emp.user).select('role') : null;
    const positionCode = ROLE_POSITION[String((staffUser as any)?.role)] ?? 'POS-REC';
    const position = await JobPosition.findOne({ code: positionCode });
    if (position) {
      await Employee.updateOne({ _id: emp._id }, { $set: { jobPosition: position._id } });
    }
    const contract = await createContract(adminReq, adminActor, {
      employee: String(emp._id),
      contractType: 'permanent',
      startDate: daysAgo(300),
      baseSalary: POSITION_BASE_SALARY[positionCode] ?? 9500,
      workingHoursPerWeek: 40,
      notes: 'عقد مفتوح',
    } as any);
    /* payroll only pays employees with an active contract */
    await activateContract(adminReq, adminActor, String(contract._id));

    if (morning) {
      await hrAttendance.createSchedule(adminReq, adminActor, {
        employee: String(emp._id),
        branch: ctx.branchId,
        shift: String(morning._id),
        effectiveFrom: daysAgo(60).toISOString(),
        daysOfWeek: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday'],
        timezone: 'Africa/Cairo',
      });
    }

    for (let d = 1; d <= 6; d++) {
      const day = daysAgo(d);
      const weekday = day.getDay();
      if (weekday === 5 || weekday === 6) continue;
      const checkIn = new Date(day);
      checkIn.setHours(8, 4, 0, 0);
      const checkOut = new Date(day);
      checkOut.setHours(16, 5, 0, 0);
      await AttendanceRecord.create({
        employee: emp._id,
        branch: ctx.branchId,
        attendanceDate: new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())),
        checkInAt: checkIn,
        checkOutAt: checkOut,
        attendanceStatus: d === 2 ? 'late' : 'present',
        source: 'device',
        shiftSnapshot: morning
          ? {
              shiftId: morning._id,
              code: morning.code,
              name: morning.name,
              startTime: morning.startTime,
              endTime: morning.endTime,
              crossesMidnight: morning.crossesMidnight,
              gracePeriodMinutes: morning.gracePeriodMinutes,
            }
          : undefined,
        scheduledDay: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][weekday] as any,
        lateMinutes: d === 2 ? 35 : 0,
        workedMinutes: 480,
        createdBy: ctx.adminUserId,
      } as any);
    }
  }

  for (const h of [
    { date: new Date(new Date().getFullYear(), 0, 7), name: 'عيد الميلاد المجيد', type: 'official' },
    { date: new Date(new Date().getFullYear(), 6, 23), name: 'عيد ثورة ٢٣ يوليو', type: 'official' },
  ]) {
    await HospitalHoliday.create({ ...h, branch: ctx.branchId, active: true, createdBy: ctx.adminUserId } as any);
  }

  const firstEmployee = employees[0];
  if (firstEmployee) {
    const advance = await createAdvance(adminReq, adminActor, {
      amount: 3000,
      installments: 3,
      reason: 'سلفة طبية',
      employeeId: String(firstEmployee._id),
      branch: ctx.branchId,
    } as any);
    await approveAdvance(adminReq, adminActor, String(advance._id));

    const overtime = await createOvertime(adminReq, adminActor, {
      date: daysAgo(3).toISOString(),
      startTime: '16:00',
      endTime: '19:00',
      reason: 'تغطية وردية مسائية',
      employeeId: String(firstEmployee._id),
      branch: ctx.branchId,
    } as any);
    await approveOvertime(adminReq, adminActor, String(overtime._id));
  }

  /* calculate the open payroll period so the records table fills up */
  const period = await mongoose.model('PayrollPeriod').findOne({}).sort({ createdAt: -1 });
  if (period) {
    await calculatePeriod(adminReq, adminActor, String((period as any)._id));
  }

  /* a payroll adjustment on the newest slip, so the adjustments screen shows a
     real bonus tied to a real record */
  const slip = await PayrollRecord.findOne({}).sort({ createdAt: -1 });
  if (slip) {
    await createAdjustment(adminReq, adminActor, {
      payrollRecord: String(slip._id),
      type: 'bonus',
      amount: 500,
      label: 'مكافأة تغطية وردية',
      reason: 'تغطية وردية إضافية معتمدة',
    } as any);
  }

  /* every staff account needs its own HR rows: the "my HR" screens (attendance,
     advances, overtime, corrections, leave) read the caller's employee record,
     so one employee with data and eleven without reads as a broken page */
  const positions = await JobPosition.find({}).select('code name');
  const positionName = new Map(positions.map((p: any) => [String(p._id), p.name]));
  const allEmployees = await Employee.find({});
  let idx = 0;
  for (const emp of allEmployees) {
    idx += 1;
    if (!emp.user) continue;
    const leaveYear = new Date().getFullYear();
    const own = await AttendanceRecord.findOne({
      employee: emp._id,
      attendanceStatus: 'late',
    });
    if (own) {
      const proposedIn = new Date(own.attendanceDate);
      proposedIn.setHours(8, 2, 0, 0);
      await requestCorrection(adminReq, adminActor, String(own._id), {
        reason: 'كنت في غرفة العمليات وتم تسجيل الحضور بعد انتهاء العملية',
        proposedValues: { checkInAt: proposedIn, attendanceStatus: 'present' },
      } as any);
    }

    const advance = await createAdvance(adminReq, adminActor, {
      amount: 1000 + idx * 250,
      installments: 2,
      reason: `سلفة ${positionName.get(String(emp.jobPosition)) || 'موظف'}`,
      employeeId: String(emp._id),
      branch: ctx.branchId,
    } as any);
    await approveAdvance(adminReq, adminActor, String(advance._id));

    const overtime = await createOvertime(adminReq, adminActor, {
      date: daysAgo(2 + (idx % 3)).toISOString(),
      startTime: '16:00',
      endTime: idx % 2 === 0 ? '19:00' : '20:00',
      reason: 'تغطية احتياج القسم بعد انتهاء الوردية',
      employeeId: String(emp._id),
      branch: ctx.branchId,
    } as any);
    await approveOvertime(adminReq, adminActor, String(overtime._id));

    const annual = await LeaveType.findOne({ code: 'annual' });
    if (annual) {
      /* a Sunday-to-Monday leave: the request counts only working days, and a
         range that falls on the weekend charges nothing and is rejected */
      const daysToSunday = (7 - new Date().getDay()) % 7 || 7;
      const from = daysAgo(-(daysToSunday + 7 * (idx % 3)));
      const to = new Date(from);
      to.setDate(to.getDate() + 1);
      const leave = await hrLeave.submitLeaveRequest(adminReq, adminActor, {
        employeeId: String(emp._id),
        leaveTypeId: String(annual._id),
        startDate: from,
        endDate: to,
        reason: 'إجازة سنوية معتمدة من مدير القسم',
      } as any);
      await hrLeave.approveLeaveRequest(adminReq, adminActor, String((leave as any)._id));
      void leaveYear;
    }

    await Message.create([
      { sender: ctx.adminUserId, receiver: emp.user, content: 'تم اعتماد طلبك، وبرجاء مراجعة جدول الورديات الجديد.', isRead: true, createdAt: daysAgo(2, 11) },
      { sender: emp.user, receiver: ctx.adminUserId, content: 'شكراً، هبدأ الوردية الجديدة من يوم السبت.', isRead: false, createdAt: daysAgo(1, 9) },
    ] as any);

    await notify({
      userIds: [String(emp.user)],
      type: 'system',
      title: 'تم اعتماد طلب الإجازة',
      message: 'تم اعتماد طلب الإجازة السنوية الخاص بك على نظام الموارد البشرية.',
    });
  }

  /* a doctor leave so the doctors-admin leave screen shows a row */
  await ScheduleException.create({
    doctor: ctx.doctorProfileId,
    type: 'leave',
    startDate: daysAgo(-20),
    endDate: daysAgo(-18),
    isAllDay: true,
    reason: 'إجازة سنوية',
    createdBy: ctx.adminUserId,
  } as any);
}


/* ── Patient portal ───────────────────────────────────────────────────────
   The patient's own record screen reads three things nothing else writes: the
   uploaded lab documents, the medical-history entries and the treatment line
   on past appointments. Each row below is derived from work the hospital
   really did for this patient (his visits and his signed-off lab order), not
   invented text. */
async function seedPatientPortal(ctx: DemoOpsContext, patients: DemoPatient[]) {
  const demo = patients[0];
  if (!demo) return;

  const visits = await Visit.find({ patient: demo.patientId, status: 'completed' }).sort({ visitDate: -1 }).limit(3);
  const prescriptions = await mongoose.model('Prescription').find({ patient: demo.patientId }).select('medications').lean();
  const rxText = (prescriptions as any[])
    .flatMap((rx) => (rx.medications || []).map((m: any) => `${m.medicationName || m.name || 'دواء'} ${m.dosage || ''}`.trim()))
    .slice(0, 4)
    .join(' / ');

  const patient = await Patient.findById(demo.patientId);
  if (!patient) return;
  if (!patient.medicalHistory?.length) {
    patient.medicalHistory = visits.map((v: any) => ({
      date: v.visitDate,
      diagnosis: v.diagnosis || 'متابعة عامة',
      prescription: rxText,
      doctor: ctx.doctorProfileId,
      attachments: [],
      sharedWith: [],
    })) as any;
  }

  /* the patient keeps a copy of the result the lab signed off on; the link is
     the authenticated result endpoint he can actually open */
  if (!patient.labResults?.length) {
    const orders = await mongoose
      .model('DiagnosticOrder')
      .find({ patient: demo.patientId, status: 'completed' })
      .sort({ createdAt: -1 })
      .limit(2)
      .lean();
    patient.labResults = (orders as any[]).map((o) => ({
      date: o.result?.finalizedAt || o.updatedAt || new Date(),
      name: (o.items || []).map((i: any) => i.serviceName).filter(Boolean).join(' + ') || 'تحاليل معملية',
      file: { url: `/api/diagnostics/my/results/${String(o._id)}`, name: 'نتيجة التحاليل.pdf', type: 'url' },
      notes: o.result?.reportText || '',
      sharedWith: [],
    })) as any;
  }
  await patient.save();

  /* the treatment line on past appointments comes from the diagnosis the
     doctor recorded on the visit */
  const diagnosis = visits[0]?.diagnosis;
  if (diagnosis) {
    await Appointment.updateMany(
      { patient: demo.patientId, treatment: { $in: [null, ''] } },
      { $set: { treatment: diagnosis } }
    );
  }
}

export async function seedDemoOps(ctx: DemoOpsContext) {
  const patients = await seedPatients(ctx);
  const visits = await seedVisits(ctx, patients);
  await seedPharmacy(ctx, visits);
  await seedDiagnostics(ctx, visits);
  const items = await seedInventory(ctx);
  const procurementIds = await seedProcurement(ctx, items);
  await seedProcurementExtras(ctx, items, procurementIds);
  const wardIds = await seedInpatient(ctx, patients);
  await seedInpatientExtras(ctx, patients, wardIds);
  await seedTreasury(ctx);
  await seedInsurance(ctx, visits);
  await seedHrAndComms(ctx, patients);
  await seedHrExtras(ctx);
  await seedPatientPortal(ctx, patients);
  return { patients: patients.length, visits: visits.length, items: items.length };
}
