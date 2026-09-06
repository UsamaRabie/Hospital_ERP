/**
 * Phase 10 Insurance — Demo seed (IDEMPOTENT)
 * =================================================
 * Seeds demo data for insurance module:
 *   1. 2 insurance companies
 *   2. 3 plans (basic 70%, standard 85%, premium 95%)
 *   3. 4 policies for different patients
 *   4. 2 eligibility records
 *   5. 2 sample claims (one draft, one submitted)
 *
 * Uses findOneAndUpdate with $setOnInsert — safe to re-run.
 *
 * Prereqs: local Mongo on :27017/doctors-zone, run migrate-insurance.ts first.
 * Run:  npx ts-node --transpile-only src/scripts/seed-insurance-demo.ts
 */
import mongoose from 'mongoose';
import InsuranceCompany from '../models/InsuranceCompany';
import InsurancePlan from '../models/InsurancePlan';
import InsurancePolicy from '../models/InsurancePolicy';
import InsuranceClaim from '../models/InsuranceClaim';
import Eligibility from '../models/Eligibility';
import Patient from '../models/Patient';
import { nextClaimNumber } from '../services/counterService';

const MONGO_URI =
  process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';

const SEED_TAG = 'INS-SEED';

/* ── helper: idempotent upsert ──────────────────────────────────── */
async function upsertCompany(filter: Record<string, any>, data: Record<string, any>): Promise<{ id: string; created: boolean }> {
  const r = await InsuranceCompany.findOneAndUpdate(
    filter,
    { $setOnInsert: data },
    { upsert: true, new: true, rawResult: true }
  );
  return { id: String(r._id), created: !!(r as any).lastErrorObject?.upserted };
}

async function upsertPlan(filter: Record<string, any>, data: Record<string, any>): Promise<{ id: string; created: boolean }> {
  const r = await InsurancePlan.findOneAndUpdate(
    filter,
    { $setOnInsert: data },
    { upsert: true, new: true, rawResult: true }
  );
  return { id: String(r._id), created: !!(r as any).lastErrorObject?.upserted };
}

async function upsertPolicy(filter: Record<string, any>, data: Record<string, any>): Promise<{ id: string; created: boolean }> {
  const r = await InsurancePolicy.findOneAndUpdate(
    filter,
    { $setOnInsert: data },
    { upsert: true, new: true, rawResult: true }
  );
  return { id: String(r._id), created: !!(r as any).lastErrorObject?.upserted };
}

async function upsertEligibility(filter: Record<string, any>, data: Record<string, any>): Promise<{ id: string; created: boolean }> {
  const r = await Eligibility.findOneAndUpdate(
    filter,
    { $setOnInsert: data },
    { upsert: true, new: true, rawResult: true }
  );
  return { id: String(r._id), created: !!(r as any).lastErrorObject?.upserted };
}

async function upsertClaim(filter: Record<string, any>, data: Record<string, any>): Promise<{ id: string; created: boolean }> {
  const r = await InsuranceClaim.findOneAndUpdate(
    filter,
    { $setOnInsert: data },
    { upsert: true, new: true, rawResult: true }
  );
  return { id: String(r._id), created: !!(r as any).lastErrorObject?.upserted };
}

async function main() {
  console.log(`[seed-insurance] connecting to ${MONGO_URI}`);
  await mongoose.connect(MONGO_URI);

  try {
    /* ── Find existing demo patients ──────────────────────────────── */
    const patients = await Patient.find({}).limit(4).lean();
    if (patients.length < 4) {
      console.warn(`[seed-insurance] WARNING: need at least 4 patients in DB, found ${patients.length}. Policies will reference whatever is available.`);
    }
    const pIds = patients.map((p) => String(p._id));
    while (pIds.length < 4) {
      pIds.push(pIds[pIds.length - 1] || '000000000000000000000000');
    }

    /* ══════════════════════════════════════════════════════════════ */
    /* 1. COMPANIES                                                 */
    /* ══════════════════════════════════════════════════════════════ */
    console.log('▶ 1 — insurance companies');
    const c1 = await upsertCompany(
      { code: 'DEMO-COMP-A' },
      {
        name: 'التأمين الصحي الذهبي',
        code: 'DEMO-COMP-A',
        licenseNumber: 'DEMO-LIC-001',
        contactName: 'عبدالله الدهمش',
        phone: '+966511111111',
        email: 'demo-a@insurance-seed.test',
        address: 'الرياض - حي العليا',
        isActive: true,
      }
    );
    console.log(`   company A: ${c1.created ? 'CREATED' : 'EXISTS'} (${c1.id})`);

    const c2 = await upsertCompany(
      { code: 'DEMO-COMP-B' },
      {
        name: 'شركة الأمان للتأمين',
        code: 'DEMO-COMP-B',
        licenseNumber: 'DEMO-LIC-002',
        contactName: 'نورة القحطاني',
        phone: '+966522222222',
        email: 'demo-b@insurance-seed.test',
        address: 'جدة - حي الروضة',
        isActive: true,
      }
    );
    console.log(`   company B: ${c2.created ? 'CREATED' : 'EXISTS'} (${c2.id})`);

    /* ══════════════════════════════════════════════════════════════ */
    /* 2. PLANS                                                     */
    /* ══════════════════════════════════════════════════════════════ */
    console.log('▶ 2 — insurance plans');
    const planDefs = [
      { suffix: 'BASIC', name: 'الخطة الأساسية', planType: 'basic' as const, coveragePercent: 70, annualLimit: 50000, visitLimit: 20, deductible: 200, copay: 50 },
      { suffix: 'STANDARD', name: 'الخطة المعيارية', planType: 'standard' as const, coveragePercent: 85, annualLimit: 100000, visitLimit: 40, deductible: 100, copay: 30 },
      { suffix: 'PREMIUM', name: 'الخطة المميزة', planType: 'premium' as const, coveragePercent: 95, annualLimit: 200000, visitLimit: 100, deductible: 0, copay: 10 },
    ];

    const planIds: string[] = [];
    for (const pd of planDefs) {
      const plan = await upsertPlan(
        { insurer: c1.id, code: `DEMO-${pd.suffix}` },
        {
          insurer: c1.id,
          name: pd.name,
          code: `DEMO-${pd.suffix}`,
          planType: pd.planType,
          coveragePercent: pd.coveragePercent,
          annualLimit: pd.annualLimit,
          visitLimit: pd.visitLimit,
          deductible: pd.deductible,
          copay: pd.copay,
          isActive: true,
        }
      );
      planIds.push(plan.id);
      console.log(`   plan ${pd.suffix}: ${plan.created ? 'CREATED' : 'EXISTS'} (${plan.id})`);
    }

    /* one plan for company B */
    const planB = await upsertPlan(
      { insurer: c2.id, code: 'DEMO-COMP-B-STD' },
      {
        insurer: c2.id,
        name: 'خطة الأمان المعيارية',
        code: 'DEMO-COMP-B-STD',
        planType: 'standard',
        coveragePercent: 80,
        annualLimit: 80000,
        visitLimit: 30,
        deductible: 150,
        copay: 40,
        isActive: true,
      }
    );
    console.log(`   plan COMP-B-STD: ${planB.created ? 'CREATED' : 'EXISTS'} (${planB.id})`);

    /* ══════════════════════════════════════════════════════════════ */
    /* 3. POLICIES                                                  */
    /* ══════════════════════════════════════════════════════════════ */
    console.log('▶ 3 — policies');
    const now = new Date();
    const oneYear = new Date(now.getTime() + 365 * 86400_000);

    const policyDefs = [
      { patientIdx: 0, planIdx: 0, memberNumber: 'DEMO-MEM-001', holderName: 'أحمد الخطيب', relationship: 'self' as const, coveragePercent: 70 },
      { patientIdx: 1, planIdx: 1, memberNumber: 'DEMO-MEM-002', holderName: 'فاطمة العلي', relationship: 'self' as const, coveragePercent: 85 },
      { patientIdx: 2, planIdx: 2, memberNumber: 'DEMO-MEM-003', holderName: 'محمد السالم', relationship: 'self' as const, coveragePercent: 95 },
      { patientIdx: 3, planIdx: 3, memberNumber: 'DEMO-MEM-004', holderName: 'سارة المنصور', relationship: 'self' as const, coveragePercent: 80 },
    ];

    const policyIds: string[] = [];
    const policyPatients: string[] = [];
    for (const pd of policyDefs) {
      const policy = await upsertPolicy(
        { memberNumber: pd.memberNumber },
        {
          patient: pIds[pd.patientIdx],
          insurer: pd.planIdx < 3 ? c1.id : c2.id,
          plan: planIds[pd.planIdx] || planB.id,
          memberNumber: pd.memberNumber,
          holderName: pd.holderName,
          relationship: pd.relationship,
          effectiveFrom: now,
          effectiveTo: oneYear,
          status: 'active',
          coveragePercent: pd.coveragePercent,
          priority: 1,
        }
      );
      policyIds.push(policy.id);
      policyPatients.push(pIds[pd.patientIdx]);
      console.log(`   policy ${pd.memberNumber}: ${policy.created ? 'CREATED' : 'EXISTS'} (${policy.id})`);
    }

    /* ══════════════════════════════════════════════════════════════ */
    /* 4. ELIGIBILITY RECORDS                                       */
    /* ══════════════════════════════════════════════════════════════ */
    console.log('▶ 4 — eligibility records');

    const elig1 = await upsertEligibility(
      { patient: policyPatients[0], policy: policyIds[0] },
      {
        patient: policyPatients[0],
        policy: policyIds[0],
        checkedBy: new mongoose.Types.ObjectId('000000000000000000000001'),
        status: 'eligible',
        source: 'internal',
        notes: 'أهلي良好 - تحقق دوري',
      }
    );
    console.log(`   eligibility patient-0: ${elig1.created ? 'CREATED' : 'EXISTS'} (${elig1.id})`);

    const elig2 = await upsertEligibility(
      { patient: policyPatients[1], policy: policyIds[1] },
      {
        patient: policyPatients[1],
        policy: policyIds[1],
        checkedBy: new mongoose.Types.ObjectId('000000000000000000000001'),
        status: 'eligible',
        source: 'manual',
        notes: 'أهلي良好 - عند التسجيل',
      }
    );
    console.log(`   eligibility patient-1: ${elig2.created ? 'CREATED' : 'EXISTS'} (${elig2.id})`);

    /* ══════════════════════════════════════════════════════════════ */
    /* 5. SAMPLE CLAIMS                                             */
    /* ══════════════════════════════════════════════════════════════ */
    console.log('▶ 5 — sample claims');

    /* Claim 1: DRAFT */
    const claimNumber1 = await nextClaimNumber();
    const claim1 = await upsertClaim(
      { claimNumber: claimNumber1 },
      {
        claimNumber: claimNumber1,
        patient: policyPatients[0],
        policy: policyIds[0],
        eligibility: elig1.id,
        claimDate: now,
        serviceFrom: now,
        serviceTo: now,
        status: 'draft',
        lines: [
          {
            lineType: 'service',
            descriptionSnapshot: 'استشارة عامة',
            codeSnapshot: 'SVC-001',
            quantity: 1,
            unitPrice: 200,
            grossAmount: 200,
            requestedAmount: 200,
            approvedAmount: 0,
            rejectedAmount: 0,
            patientAmount: 0,
            lineStatus: 'pending',
          },
          {
            lineType: 'medication',
            descriptionSnapshot: 'دواء باراسيتامول 500 ملغ',
            codeSnapshot: 'MED-001',
            quantity: 2,
            unitPrice: 15,
            grossAmount: 30,
            requestedAmount: 30,
            approvedAmount: 0,
            rejectedAmount: 0,
            patientAmount: 0,
            lineStatus: 'pending',
          },
        ],
        totals: {
          totalBilled: 230,
          totalApproved: 0,
          totalRejected: 0,
          patientResponsibility: 0,
          insurerResponsibility: 0,
        },
        diagnosisCodes: ['J06.9'],
        notes: 'مطالبة تجريبية - مسودة',
      }
    );
    console.log(`   claim draft: ${claim1.created ? 'CREATED' : 'EXISTS'} (${claim1.id})`);

    /* Claim 2: SUBMITTED */
    const claimNumber2 = await nextClaimNumber();
    const claim2 = await upsertClaim(
      { claimNumber: claimNumber2 },
      {
        claimNumber: claimNumber2,
        patient: policyPatients[1],
        policy: policyIds[1],
        eligibility: elig2.id,
        claimDate: now,
        serviceFrom: now,
        serviceTo: now,
        status: 'submitted',
        submittedAt: now,
        submittedBy: new mongoose.Types.ObjectId('000000000000000000000001'),
        lines: [
          {
            lineType: 'service',
            descriptionSnapshot: 'استشارة متخصصة',
            codeSnapshot: 'SVC-002',
            quantity: 1,
            unitPrice: 500,
            grossAmount: 500,
            requestedAmount: 500,
            approvedAmount: 0,
            rejectedAmount: 0,
            patientAmount: 0,
            lineStatus: 'pending',
          },
          {
            lineType: 'diagnostic',
            descriptionSnapshot: 'تحاليل مخبرية شاملة',
            codeSnapshot: 'DX-001',
            quantity: 1,
            unitPrice: 150,
            grossAmount: 150,
            requestedAmount: 150,
            approvedAmount: 0,
            rejectedAmount: 0,
            patientAmount: 0,
            lineStatus: 'pending',
          },
          {
            lineType: 'medication',
            descriptionSnapshot: 'أموكسيسيلين 500 ملغ',
            codeSnapshot: 'MED-002',
            quantity: 3,
            unitPrice: 25,
            grossAmount: 75,
            requestedAmount: 75,
            approvedAmount: 0,
            rejectedAmount: 0,
            patientAmount: 0,
            lineStatus: 'pending',
          },
        ],
        totals: {
          totalBilled: 725,
          totalApproved: 0,
          totalRejected: 0,
          patientResponsibility: 0,
          insurerResponsibility: 0,
        },
        diagnosisCodes: ['J06.9', 'R50.9'],
        notes: 'مطالبة مقدمة - بانتظار القرار',
      }
    );
    console.log(`   claim submitted: ${claim2.created ? 'CREATED' : 'EXISTS'} (${claim2.id})`);

    /* ── Summary ── */
    console.log('\n[seed-insurance] DONE');
    console.log(`  Companies: 2 (DEMO-COMP-A, DEMO-COMP-B)`);
    console.log(`  Plans:     4 (3 for comp-A, 1 for comp-B)`);
    console.log(`  Policies:  4 (one per patient)`);
    console.log(`  Eligibility: 2`);
    console.log(`  Claims:    2 (1 draft, 1 submitted)`);
    process.exit(0);
  } catch (err) {
    console.error('[seed-insurance] FAILED:', err);
    process.exit(1);
  }
}

main();
