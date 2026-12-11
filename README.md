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

- **بيانات الدخول:** تسجيل الدخول بـ Supabase Auth (إيميل وكلمة مرور)، والصلاحيات من جدول `app_users` وسياسات RLS. لا يوجد اسم مستخدم مدير أو كلمة مرور أو PIN في الواجهة.

- **جدول الحسابات الأسبوعية (weekly_settlements):** إذا كانت قاعدة البيانات منشأة قبل هذا
  التحديث، شغّل كود `WEEKLY_SETTLEMENTS_SQL` مرة واحدة في Supabase SQL Editor (نفس الكود
  موجود أيضاً داخل `supabase_schema.sql`).

- **طابور الحفظ (Write Queue):** أي تعديل لا يصل للسحابة يُحفظ على الجهاز ويُعاد إرساله
  تلقائياً عند رجوع الاتصال، ويظهر عدّاده في شريط الحالة أسفل الشاشة.
