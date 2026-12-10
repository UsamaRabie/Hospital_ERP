# نظام إدارة المستشفى — Hospital ERP

نظام إدارة مستشفى داخلي: من تسجيل المريض وحجز الموعد، للزيارة والملف الطبي والروشتة والتحاليل، للتنويم والتأمين، لحد الفاتورة والدفعة والقيد المحاسبي والراتب. الشغل كله داخل المستشفى: موظفين بأدوار مختلفة، كل دور بيشوف اللي يخصه بس.

**الإيراد في النظام من الفواتير والمدفوعات**: كل خدمة بتتقدم للمريض بتتسجل في كتالوج الخدمات بأسعارها، والزيارة بتتولّد منها فاتورة، والدفعة بتقفل الفاتورة وبتتسجل في الخزينة والقيد المحاسبي. مفيش اشتراكات ولا منتج حجز مواعيد بيتباع للسوق: المواعيد جزء من سير عمل المستشفى (الاستقبال بيحجز، والطبيب بيشوف جدوله، والمريض عنده بوابة يشوف فيها مواعيده ويطلب حجز). صفحة الجذر في الواجهة بتحوّل على `/login` — الواجهة أداة شغل داخلية، مش صفحة تعريفية.

**اللغة والهوية**: الواجهة عربية RTL. اسم المستشفى في مكان واحد (`backend/src/config/branding.ts`) وقابل للتغيير من `HOSPITAL_NAME` / `HOSPITAL_NAME_AR`، والاسم الحالي (مستشفى النيل التخصصي) اسم مؤقت لحد ما يتحدد الاسم الحقيقي.

---

## التقنيات

| الطبقة | المستخدم |
|---|---|
| Backend | Node.js + Express + TypeScript، MongoDB عبر Mongoose، JWT للمصادقة، Socket.IO للتحديث اللحظي، express-validator للتحقق، Helmet + rate limiting |
| Frontend | Next.js 14 (App Router) + TypeScript، Redux Toolkit، Tailwind CSS، axios بعميل واحد في `src/lib/api.ts` |
| التخزين والملفات | Cloudinary للصور والمرفقات (اختياري محليًا) |
| الإيميل والإشعارات | nodemailer (SMTP)، بوت تيليجرام اختياري |

---

## الأدوار

الأدوار ١٣ دور، والصلاحيات معرّفة في مكان واحد: `backend/src/constants/permissions.ts` (كتالوج `PERMISSIONS` + خريطة `ROLE_PERMISSIONS`). الواجهة بتاخد نسخة مولّدة من نفس الملف (`npm run permissions:sync` في `frontend/`)، فالصلاحيات مش بتتكرر بإيد.

| الدور | الكود | اللي بيقدر يعمله | أول صفحة |
|---|---|---|---|
| مدير المستشفى | `hospital_admin` | كل حاجة: المستخدمين والهيكل والأطباء والمرضى، الفواتير والخزينة والمحاسبة، المخزون والمشتريات، التأمين، الموارد البشرية، التحليلات، سجل التدقيق، الإعدادات | `/admin/dashboard` |
| طبيب | `doctor` | طابور المرضى والزيارات، الملف الطبي، الروشتات، طلب تحاليل وأشعة ومراجعتها، التنويم والملاحظات والخروج، جدوله، تحليلاته | `/doctor/dashboard` |
| تمريض | `nurse` | تشيك إن المواعيد، ملف المريض الطبي (قراءة)، الأسرّة والتنويم، العلامات الحيوية، إعطاء الأدوية، حالة طلبات التشخيص (قراءة) | `/reception/dashboard` |
| استقبال | `receptionist` | حجز المواعيد وتشيك إن، تسجيل المرضى، الفواتير والمدفوعات، بوليصات التأمين، جداول الأطباء، الحضور | `/reception/dashboard` |
| محاسب | `accountant` | المحاسبة (دليل، قيود، فترات، تقارير)، الخزينة، المصروفات، تسويات الموردين، الرواتب، الفواتير والمدفوعات، التحليلات المالية | `/accountant/dashboard` |
| أمين الخزينة | `cashier` | حسابات الخزينة والدرج والورديات والحركات النقدية، تحصيل مدفوعات، مصروفات، تسويات، تحليلات الخزينة | `/accountant/treasury` |
| صيدلي | `pharmacist` | كتالوج الأدوية، طابور الصرف وخصم المخزون (واجهة برمجية فقط حاليًا)، أرصدة المخزون وتنبيهاته، استلام المشتريات | `/admin/inventory` |
| فني مختبر | `lab_technician` | طابور طلبات المختبر، تنفيذ الطلب وتسجيل النتيجة | `/lab/queue` |
| فني أشعة | `radiology_technician` | طابور طلبات الأشعة، تنفيذ الطلب وتسجيل النتيجة | `/radiology/queue` |
| مسؤول التأمين | `insurance_officer` | شركات التأمين وخططها وبوليصات المرضى، المطالبات وبنودها وقراراتها، تحليلات التأمين | `/admin/insurance` |
| مدير المخزون | `inventory_manager` | الأصناف والأرصدة والمخازن والتحويلات والتنبيهات والصلاحية | `/admin/inventory` |
| مسؤول المشتريات | `procurement_officer` | طلبات الشراء، طلب عروض الأسعار، عروض الموردين، أوامر الشراء، الاستلام، المرتجعات، فواتير الموردين، الميزانيات، تقييم الموردين | `/admin/procurement` |
| مريض | `patient` | بوابته: مواعيده وحجز موعد، ملفه الطبي، روشتاته، نتائجه، فواتيره وإيصالاته، تأمينه، أفراد عائلته، الرسائل | `/dashboard` |

ملاحظتان على الأدوار:
- `hospital_admin` بياخد كل الصلاحيات (`ROLE_PERMISSIONS.hospital_admin` مبني من كتالوج كامل). مفيش راوت عام لإنشاء حساب موظف بأي دور: حساب المريض بيتعمل من التسجيل، وحساب الطبيب من `/api/doctors-admin`، وحساب موظف (استقبال/تمريض/محاسب بس) من شاشة الموظفين في الموارد البشرية، وباقي حسابات الموظفين بتيجي من الـ seed. صفحة `/admin/users` بتعرض المستخدمين وتفعّل أو توقف الحساب.
- كل موظف عنده سجل `Employee` مرتبط بحسابه، عشان صفحات الخدمة الذاتية (`/my-hr`: حضوري، إجازاتي، إضافي، سلف، رواتبي) تشتغل.

---

## التشغيل المحلي

### المتطلبات

- Node.js **20.9 أو أحدث** (يُفضّل 22 LTS). المشروع بيرفض يقلع بإصدار أقدم وبيطبع رسالة واضحة بدل خطأ غامض:
  ```bash
  npm run check:node
  ```
  وبيتشاف تلقائياً قبل `npm run dev` و`npm run build` وقبل التثبيت. على ويندوز: نزّل المثبّت من nodejs.org، وبعد التثبيت افتح نافذة أوامر جديدة.
- MongoDB (نسخة محلية أو Atlas). تشغيل standalone كافٍ: العمليات اللي بتحتاج transaction (تسجيل الدفعة، حركات المخزون) بتكتشف هل الـ deployment replica set وتشتغل جوه session لو متاح، وبتنفّذ نفس الخطوات بشكل متتالي لو مش متاح.
- اختياري: حساب Cloudinary لو هتجرب رفع المرفقات، وإعداد SMTP لو هتجرب الإيميل.

### التثبيت

```bash
git clone https://github.com/UsamaRabie/Hospital_ERP.git
cd Hospital_ERP
npm run install:all      # بيثبّت الجذر + backend + frontend
```

### متغيرات البيئة

**backend/.env** — انسخه من `backend/.env.example` وعدّل القيم:
```bash
cp backend/.env.example backend/.env
```

| المتغير | مطلوب | الغرض |
|---|---|---|
| `MONGODB_URI` | ✅ | اتصال قاعدة البيانات |
| `JWT_SECRET` | ✅ | توقيع التوكن — ٣٢ حرف على الأقل في الإنتاج وإلا السيرفر بيرفض يقلع |
| `PORT` | ❌ | افتراضي `5000` |
| `FRONTEND_URL` | ❌ | CORS وروابط الإيميل، افتراضي `http://localhost:3000` |
| `JWT_EXPIRE` | ❌ | مدة الجلسة، افتراضي `12h` |
| `TRUST_PROXY` | ❌ | عدد الوسطاء (Nginx/Cloudflare) أمام الـAPI. افتراضي `0` = لا يثق في أي هيدر |
| `COOKIE_DOMAIN` | ❌ | اتركه فارغاً لو الواجهة والـAPI على نفس النطاق (أو localhost). حدّده `.example.com` فقط لو الواجهة على `app.example.com` والـAPI على `api.example.com` |
| `DISCOUNT_CAP_PERCENT` | ❌ | أعلى خصم (%) لمن لا يملك صلاحية `invoices.discount_override`، افتراضي `10` |
| `RATE_LIMIT_STORE` | ❌ | `mongo` (افتراضي، يعمل مع أكثر من نسخة) أو `memory` للتطوير بنسخة واحدة |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | ✅ للـ seed | حساب مدير المستشفى |
| `SEED_PASSWORD` | ✅ في الإنتاج | كلمة مرور كل الحسابات التجريبية التانية (٨ أحرف على الأقل) |
| `HOSPITAL_NAME`, `HOSPITAL_NAME_AR` | ❌ | اسم المستشفى في الإيصالات والإيميلات والواجهة |
| `HOSPITAL_DISPLAY_NAME` | ❌ | الاسم اللي يطبع على إيصال الدفع |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | ❌ | رفع الملفات |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | ❌ | إرسال الإيميل. بدونه: لا رسائل تأكيد ولا استعادة كلمة مرور، ويُسجَّل خطأ صريح في اللوج لكل محاولة إرسال، والحسابات الجديدة تُفعّل مباشرة |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | ❌ | تسجيل الدخول بجوجل |
| `TELEGRAM_BOT_TOKEN` | ❌ | بوت تيليجرام |

**frontend/.env.local** — انسخه من `frontend/.env.local.example`:

| المتغير | الغرض |
|---|---|
| `NEXT_PUBLIC_API_URL` | عنوان الـ API، افتراضي `http://localhost:5000/api` |
| `NEXT_PUBLIC_HOSPITAL_NAME`, `NEXT_PUBLIC_HOSPITAL_NAME_AR` | اسم المستشفى في الواجهة |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | زر الدخول بجوجل (لو مستخدم) |

### الـ seed

```bash
cd backend
npm run seed
```

الـ seed **بيمسح قاعدة البيانات بالكامل** (`dropDatabase`) ويعيد بناء بيانات تجريبية: فرع رئيسي وقسم قلب وتخصص، ١٣ حساب (كل دور)، ملف طبيب وجدول أسبوعي، مريض، كتالوج خدمات بأسعار، ١٢ دواء، ٣ مخازن، دليل حسابات ب١٦ حساب، الفترة المحاسبية الحالية، إعدادات المستشفى، شركتين تأمين بثلاث خطط لكل واحدة، وسجل موظف لكل حساب.

حمايات الـ seed:
- بيرفض يشتغل لو `MONGODB_URI` مش فيه `doctors-zone` (حاجز ضد المسح بالغلط، مش بديل عن نسخة احتياطية).
- بيرفض يشتغل في الإنتاج بدون `SEED_PASSWORD` بطول ٨ أحرف على الأقل، وبيطلع برسالة واضحة لو `ADMIN_EMAIL`/`ADMIN_PASSWORD` ناقصين.
- في التطوير، لو مفيش `SEED_PASSWORD` بيستخدم `123456` وبيطبع تحذير.

### التشغيل

```bash
npm run dev            # من الجذر: backend على 5000 + frontend على 3000
# أو كل واحد لوحده
cd backend  && npm run dev
cd frontend && npm run dev
```

المنافذ: الباك إند `5000` (أو `PORT`)، الفرونت `3000`. الـ API تحت `/api`، والـ Socket.IO على نفس منفذ الباك إند. فيه `GET /api/health` للتأكد إن السيرفر شغال.

### الأمان في التشغيل

- **الجلسة**: كوكي `token` بـ httpOnly + SameSite=Lax، عمرها 12 ساعة. الخروج أو تغيير كلمة المرور أو إعادة تعيينها بيلغي كل الجلسات القديمة.
- **CSRF**: كوكي `csrf` يقرأه المتصفح، وكل طلب كتابة بالكوكي لازم يبعت هيدر `X-CSRF-Token` بنفس القيمة. طلبات التوكن (Bearer) مستثناة.
- **تأكيد البريد**: لو SMTP مضبوط، أي حساب جديد لازم يأكد بريده من رابط صالح 24 ساعة قبل أي استخدام؛ وبدون SMTP الحساب يشتغل فوراً (بيئة تطوير). حسابات الـseed كلها مؤكدة.
- **حدود المعدل**: مخزّنة في Mongo (collection `rate_limits` مع TTL) فتشتغل مع أكثر من نسخة.

### البناء للإنتاج

```bash
npm run build          # فحص الترميز + tsc للباك + next build للفرونت
cd backend && npm start
cd frontend && npm start
```

### الحسابات التجريبية

كل الحسابات بتتطبع في آخر تشغيل الـ seed بكلمات مرورها. القاعدة: مدير المستشفى بكلمة المرور اللي في `ADMIN_PASSWORD`، وكل حساب تاني بـ `SEED_PASSWORD` (`123456` في التطوير).

| البريد | الدور |
|---|---|
| `ADMIN_EMAIL` من `.env` | مدير المستشفى |
| `doctor@test.com` | طبيب |
| `patient@test.com` | مريض |
| `reception@test.com` | استقبال |
| `nurse@test.com` | تمريض |
| `accountant@test.com` | محاسب |
| `cashier@test.com` | أمين الخزينة |
| `pharmacist@test.com` | صيدلي |
| `labtech@test.com` | فني مختبر |
| `radiology@test.com` | فني أشعة |
| `insurance@test.com` | مسؤول التأمين |
| `inventory@test.com` | مدير المخزون |
| `procurement@test.com` | مسؤول المشتريات |

**مهم:** كلمة المرور الموحّدة دي للتطوير بس. أي تشغيل حقيقي لازم `SEED_PASSWORD` قوي في البيئة، وأفضل من كده إن حسابات الـ seed تتشال أو تتغيّر بعد التجربة — الحسابات دي معروفة الإيميل لأي حد قرأ الريبو.

---

## الموديولات

| الموديول | مسار الـ API | الشاشات |
|---|---|---|
| المصادقة والمستخدمون | `/api/auth`, `/api/admin` | `/login`, `/register`, `/admin/users` |
| الهيكل التنظيمي | `/api/hospital` | `/admin/structure` — فروع وأقسام وتخصصات |
| الأطباء والجداول | `/api/doctors`, `/api/doctors-admin` | `/admin/doctors`, `/admin/schedules`, `/schedule` |
| المواعيد والزيارات | `/api/appointments`, `/api/visits` | `/reception/appointments`, `/reception/book`, `/reception/checkin`, `/doctor/queue`, `/appointments` |
| المرضى والملف الطبي | `/api/staff-patients`, `/api/patients` | `/reception/patients`, `/patients/[id]`, `/medical`, `/family` |
| الروشتات | `/api/prescriptions` | جوه زيارة الطبيب، وعرض للمريض في `/prescriptions` |
| الصيدلية | `/api/pharmacy`, `/api/medications` | واجهة برمجية فقط |
| التشخيص (معمل وأشعة) | `/api/diagnostics` | `/lab/queue`, `/radiology/queue`, `/doctor/diagnostics` — طلب ← نتيجة ← اعتماد ← مراجعة الطبيب |
| التنويم | `/api/inpatient` | `/admin/inpatient/*` — أقسام وأسرّة وطلبات تنويم وعلامات حيوية وإعطاء دواء وتحويل وخروج |
| التأمين والمطالبات | `/api/insurance` | `/admin/insurance/*` — شركات، خطط، بوليصات، مطالبات ببنودها وقراراتها |
| كتالوج الخدمات والأسعار | `/api/services` | `/admin/services` — المصدر اللي الفواتير والتأمين بيقروا منه السعر |
| الفواتير والمدفوعات | `/api/invoices`, `/api/payments` | `/reception/invoices`, `/reception/payments`, `/accountant/invoices`, `/accountant/payments`, `/my-invoices`, `/receipts/[paymentId]` |
| الخزينة | `/api/treasury` | `/accountant/treasury/*` — حسابات ودرج وورديات وتحويلات وتقفيل يومي |
| المحاسبة | `/api/accounting` | `/accountant/accounting/*` — دليل حسابات، قيود، فترات، ميزان مراجعة، أرباح وخسائر، ميزانية، دفتر أستاذ، ذمم مدينة ودائنة |
| المصروفات | `/api/expenses` | `/accountant/expenses` |
| تسويات الموردين | `/api/supplier-settlements` | `/accountant/settlements`, `/accountant/settlements/ageing` |
| المخزون | `/api/inventory` | `/admin/inventory/*` — أصناف، أرصدة، دفعات صلاحية، مخازن، تحويلات، تنبيهات |
| المشتريات والموردين | `/api/procurement` | `/admin/procurement/*` — طلبات، RFQ، عروض، أوامر شراء، استلام، مرتجعات، فواتير موردين، ميزانيات، تقييم |
| الموارد البشرية | `/api/hr`, `/api/employees` | `/admin/hr/*`, `/admin/leaves`, `/employees`, `/my-hr` — موظفين، عقود، ورديات، حضور، إجازات، إضافي، سلف، رواتب |
| التحليلات ولوحة القيادة | `/api/analytics`, `/api/dashboard` | `/admin/analytics/*` — تنفيذية وسريرية ومالية وتأمين وخزينة ومخزون وتشغيلية وأداء أطباء وفروع |
| الرسائل والإشعارات | `/api/messages`, `/api/notifications` | `/messages`, `/notifications` — Socket.IO للتحديث اللحظي |
| سجل التدقيق | `/api/audit-logs` | `/admin/audit` |
| تيليجرام | `/api/telegram` | ربط الحساب بالبوت (اختياري) |

`/api/finance` مسار قديم صغير (تقرير مالي + مصروفات) بصلاحيات `finance.view` و`expenses.view`، والشغل الفعلي بقى على `/api/accounting` و`/api/expenses`.

---

## الفلوس والأرقام

- كل حقول الفلوس في الموديلات متعرّفة بـ `moneyField()` من `backend/src/utils/money.ts`، وبتتخزن **`Decimal128`** مش `Number` — عشان الجنيه والقرش يتحفظوا بالظبط والقيود توزن بدون فروق كسور.
- العميل بيستقبل الفلوس **أرقام عادية**: `middleware/decimalJsonResponse.ts` بيحوّل الجسم مرة واحدة عند الرد، و`models/plugins/decimalAggregate.ts` بيغطي نتائج الـ aggregation اللي بتتخطى الـ schema transform (زي `$sum` في التقارير).
- البيانات القديمة اللي اتخزنت كأرقام عادية بتتحوّل بسكربت: `npm run migrate:money` (dry run بيطبع تقرير وتشيك سام لكل حقل، و`-- --apply` بيكتب، و`-- --check` بيعمل فحوص الاتساق بس).
- تسجيل الدفعة وحركات المخزون بيتنفذوا جوه transaction لما الـ deployment replica set، وبنفس الخطوات المتتالية لما يكون standalone.

---

## الاختبارات

```bash
cd backend
npx tsc                                  # مصفوفة الأدوار بتشتغل على dist/
npm i -D mongodb-memory-server           # مرة واحدة، أو حدد MONGODB_URI لقاعدة مؤقتة
npm run test:matrix                      # كل راوت × كل دور بـ JWT حقيقي
npm run test:booking                     # مسار حجز المريض كامل
npm run test:decimal                     # تحويل الفلوس والـ populated docs عند الرد
```

- **`test:matrix`** بيحمّل كل الـ routers زي `server.ts`، وبيقرأ الـ guards من ستاك Express نفسه (مش من نص الملفات)، وبيضرب كل راوت مرة لكل دور. النتيجة بتفرّق بين `deny/pass` (دور المفروض يتمنع وعدّى) و`allow/fail` (دور عنده الصلاحية واتمنع) و`allow/5xx` (الهاندلر وقع).
- **`test:booking`** و**`test:decimal`** اتعملوا بعد عطلين حقيقيين: استعلام التوفّر اللي Mongo كان بيرفضه وقت التشغيل، وسيريالايزر الفلوس اللي كان بيقع على populated documents.

دليل اختبار يدوي لكل دور في `docs/UAT-TESTING-GUIDE-AR.md`، وتقرير اختبار سابق في `docs/TEST-REPORT-AR.md`. مفيش CI — الاختبارات دي بتتشغّل محليًا.

---

## البنية

```
backend/
  src/
    server.ts          تركيب كل الـ routers على /api + Socket.IO + health
    config/            env (تحقق وفشل سريع), database, cloudinary, nodemailer, branding
    middleware/        auth (protect / requirePermission / requireAnyPermission), validate,
                       rateLimiter, upload, decimalJsonResponse, errorHandler
    routes/            راوتر لكل موديول
    controllers/       استقبال الطلب والتحقق والرد
    services/          منطق الدومين: billing, accounting, insurance, payroll, state machines
    models/            موديلات Mongoose + plugins (decimalAggregate)
    utils/             logger, socket, money, billingMath, reminderScheduler, counterService
  tests/               role-matrix, booking-flow, decimal-serialisation
frontend/
  src/
    app/               صفحات حسب الدور: admin, doctor, reception, accountant, lab, radiology,
                       patient (dashboard, medical, prescriptions, my-invoices, my-results, family)
    components/        shared, ui, ومكونات كل موديول
    lib/api.ts         عميل HTTP واحد لكل نداءات الـ API
    lib/permissions.generated.ts   مولّد من كتالوج الباك إند
    store/             Redux slices
docs/                  دليل اختبار يدوي وتقرير اختبار
```

تفاصيل أعمق: `ARCHITECTURE.md`, `ERP-ARCHITECTURE.md`، وللنشر والتشغيل `DEPLOYMENT.md`, `BACKUP-RESTORE.md`, `SCALABILITY.md`.

---

## الحالة الحالية

حاجات موجودة في الكود لكن ناقصة على مستوى الواجهة أو التشغيل، مذكورة هنا عشان محدش يفترض إنها جاهزة:

- **الصيدلية**: كتالوج الأدوية وطابور الصرف وخصم المخزون موجودين كـ API ومغطّيين بصلاحيات، لكن مفيش شاشات ليهم في الفرونت.
- **`reminderScheduler.autoCompletePastAppointments`** بيقفل المواعيد اللي وقتها عدّى تلقائيًا.
- **اسم المستشفى** الافتراضي placeholder لحد ما يتحدد الاسم الحقيقي.

---

## English

**What it is.** A hospital management system (ERP) for running a hospital's daily work end to end: patient registration, appointments and visits, medical records, prescriptions, lab and radiology orders, inpatient stays, insurance policies and claims, pharmacy stock, procurement and suppliers, invoicing and payments, cashier and general accounting, HR and payroll, and reporting. Revenue comes from invoices and payments: every service in the catalog has a price, a visit produces an invoice, a payment closes it and posts to the cashier and the ledger. It is not a consumer booking product; appointments are part of the internal workflow, and the frontend root redirects to `/login`.

**Stack.** Express + TypeScript + MongoDB/Mongoose backend with JWT auth, role and permission guards, Socket.IO, and a single response boundary that converts decimal money to plain numbers. Next.js 14 (App Router) + Redux Toolkit + Tailwind frontend, Arabic RTL, one axios client in `src/lib/api.ts`.

**Roles.** Thirteen roles, all defined in `backend/src/constants/permissions.ts`: `hospital_admin` (everything), `doctor`, `nurse`, `receptionist`, `accountant`, `cashier`, `pharmacist`, `lab_technician`, `radiology_technician`, `insurance_officer`, `inventory_manager`, `procurement_officer`, and `patient` (own portal: appointments, records, prescriptions, results, invoices, insurance, family members). The frontend's permission list is generated from the backend catalog with `npm run permissions:sync`.

**Running it locally.**

```bash
npm run install:all
# create backend/.env with MONGODB_URI, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
cd backend && npm run seed     # drops the database and rebuilds demo data
npm run dev                    # backend :5000, frontend :3000
```

Backend env: `MONGODB_URI` and `JWT_SECRET` are required (32+ characters in production); `PORT` (5000), `FRONTEND_URL`, `JWT_EXPIRE`, `ADMIN_EMAIL`/`ADMIN_PASSWORD` for the seed, `SEED_PASSWORD`, `HOSPITAL_NAME`/`HOSPITAL_NAME_AR`, Cloudinary, SMTP, Google OAuth and Telegram keys are optional or seed-only. Frontend env: `NEXT_PUBLIC_API_URL` (default `http://localhost:5000/api`), `NEXT_PUBLIC_HOSPITAL_NAME`, `NEXT_PUBLIC_HOSPITAL_NAME_AR`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.

The seed refuses a `MONGODB_URI` that does not contain `doctors-zone`, and in production it refuses to run without `SEED_PASSWORD` of at least 8 characters. In development the demo accounts use `123456`, which is exactly why production must set `SEED_PASSWORD` and why seeded accounts should be replaced before real use.

**Demo accounts.** The seed prints every account with its password. `ADMIN_EMAIL` is the hospital admin; the rest share `SEED_PASSWORD` (or `123456` in development): `doctor@test.com`, `patient@test.com`, `reception@test.com`, `nurse@test.com`, `accountant@test.com`, `cashier@test.com`, `pharmacist@test.com`, `labtech@test.com`, `radiology@test.com`, `insurance@test.com`, `inventory@test.com`, `procurement@test.com`.

**Money.** Money fields are stored as `Decimal128` via `moneyField()` and returned to clients as plain numbers, converted once at the response boundary; aggregation results are covered by the `decimalAggregate` plugin. Existing numeric data converts with `npm run migrate:money` (dry run by default, `--apply` to write, `--check` for consistency checks only). Payment recording and stock movements run in a transaction when the deployment is a replica set and as the same sequential steps otherwise.

**Tests.**

```bash
cd backend && npx tsc
npm i -D mongodb-memory-server
npm run test:matrix    # every route x every role with a real JWT
npm run test:booking   # patient booking flow end to end
npm run test:decimal   # money serialisation and populated documents
```

There is no CI; these run locally. Manual per-role test steps live in `docs/UAT-TESTING-GUIDE-AR.md`.

**Known gaps.** The pharmacy module (medication catalog, dispensing queue, stock deduction) is API only, with no screens yet. The default hospital name is a placeholder.
