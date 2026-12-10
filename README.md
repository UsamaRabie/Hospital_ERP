# Hospital ERP

نظام إدارة مستشفى متكامل (ERP): Backend بـ Express + TypeScript + MongoDB/Mongoose، و Frontend بـ Next.js 14 (App Router) + TypeScript + Redux Toolkit + Tailwind.

الريبو ده كان في الأصل منتج حجز مواعيد اسمه "Doctors Zone"، وبعدين اتبنى فوقه نظام المستشفى الكامل. الاتنين لسه في نفس الريبو، والمنتج القديم بيتم شيله تدريجيًا.

---

## الموديولات

| الموديول | المسار في الـ API | ملاحظات |
|---|---|---|
| المصادقة والمستخدمون | `/api/auth`, `/api/admin` | JWT، أدوار وصلاحيات |
| المواعيد والزيارات | `/api/appointments`, `/api/visits` | state machine للمواعيد |
| الروشتات والصيدلية | `/api/prescriptions`, `/api/pharmacy`, `/api/medications` | صرف وخصم من المخزون |
| المخزون والمشتريات | `/api/inventory`, `/api/procurement` | أصناف، أرصدة، أوامر شراء، GRN، RFQ، عروض، مرتجعات |
| الفواتير والمدفوعات | `/api/invoices`, `/api/payments`, `/api/expenses` | |
| الخزينة والحسابات العامة | `/api/treasury`, `/api/accounting` | دليل الحسابات، قيود، فترات، تقارير |
| التأمين والمطالبات | `/api/insurance` | شركات، خطط، مطالبات |
| التشخيص (معمل وأشعة) | `/api/diagnostics` | طلب ← نتيجة ← اعتماد ← مراجعة طبيب |
| الداخلي | `/api/inpatient` | أقسام، أسرّة، تنويم، ملف إكلينيكي، خروج |
| الموارد البشرية | `/api/hr` | موظفين، عقود، حضور، إجازات، رواتب، إضافي، سلف |
| التحليلات والتقارير | `/api/analytics`, `/api/dashboard` | |
| الرسائل والإشعارات والتقييمات | `/api/messages`, `/api/notifications`, `/api/reviews` | Socket.IO للـ realtime |

الأدوار: `hospital_admin`, `doctor`, `nurse`, `receptionist`, `cashier`, `accountant`, `pharmacist`, `lab_technician`, `radiology_technician`, `insurance_officer`, `inventory_manager`, `procurement_officer`, `patient`.
كتالوج الصلاحيات في `backend/src/constants/permissions.ts` وهو المرجع الوحيد.

---

## التشغيل

### المتطلبات
Node.js 20+، MongoDB، وحساب Cloudinary لو هتستخدم رفع الملفات.

### Backend

```bash
cd backend
npm ci
# اعمل backend/.env بالمتغيرات اللي في الجدول تحت (مفيش .env.example في الريبو)
npm run dev               # ts-node-dev على المنفذ 5000
npm run build && npm start  # نسخة مبنية
npm run seed              # يزرع بيانات تجريبية (يحذف الداتا الحالية، اقرأ التحذير تحت)
```

### Frontend

```bash
cd frontend
npm ci
npm run dev               # على المنفذ 3000
npm run build && npm start
```

### متغيرات البيئة (backend)

| المتغير | مطلوب | الغرض |
|---|---|---|
| `MONGODB_URI` | ✅ | اتصال قاعدة البيانات |
| `JWT_SECRET` | ✅ | توقيع التوكن (32 حرف على الأقل في الإنتاج) |
| `PORT` | ❌ | افتراضي 5000 |
| `FRONTEND_URL` | ❌ | CORS وروابط الإيميل |
| `HOSPITAL_NAME`, `HOSPITAL_NAME_AR` | ❌ | اسم المستشفى اللي يظهر في الإيصالات والإيميلات والتنبيهات وواجهة المستخدم |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | ✅ للـ seed | حساب مدير المستشفى |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | ❌ | رفع الملفات |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | ❌ | إرسال الإيميل |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | ❌ | تسجيل الدخول بجوجل |
| `TELEGRAM_BOT_TOKEN` | ❌ | بوت تليجرام |
| `GEMINI_API_KEY` | ❌ | ميزات الذكاء الاصطناعي |

### متغيرات البيئة (frontend)

| المتغير | الغرض |
|---|---|
| `NEXT_PUBLIC_API_URL` | عنوان الـ API، افتراضي `http://localhost:5000/api` |
| `NEXT_PUBLIC_HOSPITAL_NAME` | اسم المستشفى في الواجهة |

---

## الاختبارات

**مفيش أي اختبار آلي في المشروع**: لا unit ولا integration ولا E2E، ولا CI. اللي موجود في `docs/` دليل اختبار يدوي وتقرير UAT:

- `docs/UAT-TESTING-GUIDE-AR.md`: خطوات اختبار يدوي لكل دور
- `docs/TEST-REPORT-AR.md`: تقرير اختبار سابق

التحقق الحالي المتاح: `npx tsc --noEmit` في الـ backend والـ frontend، و `npx next build` في الـ frontend.

---

## ملاحظات مهمة قبل التشغيل على بيانات حقيقية

- **الـ seed يمسح البيانات.** يشتغل بس لو `MONGODB_URI` فيه كلمة `doctors-zone`، وبيرفض غير كده. ده حاجز ضعيف ومش بديل عن نسخة احتياطية.
- **الـ seed بيزرع حسابات بكلمة مرور موحدة** للحسابات التجريبية. متشغلوش على سيرفر حقيقي.
- **المبالغ المالية متخزنة كـ `Number`** (مش `Decimal128`)، ومفيش transactions على العمليات المالية متعددة الخطوات (فاتورة + دفعة + قيد). التقارير المالية على بيانات كبيرة معرضة لفروق كسور.
- **أسماء المنتج القديم** اتشالت من الـ backend والـ shell، لكن صفحة الهبوط العامة (`frontend/src/app/page.tsx`) وصفحة "عن" لسه محتواهم منتج حجز المواعيد.

---

## البنية

```
backend/
  src/
    server.ts            تركيب كل الـ routes على /api
    config/              env, database, cloudinary, nodemailer, branding
    middleware/          auth (protect/authorize/requirePermission), validate, upload, rateLimiter
    routes/              راوتر لكل موديول
    controllers/         استقبال وتحقق ورد
    services/            منطق الدومين (state machines, billing, accounting, ...)
    models/              موديلات Mongoose
    utils/               logger, socket, reminderScheduler, billingMath, whatsapp, telegramBot
frontend/
  src/
    app/                 صفحات حسب الدور (admin, doctor, accountant, pharmacy, ...)
    components/          shared, ui, ومكونات كل موديول
    lib/api.ts           عميل HTTP واحد لكل نداءات الـ API
    store/               Redux slices
```

انظر `ARCHITECTURE.md` و `ERP-ARCHITECTURE.md` للتفاصيل المعمارية، و `DEPLOYMENT.md` / `BACKUP-RESTORE.md` / `SCALABILITY.md` للنشر والتشغيل.
