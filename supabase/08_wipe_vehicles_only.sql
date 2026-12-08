-- ============================================================================
-- Marseille Travel - تفريغ داتا العربيات والبداية من أول خالص
--
-- بيتشغّل مرة واحدة: Supabase -> SQL Editor -> New query -> الصق الملف كله -> Run
--
-- اللي بيعمله:
--   1) بيطبع عدّاد كل جدول قبل المسح.
--   2) بيفضّي جدول العربيات (vehicles) بالكامل.
--   3) بيصفّر "العربية الافتراضية" في جدول السواقين.
--   4) بيطبع نفس العدّاد بعد المسح جنب اللي قبله، عشان تشوف بعينك إيه اللي
--      اتمسح وإيه اللي مالمسوش.
--
-- اللي مش بيلمسه خالص: المشاوير (operations)، مصاريف السواقين، الصيانة،
-- الفواتير، المحفظة، الدفعات، الحسابات الأسبوعية، سيارات الخارج، الفنادق،
-- البنزينة، السواقين أنفسهم، الجامعات، إعدادات التطبيق.
-- الجزء الاختياري اللي بيمسح تاريخ العربيات موجود تحت ومقفول (معلّم بـ--).
--
-- أمان: الملف كله جوه معاملة واحدة (begin ... commit). لو أي سطر طلع خطأ،
-- Postgres بيلغي الكل وبيرجع زي ما كان، ومفيش حاجة بتتمسح.
--
-- قبل ما تشغّله: خد نسخة. من التطبيق: الإعدادات -> النسخ الاحتياطي -> تنزيل
-- نسخة، أو من Supabase -> Database -> Backups.
--
-- بعد ما تشغّله: افتح التطبيق -> الإعدادات -> "مسح وتصفير البيانات القديمة" ->
-- "مسح بيانات سكشن معين فقط" -> اختر "سيارات وأتوبيسات الأسطول" -> سيب علامة
-- "تضمين الحذف من سحابة Supabase" فاضية -> مسح.
-- من غير الخطوة دي التطبيق بيرفع نسخته المحلية من العربيات على السحابة تاني
-- أول ما تفتحه، واللغبطة ترجع.
-- ============================================================================

begin;

-- 0) تأكد إن جدول العربيات موجود، ولو مش موجود اطلع برسالة واضحة
do $$
begin
  if to_regclass('public.vehicles') is null then
    raise exception 'جدول vehicles مش موجود في قاعدة البيانات دي';
  end if;
end $$;

-- 1) العدّاد قبل
create temp table _before as
          select 'vehicles'::text                    as tbl, count(*)::bigint as n from public.vehicles
union all select 'drivers',                                count(*) from public.drivers
union all select 'operations',                             count(*) from public.operations
union all select 'driver_expenses',                        count(*) from public.driver_expenses
union all select 'maintenance',                            count(*) from public.maintenance
union all select 'invoices',                               count(*) from public.invoices
union all select 'fuel_station_oil_entries',               count(*) from public.fuel_station_oil_entries
union all select 'hotel_vehicle_expenses',                 count(*) from public.hotel_vehicle_expenses
union all select 'hotel_work',                             count(*) from public.hotel_work
union all select 'hotel_fuel',                             count(*) from public.hotel_fuel
union all select 'wallet_transactions',                    count(*) from public.wallet_transactions
union all select 'driver_payments',                        count(*) from public.driver_payments
union all select 'weekly_settlements',                     count(*) from public.weekly_settlements
union all select 'external_weekly_settlements',            count(*) from public.external_weekly_settlements
union all select 'universities',                           count(*) from public.universities;

-- 2) المسح: العربيات بس
delete from public.vehicles;

-- السواقين بيفضلوا زي ما هم، بس بنشيل اسم العربية الافتراضية اللي كانت مربوطة
-- بعربية اتمسحت.
update public.drivers
   set default_vehicle_id = ''
 where coalesce(default_vehicle_id, '') <> '';

-- 3) اختياري (مقفول): مسح تاريخ العربيات كمان.
-- ده بيمسح فلوس مسجّلة بالفعل (مشاوير ودخل، مصاريف، صيانة، فواتير، دفعات
-- سواقين، حسابات أسبوعية). متفتحهوش إلا لو إنت متأكد إن كل اللي اتسجل ده
-- تجارب قديمة مش عايزها. لو فتحته، شيل علامة -- من السطور اللي إنت عايزها بس.
--
-- delete from public.hotel_vehicle_expenses;
-- delete from public.hotel_fuel;
-- delete from public.hotel_work;
-- delete from public.fuel_station_oil_entries;
-- delete from public.fuel_station_payments;
-- delete from public.invoices;
-- delete from public.maintenance;
-- delete from public.driver_expenses;
-- delete from public.operations;
-- delete from public.driver_payments;
-- delete from public.weekly_settlements;
-- delete from public.external_weekly_settlements;

-- 4) العدّاد بعد + المقارنة في جدول واحد
select b.tbl                as "الجدول",
       b.n                  as "قبل",
       a.n                  as "بعد",
       (b.n - a.n)          as "اتمسح"
from _before b
join (
            select 'vehicles'::text            as tbl, count(*)::bigint as n from public.vehicles
  union all select 'drivers',                            count(*) from public.drivers
  union all select 'operations',                         count(*) from public.operations
  union all select 'driver_expenses',                    count(*) from public.driver_expenses
  union all select 'maintenance',                        count(*) from public.maintenance
  union all select 'invoices',                           count(*) from public.invoices
  union all select 'fuel_station_oil_entries',           count(*) from public.fuel_station_oil_entries
  union all select 'hotel_vehicle_expenses',             count(*) from public.hotel_vehicle_expenses
  union all select 'hotel_work',                         count(*) from public.hotel_work
  union all select 'hotel_fuel',                         count(*) from public.hotel_fuel
  union all select 'wallet_transactions',                count(*) from public.wallet_transactions
  union all select 'driver_payments',                    count(*) from public.driver_payments
  union all select 'weekly_settlements',                 count(*) from public.weekly_settlements
  union all select 'external_weekly_settlements',        count(*) from public.external_weekly_settlements
  union all select 'universities',                       count(*) from public.universities
) a on a.tbl = b.tbl
order by b.tbl;

commit;
