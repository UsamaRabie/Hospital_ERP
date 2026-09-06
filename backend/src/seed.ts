import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from './models/User';
import Doctor from './models/Doctor';
import Patient from './models/Patient';
import DoctorSchedule from './models/DoctorSchedule';

dotenv.config();

const doctors = [
  {
    name: 'أحمد السيد',
    email: 'ahmed@doctor.com',
    specialty: 'قلب وأوعية دموية',
    gender: 'male',
    qualifications: ['كلية الطب - جامعة القاهرة', 'بورد أمراض القلب'],
    experience: 15,
    bio: 'استشاري أمراض القلب والقسطرة التداخلية بمستشفى القصر العيني',
    clinicLocation: 'القاهرة - المهندسين - شارع جامعة الدول',
    consultationFee: 300,
  },
  {
    name: 'سارة محمد',
    email: 'sara@doctor.com',
    specialty: 'أطفال وحديثي الولادة',
    gender: 'female',
    qualifications: ['كلية الطب - جامعة عين شمس', 'ماجستير طب الأطفال'],
    experience: 10,
    bio: 'استشاري طب الأطفال وحديثي الولادة بمستشفى الأطفال التخصصي',
    clinicLocation: 'القاهرة - مدينة نصر - شارع عباس العقاد',
    consultationFee: 200,
  },
  {
    name: 'محمد علي',
    email: 'mohamed@doctor.com',
    specialty: 'عظام ومفاصل',
    gender: 'male',
    qualifications: ['كلية الطب - جامعة الإسكندرية', 'زمالة جراحة العظام'],
    experience: 12,
    bio: 'أخصائي جراحة العظام والمفاصل والمناظير',
    clinicLocation: 'الإسكندرية - سموحة - شارع 45',
    consultationFee: 250,
  },
  {
    name: 'نورة خالد',
    email: 'noura@doctor.com',
    specialty: 'نساء وتوليد',
    gender: 'female',
    qualifications: ['كلية الطب - جامعة القاهرة', 'دكتوراه النساء والتوليد'],
    experience: 8,
    bio: 'استشاري أمراض النساء والتوليد والحقن المجهري',
    clinicLocation: 'الجيزة - الدقي - شارع التحرير',
    consultationFee: 350,
  },
  {
    name: 'خالد عبدالله',
    email: 'khaled@doctor.com',
    specialty: 'جلدية وتجميل',
    gender: 'male',
    qualifications: ['كلية الطب - جامعة الزقازيق', 'زمالة الأمراض الجلدية'],
    experience: 14,
    bio: 'استشاري الأمراض الجلدية والتجميل والليزر',
    clinicLocation: 'القاهرة - المعادي - شارع 9',
    consultationFee: 280,
  },
  {
    name: 'فاطمة حسن',
    email: 'fatma@doctor.com',
    specialty: 'أنف وأذن وحنجرة',
    gender: 'female',
    qualifications: ['كلية الطب - جامعة المنصورة', 'ماجستير الأنف والأذن والحنجرة'],
    experience: 9,
    bio: 'أخصائي أمراض الأنف والأذن والحنجرة وجراحات المناظير',
    clinicLocation: 'المنصورة - شارع الجيش',
    consultationFee: 180,
  },
  {
    name: 'عمر عبدالرحمن',
    email: 'omar@doctor.com',
    specialty: 'باطنة',
    gender: 'male',
    qualifications: ['كلية الطب - جامعة طنطا', 'بورد الباطنة العامة'],
    experience: 11,
    bio: 'استشاري الأمراض الباطنة والسكر والغدد الصماء',
    clinicLocation: 'القاهرة - مصر الجديدة - شارع الحجاز',
    consultationFee: 220,
  },
  {
    name: 'لينا إبراهيم',
    email: 'lina@doctor.com',
    specialty: 'نفسية وعصبية',
    gender: 'female',
    qualifications: ['كلية الطب - جامعة القاهرة', 'زمالة الطب النفسي'],
    experience: 7,
    bio: 'أخصائي الطب النفسي وعلاج الإدمان والاضطرابات العصبية',
    clinicLocation: 'القاهرة - الزمالك - شارع 26 يوليو',
    consultationFee: 300,
  },
  {
    name: 'يوسف كمال',
    email: 'youssef@doctor.com',
    specialty: 'مسالك بولية',
    gender: 'male',
    qualifications: ['كلية الطب - جامعة الإسكندرية', 'زمالة جراحة المسالك البولية'],
    experience: 13,
    bio: 'استشاري جراحة المسالك البولية والعقم عند الرجال',
    clinicLocation: 'الإسكندرية - محطة الرمل - شارع سعد زغلول',
    consultationFee: 320,
  },
  {
    name: 'هدى عادل',
    email: 'hoda@doctor.com',
    specialty: 'عيون',
    gender: 'female',
    qualifications: ['كلية الطب - جامعة عين شمس', 'بورد طب وجراحة العيون'],
    experience: 10,
    bio: 'استشاري طب وجراحة العيون والمياه البيضاء والزرقاء وتصحيح الإبصار بالليزر',
    clinicLocation: 'القاهرة - وسط البلد - شارع طلعت حرب',
    consultationFee: 270,
  },
];

async function seed() {
  try {
    await mongoose.connect(process.env.MONGODB_URI || '');
    console.log('📦 متصل بقاعدة البيانات');

    const dayNames = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

    for (const doc of doctors) {
      const existingUser = await User.findOne({ email: doc.email });
      if (existingUser) {
        await Doctor.updateOne({ user: existingUser._id }, { gender: doc.gender });
        console.log(`✅ تم تحديث ${doc.name} - الجنس: ${doc.gender === 'female' ? 'أنثى' : 'ذكر'}`);
        continue;
      }

      const user = await User.create({
        name: doc.name,
        email: doc.email,
        password: '123456',
        role: 'doctor',
        isVerified: true,
        isActive: true,
      });

      const createdDoctor = await Doctor.create({
        user: user._id,
        specialty: doc.specialty,
        gender: (doc as any).gender || 'male',
        qualifications: doc.qualifications,
        certifications: [],
        experience: doc.experience,
        bio: doc.bio,
        clinicLocation: doc.clinicLocation,
        consultationFee: doc.consultationFee,
        slotDuration: 30,
        isApproved: true,
        rating: 0,
        totalReviews: 0,
        totalPatients: Math.floor(Math.random() * 200) + 30,
      });

      /* Default weekly schedule (Sat–Thu, 09:00–17:00) so demo availability works */
      await DoctorSchedule.create({
        doctor: createdDoctor._id,
        days: ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday'].map((day) => ({
          day,
          isWorking: true,
          periods: [{ start: '09:00', end: '17:00' }],
          breaks: [{ start: '13:00', end: '14:00' }],
        })).concat([{
          day: 'friday',
          isWorking: false,
          periods: [],
          breaks: [],
        }]),
        createdBy: user._id,
      });

      console.log(`✅ تم إضافة الطبيب: ${doc.name} - ${doc.specialty}`);
    }

    const patientEmail = 'patient@test.com';
    const existingPatient = await User.findOne({ email: patientEmail });
    if (!existingPatient) {
      const patientUser = await User.create({
        name: 'عمر المستخدم',
        email: patientEmail,
        password: '123456',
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

      console.log('✅ تم إضافة المريض: عمر المستخدم');
    } else {
      console.log('⚠️  المريض موجود مسبقاً');
    }

    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminEmail || !adminPassword) {
      console.error('❌ ADMIN_EMAIL و ADMIN_PASSWORD غير محددين في ملف .env');
      process.exit(1);
    }
    const existingAdmin = await User.findOne({ email: adminEmail });
    if (!existingAdmin) {
      await User.create({
        name: 'مدير المستشفى',
        email: adminEmail,
        password: adminPassword,
        role: 'hospital_admin',
        isVerified: true,
        isActive: true,
      });
      console.log('✅ تم إضافة مدير المستشفى');
    } else {
      existingAdmin.password = adminPassword;
      await existingAdmin.save();
      console.log('✅ تم تحديث حساب المدير');
    }

    /* ERP staff accounts */
    const erpStaff = [
      { name: 'موظف الاستقبال', email: 'reception@drzone.com', role: 'receptionist', password: '123456' },
      { name: 'المحاسب', email: 'accountant@drzone.com', role: 'accountant', password: '123456' },
      { name: 'ممرضة', email: 'nurse@drzone.com', role: 'nurse', password: '123456' },
      { name: 'صيدلي', email: 'pharmacist@drzone.com', role: 'pharmacist', password: '123456' },
      { name: 'فني مختبر', email: 'labtech@drzone.com', role: 'lab_technician', password: '123456' },
      { name: 'فني أشعة', email: 'radiology@drzone.com', role: 'radiology_technician', password: '123456' },
      { name: 'مسؤول التأمين', email: 'insurance@drzone.com', role: 'insurance_officer', password: '123456' },
      { name: 'مدير المخزون', email: 'inventory@drzone.com', role: 'inventory_manager', password: '123456' },
      { name: 'مسؤول المشتريات', email: 'procurement@drzone.com', role: 'procurement_officer', password: '123456' },
      { name: 'أمين الخزينة', email: 'cashier@drzone.com', role: 'cashier', password: '123456' },
      { name: 'المدير الأعلى', email: process.env.SUPER_ADMIN_EMAIL || 'superadmin@drzone.com', role: 'super_admin', password: process.env.SUPER_ADMIN_PASSWORD || '123456' },
    ];
    for (const s of erpStaff) {
      const exists = await User.findOne({ email: s.email });
      if (!exists) {
        await User.create({
          name: s.name,
          email: s.email,
          password: s.password,
          role: s.role as any,
          isVerified: true,
          isActive: true,
        });
        console.log(`✅ تم إضافة ${s.name} (${s.role})`);
      } else if (exists.role !== s.role) {
        exists.role = s.role as any;
        await exists.save();
        console.log(`✅ تم تحديث دور ${s.name} إلى ${s.role}`);
      } else {
        console.log(`ℹ️  ${s.name} موجود مسبقاً`);
      }
    }

    /* Hospital settings singleton */
    const HospitalSettings = (await import('./models/HospitalSettings')).default;
    await HospitalSettings.getSingleton();
    console.log('✅ إعدادات المستشفى جاهزة');

    /* Default service catalog (billing Phase 4) */
    const Service = (await import('./models/Service')).default;
    const adminUserDoc = await User.findOne({ role: 'hospital_admin' });
    const catalogDefaults = [
      { code: 'CONSULTATION', name: 'كشف عادي', category: 'consultation', defaultPrice: 350, description: 'استشارة طبية — كشف' },
      { code: 'CONSULTATION_FOLLOWUP', name: 'إعادة كشف', category: 'consultation', defaultPrice: 150, description: 'زيارة متابعة خلال أسبوعين' },
      { code: 'LAB_CBC', name: 'صورة دم كاملة CBC', category: 'lab', defaultPrice: 120 },
      { code: 'XRAY_CHEST', name: 'أشعة صدر', category: 'imaging', defaultPrice: 200 },
      { code: 'ULTRASOUND_ABDOMEN', name: 'سونار بالبطن', category: 'imaging', defaultPrice: 400 },
      { code: 'PROCEDURE_SUTURING', name: 'غرظ جروح', category: 'procedure', defaultPrice: 500 },
    ];
    for (const svc of catalogDefaults) {
      await Service.updateOne(
        { code: svc.code },
        {
          $setOnInsert: {
            ...svc,
            currency: 'EGP',
            active: true,
            createdBy: adminUserDoc?._id,
          },
        },
        { upsert: true }
      );
    }
    console.log(`✅ كتالوج الخدمات الافتراضي جاهز (${catalogDefaults.length} خدمة)`);

    /* Medication catalog (pharmacy Phase 6 — master data only, no stock/prices) */
    const Medication = (await import('./models/Medication')).default;
    const medicationDefaults = [
      { code: 'MED-PARA500', genericName: 'باراسيتامول', brandName: 'بانادول', strength: '500mg', dosageForm: 'tablet' as const, route: 'oral' as const, unit: 'قرص', instructions: 'قرص كل 8 ساعات بعد الأكل', requiresPrescription: false },
      { code: 'MED-IBU400', genericName: 'ايبوبروفين', brandName: 'بروفين', strength: '400mg', dosageForm: 'tablet' as const, route: 'oral' as const, unit: 'قرص', instructions: 'قرص كل 12 ساعة بعد الأكل' },
      { code: 'MED-AMOX500', genericName: 'أموكسيسيلين', brandName: 'هيباموكس', strength: '500mg', dosageForm: 'capsule' as const, route: 'oral' as const, unit: 'كبسولة', instructions: 'كبسولة كل 12 ساعة لإتمام الكورس' },
      { code: 'MED-AUG1G', genericName: 'أموكسيسيلين/كلافولانيك', brandName: 'أوجمنتين', strength: '1g', dosageForm: 'tablet' as const, route: 'oral' as const, unit: 'قرص', instructions: 'قرص كل 12 ساعة قبل الأكل' },
      { code: 'MED-OME20', genericName: 'أوميبرازول', brandName: 'نيوميكس', strength: '20mg', dosageForm: 'capsule' as const, route: 'oral' as const, unit: 'كبسولة', instructions: 'كبسولة واحدة قبل الفطور' },
      { code: 'MED-MET500', genericName: 'ميتفورمين', brandName: 'جلوكوفاج', strength: '500mg', dosageForm: 'tablet' as const, route: 'oral' as const, unit: 'قرص', instructions: 'قرص مع الوجبات مرتين يومياً' },
      { code: 'MED-ATOR20', genericName: 'أتورفاستاتين', brandName: 'أتور', strength: '20mg', dosageForm: 'tablet' as const, route: 'oral' as const, unit: 'قرص', instructions: 'قرص واحد بعد العشاء' },
      { code: 'MED-AML5', genericName: 'أملوديبين', brandName: 'أملور', strength: '5mg', dosageForm: 'tablet' as const, route: 'oral' as const, unit: 'قرص', instructions: 'قرص واحد صباحاً' },
      { code: 'MED-SALB-INH', genericName: 'سالبوتامول', brandName: 'فنتولين', strength: '100mcg', dosageForm: 'inhaler' as const, route: 'inhalation' as const, unit: 'بخة', instructions: 'بختان عند اللزوم (حد أقصى 8 مرات يومياً)' },
      { code: 'MED-CTZ10', genericName: 'سيتيريزين', brandName: 'زيرتك', strength: '10mg', dosageForm: 'tablet' as const, route: 'oral' as const, unit: 'قرص', instructions: 'قرص واحد ليلاً' },
      { code: 'MED-DICLO-GEL', genericName: 'ديكلوفيناك جل', brandName: 'فولتارين إمولجيل', strength: '1%', dosageForm: 'gel' as const, route: 'topical' as const, unit: 'تطبيق موضعي', instructions: 'يوضع على المنطقة المصابة 3-4 مرات يومياً' },
      { code: 'MED-ORS', genericName: 'محلول معالجة الجفاف', brandName: 'ريهدريد', dosageForm: 'suspension' as const, route: 'oral' as const, unit: 'كيس', instructions: 'يذوّب كيس في لتر ماء وشرب تدريجي', requiresPrescription: false },
    ];
    for (const med of medicationDefaults) {
      await Medication.updateOne(
        { code: med.code },
        {
          $setOnInsert: {
            ...med,
            active: true,
            createdBy: adminUserDoc?._id,
          },
        },
        { upsert: true }
      );
    }
    console.log(`✅ دليل الأدوية جاهز (${medicationDefaults.length} دواء)`);

    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📋 بيانات تسجيل الدخول:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('\n👨‍⚕️ الأطباء (كلمة المرور: 123456 للجميع):');
    console.log('──────────────────────────────');
    for (const doc of doctors) {
      console.log(`   ${doc.name.padEnd(16)} | ${doc.email.padEnd(25)} | ${doc.specialty}`);
    }
    console.log('\n👤 المريض:');
    console.log(`   عمر المستخدم          | patient@test.com`);
    console.log('\n👑 المشرف:');
    console.log(`   مدير النظام           | ${adminEmail}`);
    console.log('\n━ كلمة مرور الأطباء والمريض: 123456 ━');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('❌ خطأ:', error);
    process.exit(1);
  }
}

seed();
