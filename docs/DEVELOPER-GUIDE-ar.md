# دليل المطوّر — HAMZZA LAW

مكتوب لشخص **مش مطوّر محترف** وعايز يعدّل حاجة صغيرة من غير ما يخرب الباقي.
لو لقيت نفسك تايه، ابدأ من «الشجرة» هنا، وبعدها روح على القسم اللي بيشبه اللي عايز تعمله.

---

## ١. الشجرة — إيه اللي فين

```
hamzza-demo/
├── apps/
│   ├── api/                  ← الخادم: كل المنطق والأمان والبيانات
│   │   ├── src/
│   │   │   ├── auth/         ← الدخول، التحقق بخطوتين، طرق الدخول
│   │   │   ├── clients/      ← الموكلين
│   │   │   ├── cases/        ← القضايا
│   │   │   ├── sessions/     ← الجلسات وقرارات التأجيل
│   │   │   ├── documents/    ← المستندات وإصداراتها
│   │   │   ├── signatures/   ← التوقيع الإلكتروني وختم الـPDF
│   │   │   ├── ocr/          ← المسح الضوئي (Tesseract)
│   │   │   ├── finance/      ← الأتعاب والمصاريف والدفعات
│   │   │   ├── reports/      ← التقارير (المالية وأداء المحامين)
│   │   │   ├── calendar/     ← الأجندة المركزية
│   │   │   ├── notifications/← التنبيهات وتوصيلها
│   │   │   ├── portal/       ← بوابة الموكل
│   │   │   ├── sync/         ← استقبال بيانات الأوفلاين
│   │   │   ├── access/       ← توجلز طرق الدخول
│   │   │   ├── common/       ← أدوات مشتركة (صلاحيات، وقت، تدقيق)
│   │   │   └── main.ts       ← نقطة تشغيل الخادم
│   │   ├── test/             ← الاختبارات (ملف واحد كبير منظّم بأقسام)
│   │   └── assets/           ← شعار المكتب اللي بيتختم على الـPDF
│   └── web/                  ← الموقع اللي الناس بتشوفه
│       ├── app/
│       │   ├── (app)/        ← الشاشات اللي بعد الدخول
│       │   │   ├── page.tsx            ← الرئيسية (لوحة اليوم)
│       │   │   ├── cases/              ← القضايا وشاشة القضية
│       │   │   ├── clients/            ← الموكلون
│       │   │   ├── calendar/           ← الأجندة
│       │   │   ├── finance/            ← المالية
│       │   │   ├── reports/            ← التقارير
│       │   │   ├── settings/           ← الإعدادات (مستخدمين، أدوار، طرق دخول، إشعارات)
│       │   │   └── sync/               ← مزامنة الملاحظات
│       │   ├── actions/      ← كل «أفعال» الفورم (الحفظ، الحذف…) مقسّمة بالمجال
│       │   ├── login/        ← شاشة الدخول
│       │   └── portal/       ← صفحة الموكل العامة (بدون دخول)
│       ├── components/       ← قطع الواجهة القابلة لإعادة الاستخدام
│       ├── lib/              ← أدوات صغيرة (استدعاء الـAPI، تنسيق التواريخ)
│       └── public/           ← الأيقونات والشعار وملفات ثابتة
├── database/
│   ├── schema/schema.prisma  ← تعريف الجداول (المصدر الوحيد لشكل البيانات)
│   ├── migrations/           ← كل تعديل على الداتابيز، ملف لكل تعديل
│   └── seeds/                ← بيانات التهيئة والبيانات التجريبية
├── docker/ + docker-compose.yml  ← تشغيل على سيرفر
├── docs/                     ← الأدلة (النشر، التطوير)
└── scripts/                  ← سكربتات: نسخ احتياطي، استرجاع، فحص، مشرف
```

قاعدة واحدة تحكم كل حاجة: **الواجهة بتطلب من الـAPI، والـAPI بيتكلم مع الداتابيز.** الواجهة ما بتلمسش الداتابيز مباشرة أبدًا.

---

## ٢. عايز تغيّر نص على شاشة؟

كل النصوص عربية ومكتوبة جوه ملفات الشاشات نفسها في `apps/web/app/`.

1. دوّر على النص: `grep -rn "النص القديم" apps/web/app`
2. غيّره في مكانه.
3. لو النص في «مفتاح» زي `DECISION_LABEL` أو `STATUS_LABEL`، فهو في `apps/web/lib/format.ts` وبيتغيّر مرة واحدة لكل الشاشات.

**مثال:** عايز تغيّر «تسجيل الدخول» → دوّر عليها، هتلاقيها في `apps/web/app/login/page.tsx`، غيّرها واحفظ. الشاشة بتتحدّث لوحدها في التطوير.

---

## ٣. عايز تضيف صفحة جديدة؟

1. اعمل مجلد جوه `apps/web/app/(app)/` باسم الصفحة بالإنجليزي وبحروف صغيرة، مثلاً `expenses/`.
2. جواه ملف `page.tsx`:

```tsx
import { apiSafe } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default async function ExpensesPage() {
  const rows = (await apiSafe<any[]>('/finance/fees')) ?? [];
  return (
    <div className="space-y-4">
      <header>
        <div className="kicker">المالية</div>
        <h1 className="display mt-2 text-[28px]">المصاريف</h1>
      </header>
      <section className="card card-pad">
        {rows.length === 0 ? <p className="muted text-sm">مفيش بيانات.</p> : null}
      </section>
    </div>
  );
}
```

3. ضيف لينك في القائمة الجانبية: `apps/web/app/(app)/layout.tsx` — فيه مصفوفة `NAV` فيها `{ href, label, icon }`. ضيف سطر واحد وخلاص.
4. لو الصفحة محتاجة حفظ بيانات، اعمل «فعل» في `apps/web/app/actions/` في الملف اللي بيخص المجال، وصدّره من `index.ts` (المجلد بيصدّر كل حاجة أوتوماتيك).

---

## ٤. عايز تضيف حقل جديد في الداتابيز؟

الترتيب مهم — متعملهوش بغير الترتيب ده:

1. **عدّل الشكل:** `database/schema/schema.prisma` — ضيف الحقل جوه الموديل:
   ```prisma
   model Client {
     // ...
     nationalId String?   // الرقم القومي (اختياري)
   }
   ```
2. **اعمل مايغريشن جديد** (مش تعدّل القديم أبدًا):
   ```bash
   mkdir -p database/migrations/0022_client_national_id
   ```
   واكتب في `database/migrations/0022_client_national_id/migration.sql`:
   ```sql
   ALTER TABLE "Client" ADD COLUMN "nationalId" TEXT;
   ```
3. **حدّث عميل Prisma:**
   ```bash
   npx prisma generate --schema database/schema/schema.prisma
   ```
4. **طبّق على داتابيز التطوير:**
   ```bash
   PGLITE_DIR=.pglite npx tsx scripts/init-dev-db.ts
   ```
5. **استخدمه في الـAPI:** في `apps/api/src/clients/clients.service.ts` ضيف الحقل لما تنشئ/تعدّل، وفي الشاشة ضيف `<input name="nationalId" />` جوه الفورم.

> **قاعدة ذهبية:** أي مايغريشن اتطبّق مرة، ميتعدّلش تاني. لو غلطت، اعمل مايغريشن جديد بيصلّح الغلط.

---

## ٥. عايز تغيّر لون؟

كل الألوان في مكان واحد: `apps/web/app/globals.css` في أول الملف (متغيرات CSS).

```css
:root {
  --navy: #0B1F3A;    /* الكحلي الأساسي */
  --gold: #C8A24A;    /* الذهبي */
  --ivory: #F7F4EC;   /* أرضية الصفحات */
  --line: ...;        /* لون الخطوط الفاصلة */
}
```

غيّر القيمة واحفظ. لو محتاج درجة أغمق/أفتح، فيه متغيرات للوضع الليلي تحتيهم — عدّل الاتنين مع بعض.

**تحذير واحد:** الذهبي على أرضية فاتحة مش مقروء لوحده؛ النصوص الذهبية بتستخدم `#8A6A21` (فاتح) و`#E2C583` (غامق). متغيّرش دول للـ`#C8A24A` وإلا النص هيبقى مش مقروء.

---

## ٦. الاتفاقات (Conventions)

| الحاجة | المكان | التسمية |
| --- | --- | --- |
| شاشة | `apps/web/app/(app)/<اسم>/page.tsx` | مجلد بحروف صغيرة، إنجليزي |
| قطعة واجهة قابلة للتكرار | `apps/web/components/` | `PascalCase.tsx` (مثال `SignaturePad.tsx`) |
| فعل فورم (حفظ/حذف) | `apps/web/app/actions/<المجال>.ts` | `saveSomethingAction` / `deleteSomethingAction` |
| نقطة API | `apps/api/src/<المجال>/<المجال>.controller.ts` | `@Controller('clients')` |
| منطق المجال | نفس المجلد `<المجال>.service.ts` | دالة باسم الفعل: `create`, `update`, `archive` |
| تعديل داتابيز | `database/migrations/NNNN_اسم_قصير/migration.sql` | رقم متزايد + اسم بشرطات سفلية |
| سكربت تشغيلي | `scripts/` | اسم بيقول بيعمل إيه |
| نص عربي على الشاشة | جوه الشاشة نفسها | لهجة مصرية، مخاطبة مذكرة |

**قواعد بتحمي المشروع:**
- أي تعديل على بيانات لازم يمر على `AuditService.log` — التدقيق مش اختياري.
- أي فحص صلاحية بيتعمل **في السيرفر** (`@Permissions('case:read')`)، الواجهة بتخفي بس.
- التواريخ بتتخزن UTC وبتتعرض بتوقيت القاهرة (`apps/web/lib/format.ts`).
- الملفات الكبيرة بتتقسم بالمجال، مش بالسطر: لو ملف بقى أكتر من ~٣٠٠ سطر، غالبًا فيه أكتر من مسؤولية.

---

## ٧. التشغيل على جهازك

```bash
# ١) مرة واحدة
npm install
cp deploy/env.example .env        # واملا JWT_SECRET و ADMIN_PASSWORD

# ٢) داتابيز التطوير + البيانات
npx prisma generate --schema database/schema/schema.prisma
PGLITE_DIR=.pglite npx tsx scripts/init-dev-db.ts
ADMIN_PASSWORD='Admin@12345' PGLITE_DIR=.pglite npx tsx database/seeds/seed.ts

# ٣) الخادم (نافذة أولى)
PGLITE_DIR=.pglite JWT_SECRET=devsecret123 PORT=4000 npm run dev:api

# ٤) الموقع (نافذة تانية)
API_URL=http://localhost:4000/api npm run dev:web
# افتح http://localhost:3000
```

## ٨. الاختبارات

```bash
ADMIN_PASSWORD='Admin@12345' npm test
```

- لازم تطلع كلها خضراء قبل أي كوميت.
- الاختبارات بتشتغل على داتابيز حقيقية مؤقتة (PGlite) وبتستخدم الـAPI نفسه — مش mocks.
- لو فشل اختبار، الرسالة بتقول رقم السطر والملف. صلّح الكود مش الاختبار (إلا لو الاختبار نفسه غلط).
- **قبل الاختبارات:** اقفل أي Chrome شغال لو الجهاز ذاكرته قليلة (`pkill -f chrome`).

---

## ٩. لما تحتاج مساعدة

- الحاجة اللي بتشرح «إزاي النظام مفروض يشتغل»: `docs/ARCHITECTURE.md`
- النشر على سيرفر: `docs/RUNBOOK-VPS.md`
- شكل البيانات كامل: `database/schema/schema.prisma` (أحسن مرجع، فيه تعليقات)
