import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from './models/User';
import Doctor from './models/Doctor';
import Patient from './models/Patient';
import DoctorSchedule from './models/DoctorSchedule';
import Branch from './models/Branch';
import Department from './models/Department';
import Specialty from './models/Specialty';
import HospitalSettings from './models/HospitalSettings';
import Service from './models/Service';
import Medication from './models/Medication';
import Warehouse from './models/Warehouse';
import Account from './models/Account';
import AccountingPeriod from './models/AccountingPeriod';
import InsuranceCompany from './models/InsuranceCompany';
import InsurancePlan from './models/InsurancePlan';
import Employee from './models/Employee';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';

/* Development keeps the well-known password so local testing and the UAT guide
   still work. Production must supply SEED_PASSWORD: the seed creates accounts
   with known passwords, which is a login hole on a real server. */
const DEV_PASSWORD = '123456';
const SEED_PASSWORD = (() => {
  const fromEnv = process.env.SEED_PASSWORD;
  if (fromEnv && fromEnv.length >= 8) return fromEnv;
  if (isProduction) {
    console.error('❌ في الإنتاج يجب تحديد SEED_PASSWORD (8 أحرف على الأقل) قبل تشغيل الـ seed');
    process.exit(1);
  }
  if (fromEnv) {
    console.warn('⚠️  SEED_PASSWORD أقل من 8 أحرف — تم تجاهله في التطوير');
  }
  return DEV_PASSWORD;
})();

const STAFF_ACCOUNTS = [
  { name: 'موظف الاستقبال', email: 'reception@test.com', role: 'receptionist' },
  { name: 'المحاسب', email: 'accountant@test.com', role: 'accountant' },
  { name: 'ممرضة', email: 'nurse@test.com', role: 'nurse' },
  { name: 'صيدلي', email: 'pharmacist@test.com', role: 'pharmacist' },
  { name: 'فني مختبر', email: 'labtech@test.com', role: 'lab_technician' },
  { name: 'فني أشعة', email: 'radiology@test.com', role: 'radiology_technician' },
  { name: 'مسؤول التأمين', email: 'insurance@test.com', role: 'insurance_officer' },
  { name: 'مدير المخزون', email: 'inventory@test.com', role: 'inventory_manager' },
  { name: 'مسؤول المشتريات', email: 'procurement@test.com', role: 'procurement_officer' },
  { name: 'أمين الخزينة', email: 'cashier@test.com', role: 'cashier' },
] as const;

const SYSTEM_ACCOUNTS = [
  { code: '1100', name: 'Cash', nameAr: 'الصندوق', type: 'asset', normalBalance: 'debit' },
  { code: '1120', name: 'Bank', nameAr: 'البنك', type: 'asset', normalBalance: 'debit' },
  { code: '1200', name: 'Accounts Receivable', nameAr: 'الذمم المدينة', type: 'asset', normalBalance: 'debit' },
  { code: '1210', name: 'Insurance Receivable', nameAr: 'مبالغ التأمين المدينة', type: 'asset', normalBalance: 'debit' },
  { code: '1300', name: 'Inventory', nameAr: 'المخزون', type: 'asset', normalBalance: 'debit' },
  { code: '2100', name: 'Accounts Payable', nameAr: 'الذمم الدائنة', type: 'liability', normalBalance: 'credit' },
  { code: '2200', name: 'Tax Payable', nameAr: 'الضرائب المستحقة', type: 'liability', normalBalance: 'credit' },
  { code: '3000', name: 'Equity', nameAr: 'حقوق الملكية', type: 'equity', normalBalance: 'credit' },
  { code: '4100', name: 'Consultation Revenue', nameAr: 'إيراد الاستشارات', type: 'revenue', normalBalance: 'credit' },
  { code: '4200', name: 'Laboratory Revenue', nameAr: 'إيراد المختبر', type: 'revenue', normalBalance: 'credit' },
  { code: '4300', name: 'Radiology Revenue', nameAr: 'إيراد الأشعة', type: 'revenue', normalBalance: 'credit' },
  { code: '4400', name: 'Pharmacy Revenue', nameAr: 'إيراد الصيدلية', type: 'revenue', normalBalance: 'credit' },
  { code: '5100', name: 'Medication Purchases', nameAr: 'مشتريات الأدوية', type: 'expense', normalBalance: 'debit' },
  { code: '5200', name: 'Salaries', nameAr: 'الرواتب', type: 'expense', normalBalance: 'debit' },
  { code: '5300', name: 'Rent', nameAr: 'الإيجار', type: 'expense', normalBalance: 'debit' },
  { code: '5400', name: 'Utilities', nameAr: 'المرافق العامة', type: 'expense', normalBalance: 'debit' },
] as const;

const SERVICES = [
  { code: 'CONSULTATION', name: 'كشف عادي', category: 'consultation', defaultPrice: 350, description: 'استشارة طبية — كشف' },
  { code: 'CONSULTATION_FOLLOWUP', name: 'إعادة كشف', category: 'consultation', defaultPrice: 150, description: 'زيارة متابعة خلال أسبوعين' },
  { code: 'LAB_CBC', name: 'صورة دم كاملة CBC', category: 'lab', defaultPrice: 120 },
  { code: 'XRAY_CHEST', name: 'أشعة صدر', category: 'imaging', defaultPrice: 200 },
  { code: 'ULTRASOUND_ABDOMEN', name: 'سونار بالبطن', category: 'imaging', defaultPrice: 400 },
  { code: 'PROCEDURE_SUTURING', name: 'غيار جروح', category: 'procedure', defaultPrice: 500 },
];

const MEDICATIONS = [
  { code: 'MED-PARA500', genericName: 'باراسيتامول', brandName: 'بانادول', strength: '500mg', dosageForm: 'tablet', route: 'oral', unit: 'قرص', instructions: 'قرص كل 8 ساعات بعد الأكل', requiresPrescription: false },
  { code: 'MED-IBU400', genericName: 'ايبوبروفين', brandName: 'بروفين', strength: '400mg', dosageForm: 'tablet', route: 'oral', unit: 'قرص', instructions: 'قرص كل 12 ساعة بعد الأكل' },
  { code: 'MED-AMOX500', genericName: 'أموكسيسيلين', brandName: 'هيباموكس', strength: '500mg', dosageForm: 'capsule', route: 'oral', unit: 'كبسولة', instructions: 'كبسولة كل 12 ساعة لإتمام الكورس' },
  { code: 'MED-AUG1G', genericName: 'أموكسيسيلين/كلافولانيك', brandName: 'أوجمنتين', strength: '1g', dosageForm: 'tablet', route: 'oral', unit: 'قرص', instructions: 'قرص كل 12 ساعة قبل الأكل' },
  { code: 'MED-OME20', genericName: 'أوميبرازول', brandName: 'نيوميكس', strength: '20mg', dosageForm: 'capsule', route: 'oral', unit: 'كبسولة', instructions: 'كبسولة واحدة قبل الفطور' },
  { code: 'MED-MET500', genericName: 'ميتفورمين', brandName: 'جلوكوفاج', strength: '500mg', dosageForm: 'tablet', route: 'oral', unit: 'قرص', instructions: 'قرص مع الوجبات مرتين يومياً' },
  { code: 'MED-ATOR20', genericName: 'أتورفاستاتين', brandName: 'أتور', strength: '20mg', dosageForm: 'tablet', route: 'oral', unit: 'قرص', instructions: 'قرص واحد بعد العشاء' },
  { code: 'MED-AML5', genericName: 'أملوديبين', brandName: 'أملور', strength: '5mg', dosageForm: 'tablet', route: 'oral', unit: 'قرص', instructions: 'قرص واحد صباحاً' },
  { code: 'MED-SALB-INH', genericName: 'سالبوتامول', brandName: 'فنتولين', strength: '100mcg', dosageForm: 'inhaler', route: 'inhalation', unit: 'بخة', instructions: 'بختان عند اللزوم (حد أقصى 8 مرات يومياً)' },
  { code: 'MED-CTZ10', genericName: 'سيتيريزين', brandName: 'زيرتك', strength: '10mg', dosageForm: 'tablet', route: 'oral', unit: 'قرص', instructions: 'قرص واحد ليلاً' },
  { code: 'MED-DICLO-GEL', genericName: 'ديكلوفيناك جل', brandName: 'فولتارين إمولجيل', strength: '1%', dosageForm: 'gel', route: 'topical', unit: 'تطبيق موضعي', instructions: 'يوضع على المنطقة المصابة 3-4 مرات يومياً' },
  { code: 'MED-ORS', genericName: 'محلول معالجة الجفاف', brandName: 'ريهدريد', dosageForm: 'suspension', route: 'oral', unit: 'كيس', instructions: 'يذوّب كيس في لتر ماء وشرب تدريجي', requiresPrescription: false },
];

const WAREHOUSES = [
  { code: 'WH-001', name: 'Main Warehouse', nameAr: 'المخزن الرئيسي', type: 'main', location: 'الطابق الأرضي' },
  { code: 'WH-002', name: 'Pharmacy', nameAr: 'صيدلية', type: 'pharmacy', location: 'قسم الصيدلية' },
  { code: 'WH-003', name: 'Laboratory', nameAr: 'مختبر', type: 'laboratory', location: 'قسم المختبر' },
];

const INSURANCE_COMPANIES = [
  { name: 'شركة تأمين تجريبية (١)', code: 'DEMO-INS-1', licenseNumber: 'INS-2024-001', contactName: 'مسؤول التأمين', phone: '+200000000001', email: 'demo1@insurance.test', address: 'القاهرة، مصر' },
  { name: 'شركة تأمين تجريبية (٢)', code: 'DEMO-INS-2', licenseNumber: 'INS-2024-002', contactName: 'مسؤول التأمين', phone: '+200000000002', email: 'demo2@insurance.test', address: 'القاهرة، مصر' },
];

const PLANS_PER_COMPANY = [
  { suffix: 'BASIC', name: 'الخطة الأساسية', planType: 'basic', coveragePercent: 70, annualLimit: 50000, visitLimit: 20, deductible: 200, copay: 50 },
  { suffix: 'STANDARD', name: 'الخطة المعيارية', planType: 'standard', coveragePercent: 85, annualLimit: 100000, visitLimit: 40, deductible: 100, copay: 30 },
  { suffix: 'PREMIUM', name: 'الخطة المميزة', planType: 'premium', coveragePercent: 95, annualLimit: 200000, visitLimit: 100, deductible: 0, copay: 10 },
];

const DAYS = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'] as const;

async function seed() {
  try {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
      console.error('❌ MONGODB_URI غير محدد في backend/.env');
      process.exit(1);
    }
    if (!uri.includes('doctors-zone')) {
      console.error('❌ MONGODB_URI لا يشير إلى قاعدة doctors-zone — لن يتم المسح');
      process.exit(1);
    }

    if (!isProduction && SEED_PASSWORD === DEV_PASSWORD) {
      console.warn('⚠️  بيانات تطوير: كل الحسابات التجريبية (عدا مدير المستشفى) بكلمة المرور 123456.');
      console.warn('⚠️  متشغلش الـ seed على سيرفر حقيقي. في الإنتاج حدد SEED_PASSWORD في .env.');
    }

    await mongoose.connect(uri);
    console.log('📦 متصل بقاعدة البيانات');

    await mongoose.connection.dropDatabase();
    console.log('🧹 تم مسح قاعدة البيانات بالكامل');

    const accounts: { role: string; email: string; password: string }[] = [];

    /* ── الفرع والقسم والتخصص ── */
    const branch = await Branch.create({
      name: 'الفرع الرئيسي',
      nameEn: 'Main Branch',
      code: 'MAIN',
      phone: '+201000000001',
      address: 'القاهرة - المهندسين - شارع جامعة الدول',
      city: 'القاهرة',
      isMain: true,
      isActive: true,
    });

    const department = await Department.create({
      name: 'أمراض القلب والأوعية',
      nameEn: 'Cardiology',
      branch: branch._id,
      order: 1,
      isActive: true,
    });

    const specialty = await Specialty.create({
      name: 'قلب وأوعية دموية',
      nameEn: 'Cardiology',
      description: 'التخصص الطبي لأمراض القلب والأوعية الدموية',
      department: department._id,
      order: 1,
      isActive: true,
    });

    /* ── ملفات الموظفين ──
       The self-service HR screens (/my-hr) read /hr/me/*, which resolve the
       caller's own Employee record and answer 403 without one, so every seeded
       staff account gets a linked file. */
    let employeeSeq = 0;
    const linkEmployee = async (user: { _id: mongoose.Types.ObjectId; name: string; email: string }, employeeName: string) =>
      Employee.create({
        user: user._id,
        employeeCode: `EMP-${String(++employeeSeq).padStart(3, '0')}`,
        name: employeeName,
        email: user.email,
        department: department._id,
        branch: branch._id,
        employmentStatus: 'active',
        contractType: 'full_time',
        joiningDate: new Date(),
        createdBy: user._id,
      });

    /* ── مدير المستشفى ── */
    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminEmail || !adminPassword) {
      console.error('❌ ADMIN_EMAIL و ADMIN_PASSWORD غير محددين في ملف .env');
      process.exit(1);
    }
    const admin = await User.create({
      name: 'مدير المستشفى',
      email: adminEmail,
      password: adminPassword,
      role: 'hospital_admin',
      isVerified: true,
      isActive: true,
    });
    accounts.push({ role: 'hospital_admin', email: adminEmail, password: adminPassword });
    await linkEmployee(admin, admin.name);

    /* ── الطبيب ── */
    const doctorUser = await User.create({
      name: 'د. أحمد السيد',
      email: 'doctor@test.com',
      password: SEED_PASSWORD,
      role: 'doctor',
      isVerified: true,
      isActive: true,
    });
    const doctor = await Doctor.create({
      user: doctorUser._id,
      specialty: 'قلب وأوعية دموية',
      specialtyRef: specialty._id,
      department: department._id,
      branch: branch._id,
      gender: 'male',
      qualifications: ['كلية الطب - جامعة القاهرة', 'بورد أمراض القلب'],
      certifications: [],
      experience: 15,
      bio: 'استشاري أمراض القلب والقسطرة التداخلية',
      clinicLocation: 'القاهرة - المهندسين - شارع جامعة الدول',
      slotDuration: 30,
      isApproved: true,
      totalPatients: 0,
    });
    department.head = doctor._id;
    await department.save();
    specialty.doctorsCount = 1;
    await specialty.save();

    await DoctorSchedule.create({
      doctor: doctor._id,
      days: DAYS.slice(0, 6).map((day) => ({
        day,
        isWorking: true,
        periods: [{ start: '09:00', end: '17:00' }],
        breaks: [{ start: '13:00', end: '14:00' }],
      })).concat([{ day: 'friday', isWorking: false, periods: [], breaks: [] }]),
      createdBy: doctorUser._id,
    });
    accounts.push({ role: 'doctor', email: 'doctor@test.com', password: SEED_PASSWORD });
    await linkEmployee(doctorUser, doctorUser.name);

    /* ── المريض ── */
    const patientUser = await User.create({
      name: 'عمر المستخدم',
      email: 'patient@test.com',
      password: SEED_PASSWORD,
      role: 'patient',
      isVerified: true,
      isActive: true,
    });
    await Patient.create({
      user: patientUser._id,
      gender: 'ذكر',
      allergies: ['بنسلين', 'مكسرات'],
      chronicDiseases: [{ name: 'سكري من النوع الثاني', diagnosedDate: new Date('2022-03-15'), notes: 'يحتاج متابعة دورية', reminderInterval: 90 }],
      familyMembers: [
        { name: 'فاطمة أحمد', relation: 'wife', gender: 'female', dateOfBirth: new Date('1990-05-20'), allergies: [] },
        { name: 'محمد عمر', relation: 'son', gender: 'male', dateOfBirth: new Date('2018-11-10'), allergies: ['ربو'] },
        { name: 'نور عمر', relation: 'daughter', gender: 'female', dateOfBirth: new Date('2020-07-03'), allergies: [] },
      ],
    });
    accounts.push({ role: 'patient', email: 'patient@test.com', password: SEED_PASSWORD });

    /* ── حسابات الموظفين (دور واحد لكل حساب) ── */
    for (const s of STAFF_ACCOUNTS) {
      const staffUser = await User.create({
        name: s.name,
        email: s.email,
        password: SEED_PASSWORD,
        role: s.role as string,
        isVerified: true,
        isActive: true,
      });
      await linkEmployee(staffUser, staffUser.name);
      accounts.push({ role: s.role, email: s.email, password: SEED_PASSWORD });
    }

    /* ── إعدادات المستشفى ── */
    await HospitalSettings.getSingleton();

    /* ── كتالوج الخدمات ── */
    await Service.insertMany(
      SERVICES.map((svc) => ({
        ...svc,
        currency: 'SAR',
        active: true,
        createdBy: admin._id,
      }))
    );

    /* ── دليل الأدوية ── */
    await Medication.insertMany(
      (MEDICATIONS as any[]).map((med) => ({
        ...med,
        active: true,
        createdBy: admin._id,
      }))
    );

    /* ── المستودعات ── */
    await Warehouse.insertMany(WAREHOUSES);

    /* ── شجرة الحسابات ── */
    await Account.insertMany(
      SYSTEM_ACCOUNTS.map((acc) => ({
        ...acc,
        level: 0,
        isActive: true,
        isSystemAccount: true,
        description: `System account — ${acc.name}`,
      }))
    );

    /* ── الفترة المحاسبية الحالية ── */
    const now = new Date();
    await AccountingPeriod.create({
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      startDate: new Date(now.getFullYear(), now.getMonth(), 1),
      endDate: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999),
      status: 'open',
    });

    /* ── شركات التأمين والخطط ── */
    for (const companyDef of INSURANCE_COMPANIES) {
      const company = await InsuranceCompany.create({ ...companyDef, isActive: true });
      for (const planDef of PLANS_PER_COMPANY) {
        await InsurancePlan.create({
          insurer: company._id,
          name: planDef.name,
          code: `${companyDef.code}-${planDef.suffix}`,
          planType: planDef.planType,
          coveragePercent: planDef.coveragePercent,
          annualLimit: planDef.annualLimit,
          visitLimit: planDef.visitLimit,
          deductible: planDef.deductible,
          copay: planDef.copay,
          isActive: true,
        });
      }
    }

    /* ── التقرير النهائي ── */
    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('✅ اكتمل SEED — قاعدة البيانات أعيد بناؤها');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    const roleLabels: Record<string, string> = {
      hospital_admin: 'مدير المستشفى',
      doctor: 'طبيب',
      patient: 'مريض',
      receptionist: 'استقبال',
      accountant: 'محاسب',
      nurse: 'تمريض',
      pharmacist: 'صيدلي',
      lab_technician: 'فني مختبر',
      radiology_technician: 'فني أشعة',
      insurance_officer: 'مسؤول التأمين',
      inventory_manager: 'مدير المخزون',
      procurement_officer: 'مسؤول المشتريات',
      cashier: 'أمين الخزينة',
    };
    for (const acc of accounts) {
      console.log(`  ${(roleLabels[acc.role] || acc.role).padEnd(18)} | ${acc.email.padEnd(24)} | ${acc.password}`);
    }
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('❌ خطأ:', error);
    process.exit(1);
  }
}

seed();