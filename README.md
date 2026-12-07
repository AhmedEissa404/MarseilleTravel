<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Marseille Travel (مارسيليا تراڤيل)

منظومة إدارة رحلات الجامعات، المشاوير، تشغيل الفنادق والجاز، صيانة السيارات، ومحفظة الحسابات الأسبوعية.

## تشغيل المشروع محلياً (Run Locally)

### المتطلبات (Prerequisites)
- [Node.js](https://nodejs.org/) (الإصدار 18 أو 20 أو 22)
- npm (يأتي مدمجاً مع Node.js)

### خطوات التثبيت والتشغيل السريع (Quick Start):

1. **تثبيت الحزم والمكتبات:**
   ```bash
   npm install
   ```

2. **تشغيل المشروع:**
   ```bash
   npm run dev
   ```

3. **فتح المنظومة في المتصفح:**
   افتح الرابط التالي في المتصفح:
   `http://localhost:3000`

### بناء النسخة النهائية للإنتاج (Production Build):
```bash
npm run build
npm run preview
```

## إعدادات الدخول والبيانات (Configuration)

- **بيانات الدخول (اسم المستخدم / كلمة المرور / رمز المدير):** لم تعد مكتوبة داخل كود الواجهة.
  التطبيق يقرأها بالترتيب من:
  1. ملف `public/config.js` (يُقدَّم مع الموقع كما هو، ويمكن تعديله على الاستضافة بدون إعادة بناء).
  2. متغيرات البيئة `VITE_ADMIN_USERNAME` / `VITE_ADMIN_PASSWORD` / `VITE_MANAGER_PIN`.
  3. القيم الافتراضية القديمة (حتى لا يُقفل الدخول على أي نشر حالي).

  مثال لمحتوى `public/config.js`:
  ```js
  window.__MARSILIA_AUTH__ = {
    adminUsername: 'admin',
    adminPassword: 'كلمة-مرور-جديدة',
    managerPin: '0000',
  };
  ```

  تنبيه: هذه بوابة دخول في الواجهة فقط. الحماية الحقيقية للبيانات تكون بسياسات
  RLS على Supabase + Supabase Auth (بند منفصل في خطة الإصلاح).

- **جدول الحسابات الأسبوعية (weekly_settlements):** إذا كانت قاعدة البيانات منشأة قبل هذا
  التحديث، شغّل كود `WEEKLY_SETTLEMENTS_SQL` مرة واحدة في Supabase SQL Editor (نفس الكود
  موجود أيضاً داخل `supabase_schema.sql`).

- **طابور الحفظ (Write Queue):** أي تعديل لا يصل للسحابة يُحفظ على الجهاز ويُعاد إرساله
  تلقائياً عند رجوع الاتصال، ويظهر عدّاده في شريط الحالة أسفل الشاشة.
