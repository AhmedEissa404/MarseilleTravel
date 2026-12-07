
-- تفعيل إضافات الـ UUID والتشفير
create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- ==============================================================================
-- تنظيف الجداول الملغاة أو القديمة غير المستخدمة
-- ==============================================================================
DROP TABLE IF EXISTS oil_entries CASCADE;

-- ==============================================================================
-- 1. جدول الجامعات وخطوط العمل (universities)
-- ==============================================================================
create table if not exists universities (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 2. جدول السائقين (drivers)
-- ==============================================================================
create table if not exists drivers (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  phone text default '',
  default_vehicle_id text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 3. جدول أسطول السيارات (vehicles)
-- ==============================================================================
create table if not exists vehicles (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  plate_number text default '',
  driver_id text default '',
  university_id text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 4. جدول التشغيل اليومي لسيارات الجامعة (operations)
-- ==============================================================================
create table if not exists operations (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  driver_id text not null,
  vehicle_id text not null,
  university_id text default '',
  operation_type text not null default 'university',
  description text default '',
  fuel_liters numeric default 0,
  oil_jerricans text default '', -- الزيت بالجركن (1 = 1 جركن)
  oil_liters text default '', -- للتوافق مع البيانات السابقة
  oil_size text default 'large', -- حجم جركن الزيت: large (كبير) أو small (صغير)
  fuel_price_per_liter numeric default 0,
  fuel_smoke_per_liter numeric default 0, -- دخان لكل لتر
  operation_amount numeric not null default 0,
  driver_amount numeric not null default 0,
  toll_amount numeric not null default 0,
  net_operation numeric not null default 0,
  is_settled boolean default false, -- هل حساب هذا اليوم خالص (علامة الصح)
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 5. جدول مصاريف السائقين من جيبهم (driver_expenses)
-- ==============================================================================
create table if not exists driver_expenses (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  driver_id text not null,
  vehicle_id text not null,
  category text default '',
  description text default '',
  amount numeric not null default 0,
  receipt_url text default '',
  status text default 'pending', -- 'pending' أو 'approved' أو 'rejected' أو 'paid'
  is_paid boolean default false,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 6. جدول الصيانة وورش الإصلاح (maintenance)
-- ==============================================================================
create table if not exists maintenance (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  vehicle_id text not null,
  workshop text default '',
  type text default '',
  description text default '',
  amount numeric not null default 0,
  invoice_url text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 7. جدول الفواتير ومطالبات الجهات (invoices)
-- ==============================================================================
create table if not exists invoices (
  id text primary key default gen_random_uuid()::text,
  invoice_number text default '',
  date date not null,
  due_date date,
  client_name text default '',
  client_type text default 'university',
  workshop text default '',
  vehicle_id text default '',
  description text default '',
  amount numeric default 0,
  total_amount numeric default 0,
  paid_amount numeric default 0,
  remaining_amount numeric default 0,
  invoice_image_url text default '',
  status text default 'unpaid',
  paid_at timestamp with time zone,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 8. جدول الخزينة والمحفظة النقدية - فودافون كاش (wallet_transactions)
-- ==============================================================================
create table if not exists wallet_transactions (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  type text not null default 'in', -- 'in' أو 'out' أو 'إضافة' أو 'سحب' أو 'خصم'
  category text default '',
  amount numeric not null default 0,
  service_fee numeric default 0,
  description text default '',
  recipient_or_source text default '',
  driver_id text default '',
  balance_after numeric default 0,
  order_seq integer default 0,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 9. جدول دفعات وقبض وسلف السائقين (driver_payments)
-- ==============================================================================
create table if not exists driver_payments (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  driver_id text not null,
  amount numeric not null default 0,
  payment_method text default 'نقدي',
  wallet_transaction_id text default '',
  description text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 9.b جدول الحسابات الأسبوعية المحفوظة (weekly_settlements)
-- ==============================================================================
create table if not exists weekly_settlements (
  id text primary key default gen_random_uuid()::text,
  driver_id text not null,
  start_date date not null,
  end_date date not null,
  settled_at text default '',
  gross_due numeric default 0,
  advances_deducted numeric default 0,
  advances_carried_over numeric default 0,
  net_paid numeric default 0,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

create index if not exists idx_weekly_settlements_driver on weekly_settlements(driver_id);
create index if not exists idx_weekly_settlements_range on weekly_settlements(start_date, end_date);

-- ==============================================================================
-- 10. جدول شغل الفنادق - حساب الأيام واليوميات والعمال (hotel_work)
-- ==============================================================================
create table if not exists hotel_work (
  id text primary key default gen_random_uuid()::text,
  worker_name text not null,
  driver_id text default '',
  hotel_name text not null,
  vehicle_name text default '',
  start_date date not null,
  end_date date not null,
  days_count numeric not null default 1,
  daily_rate numeric not null default 0,
  monthly_salary numeric default 0,
  calculation_mode text default 'daily', -- 'daily' أو 'monthly'
  total_amount numeric not null default 0,
  payout_date date,
  paid_amount numeric not null default 0,
  remaining_amount numeric not null default 0,
  status text not null default 'pending', -- 'pending' أو 'partially_paid' أو 'paid'
  is_vacation boolean default false,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 11. جدول تفويل الجاز والسولار لشغل الفنادق (hotel_fuel)
-- ==============================================================================
create table if not exists hotel_fuel (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  worker_name text not null,
  driver_id text default '',
  hotel_name text default '',
  vehicle_name text default '',
  fuel_liters numeric not null default 0,
  fuel_price_per_liter numeric default 0,
  fuel_smoke_per_liter numeric default 0,
  fuel_smoke_amount numeric default 0,
  total_cost numeric not null default 0,
  paid_by text default 'نقدي',
  station_name text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 12. جدول مصاريف وطلبات سيارات الفنادق (hotel_vehicle_expenses)
-- ==============================================================================
create table if not exists hotel_vehicle_expenses (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  hotel_name text not null,
  vehicle_id text default '',
  vehicle_name text not null,
  driver_id text default '',
  driver_name text default '',
  expense_type text default 'صيانة / طلبات',
  description text not null default '',
  amount numeric not null default 0,
  paid_by text default 'عهدة الفندق',
  receipt_url text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 13. حساب البنزينة ومحطة الوقود (Gas Station Accounting)
-- ==============================================================================

-- أ) إعدادات ورصيد المحطة السابق وأسعار السولار والزيوت
create table if not exists fuel_station_settings (
  id text primary key default 'default',
  station_name text not null default 'محطة موبيل اجا',
  opening_balance numeric not null default 0,
  opening_balance_date date default '2026-10-10',
  fuel_price_per_liter numeric not null default 20.5,
  smoke_price_per_liter numeric default 0.20,
  oil_price_per_jerrican numeric default 0,
  oil_price_small_jerrican numeric default 0,
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

-- ب) دفعات وسداد المحطة
create table if not exists fuel_station_payments (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  amount numeric not null default 0,
  payment_method text default 'كاش عن طريق احمد',
  details text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ج) استهلاك جراكن الزيت للسيارات من المحطة
create table if not exists fuel_station_oil_entries (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  vehicle_id text not null,
  driver_id text default '',
  jerricans_count numeric not null default 0,
  oil_size text default 'large', -- large (كبير) أو small (صغير)
  price_per_jerrican numeric not null default 0,
  total_price numeric not null default 0,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 14. جدول سجلات المزامنة السحابية اليومية (sync_logs)
-- ==============================================================================
create table if not exists sync_logs (
  id text primary key,
  sync_type text not null default 'google_drive_daily',
  target_folder text default '',
  month text not null,
  total_records integer default 0,
  status text not null default 'success',
  details jsonb default '{}'::jsonb,
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 15. جدول إعدادات التطبيق العامة (app_settings)
-- ==============================================================================
create table if not exists app_settings (
  key text primary key,
  value text default '',
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- ترقية تلقائية للجداول القائمة (Automatic Schema Migration)
-- لضمان إضافة أي حقول جديدة لقواعد البيانات الحالية دون فقدان أي بيانات سابقة
-- ==============================================================================

-- 1. ترقية وتوافق أعمدة الزيت في جدول operations
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'operations' AND column_name = 'oil_liters'
    ) AND NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'operations' AND column_name = 'oil_jerricans'
    ) THEN
        ALTER TABLE operations RENAME COLUMN oil_liters TO oil_jerricans;
    END IF;

    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'operations' AND column_name = 'oil_jerricans'
    ) THEN
        ALTER TABLE operations ADD COLUMN oil_jerricans text DEFAULT '';
    END IF;
END $$;

alter table if exists operations add column if not exists oil_liters text default '';
alter table if exists operations add column if not exists oil_size text default 'large';
alter table if exists operations add column if not exists fuel_smoke_per_liter numeric default 0;
alter table if exists operations add column if not exists fuel_price_per_liter numeric default 0;
alter table if exists operations add column if not exists toll_amount numeric default 0;
alter table if exists operations add column if not exists net_operation numeric default 0;
alter table if exists operations add column if not exists is_settled boolean default false;
alter table if exists operations add column if not exists university_id text default '';
alter table if exists operations add column if not exists operation_type text default 'university';
alter table if exists operations add column if not exists notes text default '';

-- 2. ترقية السائقين والسيارات
alter table if exists drivers add column if not exists phone text default '';
alter table if exists drivers add column if not exists default_vehicle_id text default '';
alter table if exists drivers add column if not exists notes text default '';

alter table if exists vehicles add column if not exists plate_number text default '';
alter table if exists vehicles add column if not exists driver_id text default '';
alter table if exists vehicles add column if not exists university_id text default '';
alter table if exists vehicles add column if not exists notes text default '';

-- 3. ترقية مصاريف السائقين والصيانة
alter table if exists driver_expenses add column if not exists category text default '';
alter table if exists driver_expenses add column if not exists receipt_url text default '';
alter table if exists driver_expenses add column if not exists status text default 'pending';
alter table if exists driver_expenses add column if not exists is_paid boolean default false;
alter table if exists driver_expenses add column if not exists notes text default '';

alter table if exists maintenance add column if not exists workshop text default '';
alter table if exists maintenance add column if not exists type text default '';
alter table if exists maintenance add column if not exists invoice_url text default '';
alter table if exists maintenance add column if not exists notes text default '';

-- 4. ترقية الفواتير والخزينة والدفعات
alter table if exists invoices add column if not exists invoice_number text default '';
alter table if exists invoices add column if not exists due_date date;
alter table if exists invoices add column if not exists client_name text default '';
alter table if exists invoices add column if not exists client_type text default 'university';
alter table if exists invoices alter column client_type set default 'university';
alter table if exists invoices add column if not exists workshop text default '';
alter table if exists invoices add column if not exists vehicle_id text default '';
alter table if exists invoices add column if not exists total_amount numeric default 0;
alter table if exists invoices add column if not exists paid_amount numeric default 0;
alter table if exists invoices add column if not exists remaining_amount numeric default 0;
alter table if exists invoices add column if not exists invoice_image_url text default '';
alter table if exists invoices add column if not exists status text default 'unpaid';
alter table if exists invoices add column if not exists paid_at timestamp with time zone;
alter table if exists invoices add column if not exists notes text default '';

alter table if exists wallet_transactions add column if not exists category text default '';
alter table if exists wallet_transactions add column if not exists recipient_or_source text default '';
alter table if exists wallet_transactions add column if not exists driver_id text default '';
alter table if exists wallet_transactions add column if not exists balance_after numeric default 0;
alter table if exists wallet_transactions add column if not exists order_seq integer default 0;
alter table if exists wallet_transactions add column if not exists service_fee numeric default 0;
alter table if exists wallet_transactions add column if not exists notes text default '';

alter table if exists driver_payments add column if not exists payment_method text default 'نقدي';
alter table if exists driver_payments add column if not exists wallet_transaction_id text default '';
alter table if exists driver_payments add column if not exists description text default '';
alter table if exists driver_payments add column if not exists notes text default '';

-- 5. ترقية جداول الفنادق
alter table if exists hotel_work add column if not exists driver_id text default '';
alter table if exists hotel_work add column if not exists vehicle_name text default '';
alter table if exists hotel_work add column if not exists monthly_salary numeric default 0;
alter table if exists hotel_work add column if not exists calculation_mode text default 'daily';
alter table if exists hotel_work add column if not exists payout_date date;
alter table if exists hotel_work add column if not exists is_vacation boolean default false;
alter table if exists hotel_work add column if not exists notes text default '';

alter table if exists hotel_fuel add column if not exists driver_id text default '';
alter table if exists hotel_fuel add column if not exists hotel_name text default '';
alter table if exists hotel_fuel add column if not exists vehicle_name text default '';
alter table if exists hotel_fuel add column if not exists fuel_price_per_liter numeric default 0;
alter table if exists hotel_fuel add column if not exists fuel_smoke_per_liter numeric default 0;
alter table if exists hotel_fuel add column if not exists fuel_smoke_amount numeric default 0;
alter table if exists hotel_fuel add column if not exists paid_by text default 'نقدي';
alter table if exists hotel_fuel add column if not exists station_name text default '';
alter table if exists hotel_fuel add column if not exists notes text default '';

alter table if exists hotel_vehicle_expenses add column if not exists vehicle_id text default '';
alter table if exists hotel_vehicle_expenses add column if not exists driver_id text default '';
alter table if exists hotel_vehicle_expenses add column if not exists driver_name text default '';
alter table if exists hotel_vehicle_expenses add column if not exists paid_by text default 'عهدة الفندق';
alter table if exists hotel_vehicle_expenses add column if not exists receipt_url text default '';
alter table if exists hotel_vehicle_expenses add column if not exists notes text default '';

-- 6. ترقية جدول إعدادات ومحطة البنزين والزيوت
alter table if exists fuel_station_settings add column if not exists smoke_price_per_liter numeric default 0.20;
alter table if exists fuel_station_settings add column if not exists oil_price_small_jerrican numeric default 0;
alter table if exists fuel_station_settings alter column opening_balance set default 0;

alter table if exists fuel_station_oil_entries add column if not exists oil_size text default 'large';
alter table if exists fuel_station_oil_entries add column if not exists driver_id text default '';
alter table if exists fuel_station_oil_entries add column if not exists notes text default '';

-- ==============================================================================
-- فك القيود المعطلة (Foreign Keys & Check Constraints)
-- يمنع حدوث أي أخطاء أثناء الحفظ أو الحذف أو التعديل حتى مع عدم وجود تسلسل مسبق
-- ==============================================================================
alter table if exists operations drop constraint if exists operations_driver_id_fkey;
alter table if exists operations drop constraint if exists operations_vehicle_id_fkey;
alter table if exists operations drop constraint if exists operations_university_id_fkey;
alter table if exists driver_expenses drop constraint if exists driver_expenses_driver_id_fkey;
alter table if exists driver_expenses drop constraint if exists driver_expenses_vehicle_id_fkey;
alter table if exists maintenance drop constraint if exists maintenance_vehicle_id_fkey;
alter table if exists invoices drop constraint if exists invoices_vehicle_id_fkey;
alter table if exists wallet_transactions drop constraint if exists wallet_transactions_driver_id_fkey;
alter table if exists driver_payments drop constraint if exists driver_payments_driver_id_fkey;
alter table if exists driver_payments drop constraint if exists driver_payments_wallet_transaction_id_fkey;
alter table if exists vehicles drop constraint if exists vehicles_driver_id_fkey;
alter table if exists vehicles drop constraint if exists vehicles_university_id_fkey;
alter table if exists fuel_station_oil_entries drop constraint if exists fuel_station_oil_entries_vehicle_id_fkey;
alter table if exists fuel_station_oil_entries drop constraint if exists fuel_station_oil_entries_driver_id_fkey;

alter table if exists wallet_transactions drop constraint if exists wallet_transactions_type_check;
alter table if exists operations drop constraint if exists operations_operation_type_check;
alter table if exists invoices drop constraint if exists invoices_status_check;
alter table if exists driver_payments drop constraint if exists driver_payments_payment_method_check;
alter table if exists hotel_work drop constraint if exists hotel_work_status_check;

-- فك قيود NOT NULL الصارمة على الحقول الاختيارية القديمة
alter table if exists drivers alter column phone drop not null;
alter table if exists vehicles alter column plate_number drop not null;
alter table if exists maintenance alter column workshop drop not null;
alter table if exists maintenance alter column type drop not null;
alter table if exists invoices alter column workshop drop not null;
alter table if exists wallet_transactions alter column recipient_or_source drop not null;
alter table if exists driver_payments alter column payment_method drop not null;
alter table if exists driver_payments alter column description drop not null;

-- ==============================================================================
-- الفهارس لسرعة البحث وتصفية التقارير (Performance Indexes)
-- ==============================================================================
create index if not exists idx_operations_date on operations(date);
create index if not exists idx_operations_date_desc on operations(date desc, created_at desc);
create index if not exists idx_operations_driver on operations(driver_id);
create index if not exists idx_operations_driver_date on operations(driver_id, date desc);
create index if not exists idx_operations_vehicle on operations(vehicle_id);
create index if not exists idx_operations_vehicle_date on operations(vehicle_id, date desc);

create index if not exists idx_driver_expenses_date on driver_expenses(date);
create index if not exists idx_driver_expenses_driver on driver_expenses(driver_id);
create index if not exists idx_driver_expenses_driver_date on driver_expenses(driver_id, date desc);

create index if not exists idx_maintenance_date on maintenance(date);
create index if not exists idx_maintenance_vehicle on maintenance(vehicle_id);
create index if not exists idx_maintenance_vehicle_date on maintenance(vehicle_id, date desc);

create index if not exists idx_invoices_date on invoices(date);
create index if not exists idx_invoices_vehicle on invoices(vehicle_id);

create index if not exists idx_wallet_date on wallet_transactions(date);
create index if not exists idx_wallet_date_desc on wallet_transactions(date desc, created_at desc);
create index if not exists idx_wallet_type on wallet_transactions(type);

create index if not exists idx_driver_payments_driver on driver_payments(driver_id);
create index if not exists idx_driver_payments_driver_date on driver_payments(driver_id, date desc);

create index if not exists idx_hotel_work_dates on hotel_work(start_date, end_date);
create index if not exists idx_hotel_work_worker on hotel_work(worker_name);
create index if not exists idx_hotel_fuel_date on hotel_fuel(date);
create index if not exists idx_hotel_vehicle_expenses_date on hotel_vehicle_expenses(date);

create index if not exists idx_fuel_station_payments_date on fuel_station_payments(date);
create index if not exists idx_fuel_station_oil_date on fuel_station_oil_entries(date);
create index if not exists idx_fuel_station_oil_vehicle on fuel_station_oil_entries(vehicle_id);

-- ==============================================================================
-- سياسات الأمان والحماية (Row Level Security - RLS)
-- تفعيل RLS وسماح كامل بعمليات التطبيق مع الحفاظ على الأمان
-- ==============================================================================
alter table if exists universities enable row level security;
alter table if exists drivers enable row level security;
alter table if exists vehicles enable row level security;
alter table if exists operations enable row level security;
alter table if exists driver_expenses enable row level security;
alter table if exists maintenance enable row level security;
alter table if exists invoices enable row level security;
alter table if exists wallet_transactions enable row level security;
alter table if exists driver_payments enable row level security;
alter table if exists weekly_settlements enable row level security;
alter table if exists hotel_work enable row level security;
alter table if exists hotel_fuel enable row level security;
alter table if exists hotel_vehicle_expenses enable row level security;
alter table if exists fuel_station_settings enable row level security;
alter table if exists fuel_station_payments enable row level security;
alter table if exists fuel_station_oil_entries enable row level security;
alter table if exists sync_logs enable row level security;
alter table if exists app_settings enable row level security;

-- السماح الكامل بالقراءة والإضافة والتعديل والحذف لكافة الجداول
drop policy if exists "Allow all for universities" on universities;
create policy "Allow all for universities" on universities for all using (true) with check (true);

drop policy if exists "Allow all for drivers" on drivers;
create policy "Allow all for drivers" on drivers for all using (true) with check (true);

drop policy if exists "Allow all for vehicles" on vehicles;
create policy "Allow all for vehicles" on vehicles for all using (true) with check (true);

drop policy if exists "Allow all for operations" on operations;
create policy "Allow all for operations" on operations for all using (true) with check (true);

drop policy if exists "Allow all for driver_expenses" on driver_expenses;
create policy "Allow all for driver_expenses" on driver_expenses for all using (true) with check (true);

drop policy if exists "Allow all for maintenance" on maintenance;
create policy "Allow all for maintenance" on maintenance for all using (true) with check (true);

drop policy if exists "Allow all for invoices" on invoices;
create policy "Allow all for invoices" on invoices for all using (true) with check (true);

drop policy if exists "Allow all for wallet_transactions" on wallet_transactions;
create policy "Allow all for wallet_transactions" on wallet_transactions for all using (true) with check (true);

drop policy if exists "Allow all for driver_payments" on driver_payments;
create policy "Allow all for driver_payments" on driver_payments for all using (true) with check (true);

drop policy if exists "Allow all for weekly_settlements" on weekly_settlements;
create policy "Allow all for weekly_settlements" on weekly_settlements for all using (true) with check (true);

drop policy if exists "Allow all for hotel_work" on hotel_work;
create policy "Allow all for hotel_work" on hotel_work for all using (true) with check (true);

drop policy if exists "Allow all for hotel_fuel" on hotel_fuel;
create policy "Allow all for hotel_fuel" on hotel_fuel for all using (true) with check (true);

drop policy if exists "Allow all for hotel_vehicle_expenses" on hotel_vehicle_expenses;
create policy "Allow all for hotel_vehicle_expenses" on hotel_vehicle_expenses for all using (true) with check (true);

drop policy if exists "Allow all for fuel_station_settings" on fuel_station_settings;
create policy "Allow all for fuel_station_settings" on fuel_station_settings for all using (true) with check (true);

drop policy if exists "Allow all for fuel_station_payments" on fuel_station_payments;
create policy "Allow all for fuel_station_payments" on fuel_station_payments for all using (true) with check (true);

drop policy if exists "Allow all for fuel_station_oil_entries" on fuel_station_oil_entries;
create policy "Allow all for fuel_station_oil_entries" on fuel_station_oil_entries for all using (true) with check (true);

drop policy if exists "Allow all for sync_logs" on sync_logs;
create policy "Allow all for sync_logs" on sync_logs for all using (true) with check (true);

drop policy if exists "Allow all for app_settings" on app_settings;
create policy "Allow all for app_settings" on app_settings for all using (true) with check (true);

-- ==============================================================================
-- تعليقات توضيحية للأعمدة الرئيسية (Database Column Comments)
-- ==============================================================================
COMMENT ON COLUMN operations.oil_jerricans IS 'عدد جراكن الزيت المستهلكة في التشغيلة (جركن)';
COMMENT ON COLUMN operations.oil_size IS 'حجم جركن الزيت: large (كبير) أو small (صغير)';
COMMENT ON COLUMN fuel_station_settings.oil_price_small_jerrican IS 'سعر جركن الزيت الصغير في محطة الوقود';
COMMENT ON COLUMN fuel_station_settings.smoke_price_per_liter IS 'تكلفة دخان السولار لكل لتر';

-- ==============================================================================
-- كود سيارات الخارج (external_weekly_settlements)
-- ==============================================================================
create table if not exists external_weekly_settlements (
  id text primary key default 'current_week',
  title text not null default 'كشف حساب سيارات الخارج الأسبوعي',
  period text default '',
  week_start_date date,
  week_end_date date,
  days jsonb default '[]'::jsonb,
  owners jsonb default '[]'::jsonb,
  expenses jsonb default '[]'::jsonb,
  expenses_list jsonb default '[]'::jsonb,
  meetings_list jsonb default '[]'::jsonb,
  total_owners integer default 0,
  total_cars integer default 0,
  total_days integer default 0,
  grand_total_amount numeric default 0,
  total_expenses numeric default 0,
  grand_total_with_expenses numeric default 0,
  notes text default '',
  updated_at timestamp with time zone default timezone('utc'::text, now()),
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- سياسات الأمان والفهارس لجدول سيارات الخارج
alter table if exists external_weekly_settlements enable row level security;
drop policy if exists "Allow all for external_weekly_settlements" on external_weekly_settlements;
create policy "Allow all for external_weekly_settlements" on external_weekly_settlements for all using (true) with check (true);
create index if not exists idx_external_weekly_settlements_updated on external_weekly_settlements(updated_at desc);

COMMENT ON TABLE external_weekly_settlements IS 'كشف حساب وتصفية تشغيل سيارات ومقاولي الخارج الأسبوعي';




--------------------------------------------
-------------------------
----------------
--------
-----
----
-

-- 1. جدول حسابات سيارات الخارج الأسبوعية
CREATE TABLE IF NOT EXISTS public.external_weekly_settlements (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT 'كشف حساب سيارات الخارج الأسبوعي',
    period TEXT DEFAULT '',
    start_date TEXT DEFAULT '',
    days JSONB DEFAULT '[]'::jsonb,
    owners JSONB DEFAULT '[]'::jsonb,
    marsilia_owners JSONB DEFAULT '[]'::jsonb,
    expenses JSONB DEFAULT '[]'::jsonb,
    expenses_list JSONB DEFAULT '[]'::jsonb,
    meetings_list JSONB DEFAULT '[]'::jsonb,
    total_owners INTEGER DEFAULT 0,
    total_cars INTEGER DEFAULT 0,
    total_days INTEGER DEFAULT 0,
    grand_total_amount NUMERIC DEFAULT 0,
    total_expenses NUMERIC DEFAULT 0,
    grand_total_with_expenses NUMERIC DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 2. جدول أرشيف الأسابيع المحفوظة
CREATE TABLE IF NOT EXISTS public.external_weekly_archives (
    id TEXT PRIMARY KEY,
    week_id TEXT NOT NULL,
    title TEXT NOT NULL,
    period TEXT DEFAULT '',
    start_date TEXT DEFAULT '',
    total_owners INTEGER DEFAULT 0,
    total_cars INTEGER DEFAULT 0,
    total_days INTEGER DEFAULT 0,
    grand_total NUMERIC DEFAULT 0,
    week_data JSONB NOT NULL,
    saved_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- تفعيل صلاحيات الأمان والقراءة والكتابة
ALTER TABLE public.external_weekly_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_weekly_archives ENABLE ROW LEVEL SECURITY;

DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'external_weekly_settlements' AND policyname = 'Allow public full access to external_weekly_settlements'
    ) THEN
        CREATE POLICY "Allow public full access to external_weekly_settlements" 
        ON public.external_weekly_settlements FOR ALL USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'external_weekly_archives' AND policyname = 'Allow public full access to external_weekly_archives'
    ) THEN
        CREATE POLICY "Allow public full access to external_weekly_archives" 
        ON public.external_weekly_archives FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $$;

-- ==============================================================================
-- 16. جدول حجوزات الرحلات الخاصة والسياحة (trip_bookings)
-- ==============================================================================
create table if not exists trip_bookings (
  id text primary key default gen_random_uuid()::text,
  trip_start_date date not null,
  trip_end_date date not null,
  day_name text default '',
  route text not null,
  client_name text default '',
  client_phone text default '',
  vehicles_count integer default 1,
  assigned_vehicles jsonb default '[]'::jsonb,
  vehicle_rate numeric default 0,
  total_amount numeric default 0,
  deposit_amount numeric default 0,
  deposit_receiver text default '',
  remaining_amount numeric default 0,
  status text default 'confirmed',
  notes text default '',
  client_settlement_status text default 'not_received',
  created_at timestamp with time zone default timezone('utc'::text, now()),
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 17. جدول أسطول وسائقي الرحلات الخارجيين (trip_external_fleet)
-- ==============================================================================
create table if not exists trip_external_fleet (
  id text primary key default gen_random_uuid()::text,
  driver_name text not null,
  driver_phone text default '',
  vehicle_name text not null,
  plate_number text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- سياسات الوصول الحر لجميع العمليات (مطابقة لسياسات الجداول الأخرى في المنظومة)
alter table if exists trip_bookings enable row level security;
alter table if exists trip_external_fleet enable row level security;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'trip_bookings' AND policyname = 'Allow public full access to trip_bookings'
    ) THEN
        CREATE POLICY "Allow public full access to trip_bookings" 
        ON public.trip_bookings FOR ALL USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'trip_external_fleet' AND policyname = 'Allow public full access to trip_external_fleet'
    ) THEN
        CREATE POLICY "Allow public full access to trip_external_fleet" 
        ON public.trip_external_fleet FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $$;

-- فهارس تحسين سرعة البحث
create index if not exists idx_trip_bookings_dates on trip_bookings(trip_start_date, trip_end_date);
create index if not exists idx_trip_bookings_client on trip_bookings(client_name);

-- ==============================================================================
-- 18. فهارس تسريع الأداء والاستعلامات (Database Performance Optimization Indexes)
-- تسرع عمليات البحث والتصفية بحسب التواريخ والسائقين والسيارات بدون التأثير على البيانات الحالية
-- ==============================================================================
create index if not exists idx_operations_date_driver on operations(date desc, driver_id);
create index if not exists idx_operations_date_vehicle on operations(date desc, vehicle_id);
create index if not exists idx_operations_type_date on operations(operation_type, date desc);
create index if not exists idx_operations_is_settled on operations(is_settled, date desc);

create index if not exists idx_driver_expenses_date_driver on driver_expenses(date desc, driver_id);
create index if not exists idx_driver_expenses_status on driver_expenses(status, is_paid);

create index if not exists idx_driver_payments_date_driver on driver_payments(date desc, driver_id);

create index if not exists idx_wallet_transactions_date on wallet_transactions(date desc);

create index if not exists idx_maintenance_date_vehicle on maintenance(date desc, vehicle_id);
create index if not exists idx_fuel_station_payments_date on fuel_station_payments(date desc);
create index if not exists idx_fuel_station_oil_date on fuel_station_oil_entries(date desc, vehicle_id);