/**
 * Phase 10 Insurance migration — IDEMPOTENT. Safe to re-run.
 *
 *  A. Create 2 insurance companies (InsuranceCompany.findOneAndUpdate with $setOnInsert)
 *  B. Create 3 plans for each company (6 total)
 *  C. Log what was created / already existed
 *
 * Run:  npx ts-node --transpile-only src/scripts/migrate-insurance.ts
 */
import mongoose from 'mongoose';
import InsuranceCompany from '../models/InsuranceCompany';
import InsurancePlan from '../models/InsurancePlan';

const MONGO_URI =
  process.env.E2E_MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';

const COMPANIES = [
  {
    name: 'التأمين الصحي السعودي',
    code: 'BUPA-SA',
    licenseNumber: 'INS-2024-001',
    contactName: 'خالد العتيبي',
    phone: '+966112345678',
    email: 'info@bupa-sa.test',
    address: 'الرياض، المملكة العربية السعودية',
  },
  {
    name: 'شركة安心 التأمين',
    code: 'ANSHIN-INS',
    licenseNumber: 'INS-2024-002',
    contactName: 'سارة الشمري',
    phone: '+966118765432',
    email: 'info@anshin-ins.test',
    address: 'جدة، المملكة العربية السعودية',
  },
];

const PLANS_PER_COMPANY = [
  {
    suffix: 'BASIC',
    name: 'الخطة الأساسية',
    planType: 'basic' as const,
    coveragePercent: 70,
    annualLimit: 50000,
    visitLimit: 20,
    deductible: 200,
    copay: 50,
  },
  {
    suffix: 'STANDARD',
    name: 'الخطة المعيارية',
    planType: 'standard' as const,
    coveragePercent: 85,
    annualLimit: 100000,
    visitLimit: 40,
    deductible: 100,
    copay: 30,
  },
  {
    suffix: 'PREMIUM',
    name: 'الخطة المميزة',
    planType: 'premium' as const,
    coveragePercent: 95,
    annualLimit: 200000,
    visitLimit: 100,
    deductible: 0,
    copay: 10,
  },
];

async function main() {
  console.log(`[migrate-insurance] connecting to ${MONGO_URI}`);
  await mongoose.connect(MONGO_URI);

  try {
    let companiesCreated = 0;
    let companiesExisted = 0;

    for (const c of COMPANIES) {
      const result = await InsuranceCompany.findOneAndUpdate(
        { code: c.code },
        {
          $setOnInsert: {
            name: c.name,
            code: c.code,
            licenseNumber: c.licenseNumber,
            contactName: c.contactName,
            phone: c.phone,
            email: c.email,
            address: c.address,
            isActive: true,
          },
        },
        { upsert: true, new: true, rawResult: true }
      );

      if ((result as any).lastErrorObject?.upserted) {
        companiesCreated++;
        console.log(`[migrate-insurance] A: company "${c.name}" created (code=${c.code})`);
      } else {
        companiesExisted++;
        console.log(`[migrate-insurance] A: company "${c.name}" already exists (code=${c.code})`);
      }
    }

    /* B: Create plans for each company */
    let plansCreated = 0;
    let plansExisted = 0;

    const companies = await InsuranceCompany.find({ code: { $in: COMPANIES.map((c) => c.code) } }).lean();
    const companyByCode = new Map(companies.map((c) => [c.code, c]));

    for (const companyDef of COMPANIES) {
      const companyDoc = companyByCode.get(companyDef.code);
      if (!companyDoc) {
        console.error(`[migrate-insurance] B: company "${companyDef.code}" not found — skipping plans`);
        continue;
      }

      for (const planDef of PLANS_PER_COMPANY) {
        const planCode = `${companyDef.code}-${planDef.suffix}`;

        const result = await InsurancePlan.findOneAndUpdate(
          { insurer: companyDoc._id, code: planCode },
          {
            $setOnInsert: {
              insurer: companyDoc._id,
              name: planDef.name,
              code: planCode,
              planType: planDef.planType,
              coveragePercent: planDef.coveragePercent,
              annualLimit: planDef.annualLimit,
              visitLimit: planDef.visitLimit,
              deductible: planDef.deductible,
              copay: planDef.copay,
              isActive: true,
            },
          },
          { upsert: true, new: true, rawResult: true }
        );

        if ((result as any).lastErrorObject?.upserted) {
          plansCreated++;
          console.log(`[migrate-insurance] B: plan "${planDef.name}" created (code=${planCode})`);
        } else {
          plansExisted++;
          console.log(`[migrate-insurance] B: plan "${planDef.name}" already exists (code=${planCode})`);
        }
      }
    }

    console.log(`[migrate-insurance] DONE — companies: ${companiesCreated} created / ${companiesExisted} existed | plans: ${plansCreated} created / ${plansExisted} existed`);
    process.exit(0);
  } catch (err) {
    console.error('[migrate-insurance] FAILED:', err);
    process.exit(1);
  }
}

main();
