/**
 * ERP Migration Script (idempotent — safe to run repeatedly)
 * ----------------------------------------------------------
 *  1. Ensures the HospitalSettings singleton exists.
 *  2. Bootstraps a super_admin from env (SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD).
 *  3. Matches doctor specialties into Specialty documents.
 *  4. Converts embedded doctor.workingHours templates into DoctorSchedule
 *     documents (only when none exists for that doctor).
 *  6. Backfills MRNs for existing patients.
 *  7. Backfills FinancialTransaction revenue rows for completed appointments
 *     with an amount (idempotent via unique sparse index).
 *  7. Converts prescriptions to the Phase 6 status lifecycle:
 *     isCancelled→cancelled else issued; items gain quantity/remainingQuantity;
 *     exact-normalized-name matches link to the Medication catalog (ambiguous
 *     stays free-text with a warning). NEVER mutates clinical text.
 *
 * NEVER deletes or mutates existing medical data destructively.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

import User from './models/User';
import Doctor from './models/Doctor';
import Patient from './models/Patient';
import Specialty from './models/Specialty';
import DoctorSchedule from './models/DoctorSchedule';
import HospitalSettings from './models/HospitalSettings';
import Appointment from './models/Appointment';
import FinancialTransaction from './models/FinancialTransaction';
import Branch from './models/Branch';

const VALID_DAYS = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

async function migrateSettings() {
  await HospitalSettings.getSingleton();
  console.log('✅ [settings] إعدادات المستشفى جاهزة');
}

async function bootstrapSuperAdmin() {
  const email = process.env.SUPER_ADMIN_EMAIL || process.env.ADMIN_EMAIL;
  const password = process.env.SUPER_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn('⚠️  [super_admin] SUPER_ADMIN_EMAIL/SUPER_ADMIN_PASSWORD غير محددين — تخطي');
    return;
  }
  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role !== 'super_admin') {
      existing.role = 'super_admin';
      await existing.save();
      console.log(`✅ [super_admin] تم ترقية ${email} إلى super_admin`);
    } else {
      console.log('ℹ️  [super_admin] موجود مسبقاً');
    }
    return;
  }
  await User.create({
    name: process.env.SUPER_ADMIN_NAME || 'المدير الأعلى',
    email,
    password,
    role: 'super_admin',
    isVerified: true,
    isActive: true,
  });
  console.log(`✅ [super_admin] تم إنشاء ${email}`);
}

async function ensureDefaultBranch() {
  const count = await Branch.countDocuments();
  if (count === 0) {
    await Branch.create({ name: 'الفرع الرئيسي', nameEn: 'Main Branch', isActive: true });
    console.log('✅ [branch] تم إنشاء الفرع الرئيسي');
  }
}

async function migrateSpecialties() {
  const specialtyStrings = await Doctor.distinct('specialty');
  let created = 0;
  for (const raw of specialtyStrings) {
    if (!raw) continue;
    const name = String(raw).trim();
    if (!name) continue;
    const existing = await Specialty.findOne({
      $or: [{ name }, { nameEn: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }],
    });
    if (!existing) {
      await Specialty.create({ name, isActive: true });
      created++;
    }
  }
  console.log(`✅ [specialties] ${created} تخصص جديد أُضيف (${await Specialty.countDocuments()} إجمالي)`);

  // Link doctors to specialty refs + departments where possible
  const specialties = await Specialty.find();
  const doctors = await Doctor.find({ $or: [{ specialtyRef: null }, { specialtyRef: { $exists: false } }] });
  let linked = 0;
  for (const doc of doctors) {
    if (!doc.specialty) continue;
    const match = specialties.find((s) => s.name === String(doc.specialty).trim());
    if (match) {
      doc.specialtyRef = match._id as any;
      linked++;
      // Ensure specialty counters stay sane
      match.doctorsCount = (match.doctorsCount || 0) + 1;
      await match.save();
    }
    await doc.save();
  }
  console.log(`✅ [specialties] تم ربط ${linked} طبيب بتخصصه`);
}

async function migrateSchedules() {
  const doctors = await Doctor.find().select('_id slotDuration');
  let created = 0;

  for (const doctor of doctors) {
    const existingSchedule = await DoctorSchedule.findOne({ doctor: doctor._id });
    if (existingSchedule) continue;

    /* Build days in the REAL DoctorSchedule schema shape:
       { day, isWorking, periods: [{start,end}], breaks: [{start,end}] }
       Legacy workingHours no longer exist on the schema — read the raw
       document via the native collection when present. */
    const raw = ((await mongoose.connection.db?.collection('doctors').findOne(
      { _id: doctor._id },
      { projection: { workingHours: 1 } }
    ) as any) || {});
    const legacyHours: any[] = raw.workingHours || [];

    const days: any[] = [];
    let droppedBlockedSlots = 0;

    if (legacyHours.length > 0) {
      for (const dayName of VALID_DAYS) {
        const legacy = legacyHours.find(
          (w: any) => w.day?.toLowerCase() === dayName
        );
        if (legacy?.blockedSlots?.length) droppedBlockedSlots += legacy.blockedSlots.length;
        days.push({
          day: dayName,
          isWorking: !!legacy?.isAvailable,
          periods:
            legacy?.isAvailable && legacy.startTime && legacy.endTime
              ? [{ start: legacy.startTime, end: legacy.endTime }]
              : [],
          breaks: [],
        });
      }
    } else {
      // Sensible default template so reception can start booking immediately.
      for (const dayName of VALID_DAYS) {
        days.push({
          day: dayName,
          isWorking: dayName !== 'friday',
          periods: dayName !== 'friday' ? [{ start: '09:00', end: '17:00' }] : [],
          breaks: [],
        });
      }
    }

    await DoctorSchedule.create({
      doctor: doctor._id,
      days,
      slotDuration: (doctor as any).slotDuration || 30,
      isActive: true,
    });
    created++;
    if (droppedBlockedSlots > 0) {
      console.warn(
        `⚠️  [schedules] د. ${doctor._id}: ${droppedBlockedSlots} فترة محجوبة قديمة لم تُرحّل`
      );
    }
  }

  console.log(`✅ [schedules] تم إنشاء ${created} جدول دوام من البيانات القديمة`);
}

async function backfillMrns() {
  const year = new Date().getFullYear();
  let counter = await Patient.countDocuments();
  const patients = await Patient.find({ mrn: { $exists: false } }).sort({ createdAt: 1 });
  let issued = 0;
  for (const p of patients) {
    let attempts = 0;
    while (attempts < 5) {
      counter++;
      p.mrn = `MRN-${year}-${String(counter).padStart(6, '0')}`;
      try {
        await p.save();
        issued++;
        break;
      } catch (e: any) {
        if (e?.code === 11000 && e?.keyValue?.mrn === p.mrn) {
          // MRN collision (patients deleted historically / concurrent run) — bump and retry
          attempts++;
          continue;
        }
        throw e;
      }
    }
    if (attempts >= 5) {
      console.warn(`⚠️  [mrn] تعذر إصدار رقم ملف فريد للمريض ${p._id}`);
    }
  }
  if (issued > 0) {
    console.log(`✅ [mrn] تم إصدار رقم ملف لـ ${issued} مريض`);
  } else {
    console.log('ℹ️  [mrn] جميع المرضى لديهم أرقام ملفات');
  }
}

async function backfillRevenueTransactions() {
  /* Pre-fetch appointment ids that already have a ledger row → skip them cheaply.
     Paginate by _id cursor so datasets larger than any single limit() are covered. */
  const existingIds = new Set<string>(
    (await FinancialTransaction.find({ appointment: { $ne: null } }).distinct('appointment')).map((id: any) =>
      String(id)
    )
  );

  let created = 0;
  let lastId: any = null;
  const BATCH_SIZE = 1000;

  for (;;) {
    const query: any = { status: 'completed', amount: { $gt: 0 } };
    if (lastId) query._id = { $gt: lastId };

    const batch = await Appointment.find(query)
      .sort({ _id: 1 })
      .limit(BATCH_SIZE)
      .populate('department')
      .populate({ path: 'doctor', select: 'specialtyRef department' });

    if (batch.length === 0) break;
    lastId = batch[batch.length - 1]._id;

    for (const apt of batch) {
      if (existingIds.has(String(apt._id))) continue;
      try {
        await FinancialTransaction.create({
          type: 'revenue',
          amount: apt.amount,
          source: ['online'].includes((apt as any).source) ? 'appointment' : 'appointment',
          appointment: apt._id,
          doctor: (apt.doctor as any)?._id,
          department: (apt.doctor as any)?.department,
          specialty: (apt.doctor as any)?.specialtyRef,
          branch: (apt as any).branch,
          transactionDate: apt.date || apt.updatedAt || new Date(),
          description: `إيراد كشف — ${(apt as any).reason || ''}`.trim(),
        });
        created++;
      } catch (e: any) {
        if (e?.code === 11000) continue; // unique sparse index — already migrated by a concurrent run
        throw e;
      }
    }
  }
  console.log(`✅ [finance] تم إنشاء ${created} سجل إيراد تاريخي`);
}

/* Repairs the visits.appointment_1 index: legacy databases carry a plain
   (non-unique) version created before the schema was made canonical.
   Dropping it lets Mongoose rebuild the UNIQUE SPARSE constraint that
   enforces one documented visit per appointment. Idempotent. */
/**
 * Phase 6: legacy prescription → status lifecycle conversion.
 * Idempotent: only touches docs missing `status` (or items missing `quantity`).
 * Free-text medication names link to the catalog ONLY on an exact normalized
 * single match; anything ambiguous keeps its free text and is counted as a
 * warning — clinical text is never rewritten.
 */
async function migratePrescriptionsToStatusLifecycle(): Promise<void> {
  const Medication = (await import('./models/Medication')).default;

  const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

  /* Catalog lookup map built once */
  const meds = await Medication.find({}).select('code genericName brandName strength dosageForm route active').lean();
  const byGeneric = new Map<string, any[]>();
  const byBrand = new Map<string, any[]>();
  for (const m of meds) {
    const g = normalize(String((m as any).genericName || ''));
    if (g) {
      if (!byGeneric.has(g)) byGeneric.set(g, []);
      byGeneric.get(g)!.push(m);
    }
    const b = normalize(String((m as any).brandName || ''));
    if (b) {
      if (!byBrand.has(b)) byBrand.set(b, []);
      byBrand.get(b)!.push(m);
    }
  }

  const legacyQuery = {
    $or: [
      { status: { $exists: false } },
      { 'items.quantity': { $exists: false } },
      { 'items.remainingQuantity': { $exists: false } },
    ],
  };
  /* RAW collection access — mongoose hydration applies schema defaults
     (status='draft', quantity=1, remaining=0), which would silently mask
     exactly the missing fields this migration must detect and backfill */
  const col = mongoose.connection.db!.collection('prescriptions');
  const legacyDocs = await col.find(legacyQuery).toArray();
  let converted = 0;
  let linkedItems = 0;
  let ambiguousItems = 0;

  for (const rx of legacyDocs) {
    const wasCancelled = rx.isCancelled === true;
    const hadStatus = rx.status !== undefined && rx.status !== null;
    const status = hadStatus ? String(rx.status) : wasCancelled ? 'cancelled' : 'issued';

    /* Backfill counters + catalog linkage per item */
    const items = ((rx.items as any[]) || []).map((it) => {
      const next: Record<string, unknown> = { ...it };
      const q = typeof it.quantity === 'number' && Number.isFinite(it.quantity) ? it.quantity : 1;
      next.quantity = q;
      next.remainingQuantity =
        typeof it.remainingQuantity === 'number' && Number.isFinite(it.remainingQuantity)
          ? it.remainingQuantity
          : wasCancelled || status === 'cancelled'
            ? 0
            : q;

      if (!next.medicationId && typeof it.medication === 'string' && it.medication.trim()) {
        const key = normalize(it.medication);
        const genericHits = byGeneric.get(key) || [];
        const brandHits = byBrand.get(key) || [];
        const hits = [...genericHits, ...brandHits].filter(
          (m, i, arr) => arr.findIndex((x) => String(x._id) === String(m._id)) === i
        );
        if (hits.length === 1 && hits[0].active !== false) {
          const med: any = hits[0];
          next.medicationId = med._id;
          next.snapshot = {
            code: med.code,
            genericName: med.genericName,
            brandName: med.brandName || undefined,
            strength: med.strength || undefined,
            dosageForm: med.dosageForm,
            route: med.route,
          };
          linkedItems += 1;
        } else if (hits.length > 1) {
          ambiguousItems += 1; // keep free text, warn
        }
      }
      return next;
    });

    const setClause: Record<string, unknown> = { items };
    if (!hadStatus) {
      setClause.status = status;
      if (!wasCancelled && !rx.issuedAt) setClause.issuedAt = rx.createdAt;
    }

    await col.updateOne({ _id: rx._id }, { $set: setClause });
    converted += 1;
  }

  console.log(`✅ [prescriptions] ترحيل دورة حياة الوصفات: ${converted} وصفة، ${linkedItems} صنف مرتبط بالدليل، ${ambiguousItems} صنف غامض (أُبقي كنص حر)`);
}

async function repairVisitIndex() {  const indexes = await mongoose.connection.db!.command({ listIndexes: 'visits' });
  const existing = (indexes.cursor.firstBatch as Array<{ name: string; unique?: boolean }>).
    find((i) => i.name === 'appointment_1');
  if (existing && !existing.unique) {
    await mongoose.connection.db!.collection('visits').dropIndex('appointment_1');
    const Visit = (await import('./models/Visit')).default;
    await Visit.syncIndexes();
    console.log('✅ [visits-index] appointment_1 rebuilt as UNIQUE SPARSE');
  } else if (existing) {
    console.log('ℹ️  [visits-index] appointment_1 is already UNIQUE — nothing to do');
  } else {
    const Visit = (await import('./models/Visit')).default;
    await Visit.syncIndexes();
    console.log('✅ [visits-index] appointment_1 created');
  }
}

async function run() {
  try {
    await mongoose.connect(process.env.MONGODB_URI || '');
    console.log('📦 متصل بقاعدة البيانات\n');

    await ensureAllIndexes();
    await repairVisitIndex();
    await migrateSettings();
    await bootstrapSuperAdmin();
    await ensureDefaultBranch();
    await migrateSpecialties();
    await migrateSchedules();
    await backfillMrns();
    await backfillRevenueTransactions();
    await migratePrescriptionsToStatusLifecycle();

    console.log('\n🎉 اكتملت الترحيل بنجاح');
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('❌ فشل الترحيل:', error);
    await mongoose.disconnect();
    process.exit(1);
  }
}

/**
 * Rebuilds every schema-defined index (compound, unique, partial).
 * Self-heals databases that were regenerated by test scripts —
 * autoIndex only fires in processes that use the models, and manual
 * indexes from earlier migrations can vanish after a DB drop.
 */
async function ensureAllIndexes(): Promise<void> {
  /* Import the full model surface so every schema is registered */
  await import('./models/Visit');
  await import('./models/Invoice');
  await import('./models/Payment');
  await import('./models/Service');
  await import('./models/Counter');
  await import('./models/Message');
  await import('./models/AuditLog');
  await import('./models/Department');
  await import('./models/Employee');
  await import('./models/Notification');
  await import('./models/Medication');
  await import('./models/Prescription');
  await import('./models/Dispensing');

  const models = mongoose.models;
  let created = 0;
  for (const name of Object.keys(models)) {
    const diff = await models[name].syncIndexes();
    const count = Object.keys(diff || {}).length;
    if (count > 0) {
      console.log(`   🔧 ${name}: تم إنشاء/تحديث ${count} فهرس`);
      created += count;
    }
  }
  console.log(created > 0 ? `✅ مزامنة الفهارس اكتملت (${created} تغيير)` : '✅ الفهارس كلها محدثة');
}

run();
