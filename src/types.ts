export interface University {
  id: string;
  name: string;
  notes?: string;
  created_at?: string;
}

export interface Driver {
  id: string;
  name: string;
  phone: string;
  default_vehicle_id?: string;
  notes?: string;
  created_at?: string;
}

export interface Vehicle {
  id: string;
  name: string;
  plate_number: string;
  driver_id?: string;
  university_id?: string;
  notes?: string;
  /** Oil tracking: change interval (km); null = default by vehicle name. */
  oil_interval_km?: number | null;
  /** Oil tracking: where this vehicle sets out from (ميت غمر / ميت العامل). */
  oil_origin?: string | null;
  created_at?: string;
}

/** One oil change for a vehicle; trips after this date count from zero. */
export interface OilChange {
  id: string;
  date: string;
  vehicle_id: string;
  notes?: string;
  created_at?: string;
}

export interface Operation {
  id: string;
  date: string; // YYYY-MM-DD
  driver_id: string;
  vehicle_id: string;
  university_id?: string;
  operation_type: 'university' | 'trip';
  description: string;      // مكان الرحلة / خط السير
  fuel_liters?: number;     // السولار باللتر (مثل 50 لتر)
  oil_liters?: number | string; // الزيت بالجركن (للتوافق القديم)
  oil_jerricans?: number | string; // الزيت بالجركن في Supabase (oil_jerricans)
  oil_size?: 'large' | 'small'; // حجم الزيت: كبير (افتراضي) أو صغير
  fuel_price_per_liter?: number; // سعر لتر السولار الأساسي
  fuel_smoke_per_liter?: number; // دخان لكل لتر (ج.م)
  driver_amount: number;    // قبض السائق
  toll_amount: number;      // الكارتة
  operation_amount: number; // سعر التشغيلة
  net_operation: number;    // صافي التشغيلة = operation_amount - (driver_amount + toll_amount)
  is_settled?: boolean;     // هل حساب هذا اليوم/التشغيلة خالص
  notes?: string;
  created_at?: string;
}

export interface DriverExpense {
  id: string;
  date: string; // YYYY-MM-DD
  driver_id: string;
  vehicle_id: string;
  category?: string;
  description: string;
  amount: number; // المبلغ المدفوع من جيب السائق
  receipt_url?: string;
  status?: 'paid' | 'unpaid' | 'pending' | 'approved' | 'rejected'; // حالة السداد: 'paid' (خالص/مدفوع) | 'unpaid' (غير خالص)
  is_paid?: boolean; // هل تم السداد للسائق وحسابه خالص أم لا
  notes?: string;
  created_at?: string;
}

export interface MaintenanceRecord {
  id: string;
  date: string;
  vehicle_id: string;
  workshop: string;
  type?: string; // اختياري - تم الاستغناء عنه لصالح كتابة تفاصيل الصيانة
  description: string;
  amount: number;
  notes?: string;
  created_at?: string;
}

export interface WalletTransaction {
  id: string;
  date: string;
  type: 'إضافة' | 'سحب' | 'in' | 'out' | 'خصم';
  category?: string;
  amount: number;
  service_fee?: number;
  description: string;
  recipient_or_source?: string;
  driver_id?: string;
  balance_after?: number;
  order_seq?: number;
  notes?: string;
  created_at?: string;
}

export interface DriverPayment {
  id: string;
  date: string;
  driver_id: string;
  amount: number;
  payment_method?: 'محفظة' | 'نقدي' | 'تحويل بنكي';
  wallet_transaction_id?: string;
  description?: string;
  notes?: string;
  settlement_id?: string;
  /** «تم السداد»: repaid in cash or deducted by a weekly settlement. */
  is_repaid?: boolean;
  /** Settlement that deducted this advance, if any. */
  deducted_settlement_id?: string;
  created_at?: string;
}

/** One row per registration, the way the collector sheets are written: the
 *  student, the subscription they took, what they paid, what is left, and who
 *  took the money. A subscription IS the registration row, not a separate
 *  name-and-amount line. */
export interface AcademicTerm {
  id: string;
  name: string;
  academic_year: string;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export type AcademicTermInput = Omit<AcademicTerm, 'created_at' | 'updated_at'>;

export interface StudentSubscription {
  id: string;
  term_id?: string | null;
  /** The name exactly as it is written on the statement. */
  student_name: string;
  /** رقم الطالب on the ID card. */
  student_number?: string;
  phone?: string;
  university?: string;
  /** جامعي / سكن / معيد */
  subscription_type?: string;
  /** البلد / مكان الركوب */
  town?: string;
  /** Legacy dispatch column. A subscription has NO ride time: new rows save ''. */
  time_slot?: string;
  /** سعر الاشتراك */
  amount: number;
  /** المبلغ المدفوع */
  paid_amount?: number;
  /** الجزء المدفوع بعد التسجيل (العمود المخفي في شيتات التحصيل). */
  later_paid_amount?: number;
  /** تاريخ آخر دفعة؛ null للقديم فيُستخدم تاريخ الاشتراك. */
  last_payment_date?: string | null;
  /** Dormant legacy column: payment is post only, no source is recorded. */
  source_channel?: string;
  receipt_url?: string;
  /** الصورة الشخصية من فورم الاشتراك، لعمل الكارنيه. */
  photo_url?: string;
  /** صورة بطاقة الهوية / البطاقة الجامعية من فورم الاشتراك. */
  id_photo_url?: string;
  /** حالة التسجيل كما في الشيت: خالص / عليه باقي / سحب اشتراك... */
  registration_status?: string;
  alert_note?: string;
  /** مفتاح ثابت لمنع تكرار نفس الصف عند إعادة استيراد الملف. */
  import_key?: string;
  /** Computed by the database: amount - paid_amount. Never written by hand. */
  remaining_amount?: number;
  payment_method?: string;
  /** Dormant legacy column: no receiver is recorded. */
  collected_by?: string;
  /** الكارنيه اتسلّم */
  id_card_delivered?: boolean;
  /** YYYY-MM-DD */
  date: string;
  description?: string;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface StudentWithdrawal {
  id: string;
  term_id?: string | null;
  subscription_id?: string | null;
  student_name: string;
  university?: string;
  paid_amount: number;
  refunded_amount: number;
  remaining_amount?: number;
  source_channel?: string;
  date?: string | null;
  notes?: string;
  import_key?: string;
  created_at?: string;
  updated_at?: string;
}
export type StudentWithdrawalInput = Omit<StudentWithdrawal, 'id' | 'created_at' | 'updated_at' | 'remaining_amount'> & { id?: string };

export interface UniversityExpense {
  id: string;
  term_id?: string | null;
  category: string;
  description?: string;
  amount: number;
  date?: string | null;
  week_label?: string;
  paid_by?: string;
  marseille_amount?: number | null;
  mohamed_amount?: number | null;
  notes?: string;
  import_key?: string;
  created_at?: string;
  updated_at?: string;
}
export type UniversityExpenseInput = Omit<UniversityExpense, 'id' | 'created_at' | 'updated_at'> & { id?: string };

/** بند مصاريف يضيفه أحمد بنفسه، وتاريخه يومي أو أسبوعي. */
export interface UniversityExpenseItem {
  id: string;
  term_id?: string | null;
  name: string;
  date_type: 'يومي' | 'أسبوعي';
  created_at?: string;
  updated_at?: string;
}
export type UniversityExpenseItemInput = Omit<UniversityExpenseItem, 'id' | 'created_at' | 'updated_at'> & { id?: string };

/** سحب شيك من حساب البريد: يخصم من رصيد الاشتراكات المدفوعة. */
export interface PostChequeWithdrawal {
  id: string;
  term_id?: string | null;
  date?: string | null;
  cheque_number: string;
  reason?: string;
  withdrawn_by?: string;
  amount: number;
  created_at?: string;
  updated_at?: string;
}
export type PostChequeWithdrawalInput = Omit<PostChequeWithdrawal, 'id' | 'created_at' | 'updated_at'> & { id?: string };

export interface ExternalDebt {
  id: string;
  term_id?: string | null;
  title: string;
  amount: number;
  date?: string | null;
  notes?: string;
  is_settled?: boolean;
  import_key?: string;
  created_at?: string;
  updated_at?: string;
}
export type ExternalDebtInput = Omit<ExternalDebt, 'id' | 'created_at' | 'updated_at'> & { id?: string };

export interface FormRegistration {
  id: string;
  term_id?: string | null;
  submitted_at?: string | null;
  subscription_type?: string;
  student_name: string;
  town?: string;
  phone?: string;
  university?: string;
  receipt_date?: string | null;
  receipt_url?: string;
  photo_url?: string;
  id_photo_url?: string;
  declaration?: string;
  matched_subscription_id?: string | null;
  status?: string;
  import_key?: string;
  created_at?: string;
  updated_at?: string;
}
export type FormRegistrationInput = Omit<FormRegistration, 'id' | 'created_at' | 'updated_at'> & { id?: string };

/** What a screen may write. The remainder and the timestamp are the database's. */
export type StudentSubscriptionInput = Omit<
  StudentSubscription,
  'id' | 'created_at' | 'updated_at' | 'remaining_amount'
> & { id?: string };

export interface WeeklySettlementRecord {
  id: string;
  driver_id: string;
  start_date: string;
  end_date: string;
  settled_at: string;
  gross_due: number;
  advances_deducted: number;
  advances_carried_over: number;
  net_paid: number;
  notes?: string;
  settled_by?: string;
  carried_payment_id?: string;
  approved_at?: string;
  created_at?: string;
}

export interface WeeklySettlementData {
  driver: Driver;
  startDate: string;
  endDate: string;
  universityOperations: Operation[];
  tripOperations: Operation[];
  driverExpenses: DriverExpense[];
  driverPayments: DriverPayment[];
  
  // Dynamic Calculated Totals
  totalUniversityPay: number;
  totalUniversityTolls?: number;
  totalUniversityWithTolls?: number; // كام جامعة بالكارتة
  totalTripPay: number;
  totalTripTolls?: number;
  totalTripsWithTolls?: number;      // كام مشاوير بالكارتة
  totalTolls: number;
  totalExpensesReimbursement: number;// كام مصاريف
  totalEntitled: number;             // مجموعهم برده كمان = جامعة بالكارتة + مشاوير بالكارتة + مصاريف
  totalPaid: number;                 // سلف
  remainingBalance: number;          // صافي المتبقي للدفع يوم الخميس
}

export interface HotelWorkRecord {
  id: string;
  worker_name: string;        // اسم السائق أو الشخص الشغال
  driver_id?: string;         // اختياري لربطه بسائق مسجل
  hotel_name: string;         // اسم الفندق (بورتو غالب، بورتو فينو، ...)
  vehicle_name?: string;      // رقم أو اسم السيارة
  start_date: string;         // تاريخ بداية العمل (اشتغل يوم كام)
  end_date: string;           // تاريخ نهاية العمل / يوم القبض (حتى يوم كام)
  days_count: number;         // عدد الأيام
  daily_rate: number;         // سعر اليوم / اليومية بالجنيه
  monthly_salary?: number;    // قبض/مرتب الشهر (يقسم على 30 لحساب اليومية)
  calculation_mode?: 'daily' | 'monthly'; // طريقة الحساب: باليومية المباشرة أو بمرتب الشهر ÷ 30
  total_amount: number;       // الإجمالي = days_count * daily_rate
  payout_date?: string;       // تاريخ القبض (هقبضه يوم كام)
  paid_amount: number;        // المبلغ المقبوض / المدفوع
  remaining_amount: number;   // المتبقي
  advances_amount?: number;   // مجموع السلف المخصومة من العامل/السائق
  status: 'pending' | 'partially_paid' | 'paid'; // حالة القبض ('paid' = قبض / 'pending' = لسة)
  is_vacation?: boolean;      // هل الشخص في إجازة
  notes?: string;
  created_at?: string;
}

export interface HotelDriverAdvance {
  id: string;
  date: string;                  // تاريخ السلفة
  worker_name: string;           // اسم سائق أو عامل الفندق
  hotel_name: string;            // اسم الفندق (بورتو غالب، بورتو فينو، ...)
  amount: number;                // مبلغ السلفة بالجنيه
  work_record_id?: string;       // معرف سجل العمل المرتبط اختياري
  paid_by?: string;              // طريقة صرف السلفة (عهدة الفندق، نقدي، محفظة...)
  notes?: string;                // تفاصيل أو سبب السلفة
  /** «تسديد»: repaid, so it drops out of his account and the advances list. */
  is_repaid?: boolean;
  created_at?: string;
}

export interface HotelFuelRecord {
  id: string;
  date: string;               // تاريخ تفويل الجاز
  worker_name: string;        // اسم السائق
  driver_id?: string;
  hotel_name?: string;        // الفندق التابع له
  vehicle_name?: string;      // السيارة
  fuel_liters: number;        // كمية الجاز باللتر
  fuel_price_per_liter?: number; // سعر لتر الجاز الأساسي
  fuel_smoke_per_liter?: number; // دخان لكل لتر (ج.م)
  fuel_smoke_amount?: number;    // إجمالي الدخان (ج.م)
  total_cost: number;         // تكلفة الجاز الإجمالية شاملة الدخان
  paid_by?: string;           // طريقة الدفع (عهدة / محفظة / نقدي)
  station_name?: string;      // اسم محطة البنزين أو مكان التفويل
  notes?: string;
  created_at?: string;
}

export interface HotelVehicleExpenseRecord {
  id: string;
  date: string;                  // تاريخ الصرف أو الطلب
  hotel_name: string;            // اسم الفندق (بورتو غالب، بورتو فينو، ...)
  vehicle_id?: string;           // معرف السيارة
  vehicle_name: string;          // اسم أو رقم السيارة
  driver_id?: string;            // معرف السائق
  driver_name?: string;          // اسم السائق أو المستلم
  expense_type: string;          // نوع المصروف / الطلب (قطع غيار، صيانة طارئة، زيوت، غسيل، طلبات)
  description: string;           // بيان وتفاصيل المصروف والطلب
  amount: number;                // المبلغ بالجنيه
  paid_by?: string;              // طريقة الدفع (عهدة الفندق، نقدي، محفظة...)
  receipt_url?: string;          // صورة الإيصال
  notes?: string;                // ملاحظات إضافية
  created_at?: string;
}

// -----------------------------------------------------------------------------
// GAS STATION ACCOUNTING (حساب البنزينة — محطة الوقود)
// -----------------------------------------------------------------------------
export interface FuelStationPayment {
  id: string;
  date: string;                  // تاريخ الدفعة
  amount: number;                // المبلغ المدفوع
  payment_method: string;        // طريقة الدفع (كاش عن طريق فلان، تحويل، فودافون كاش...)
  details?: string;              // تفاصيل الدفعة (دفعة من الحساب القديم، دفعة أسبوعية...)
  notes?: string;
  created_at?: string;
}

export interface FuelStationOilEntry {
  id: string;
  date: string;                  // تاريخ صرف الزيت
  vehicle_id: string;            // معرف السيارة
  driver_id?: string;            // معرف السائق
  jerricans_count: number;       // عدد جراكن الزيت
  oil_size?: 'large' | 'small';  // حجم الجركن: كبير (افتراضي) أو صغير
  price_per_jerrican: number;    // سعر الجركن
  total_price: number;           // إجمالي قيمة الزيت
  notes?: string;
  created_at?: string;
}

export interface FuelStationSettings {
  station_name: string;          // اسم محطة البنزين (مثلاً: محطة موبيل اجا)
  opening_balance: number;       // الرصيد السابق / الحساب القديم
  opening_balance_date: string;  // لغاية تاريخ معين (مثلاً: 2026-10-03)
  fuel_price_per_liter: number;  // سعر لتر السولار الأساسي (مثلاً: 20.50)
  smoke_price_per_liter?: number;// دخان لكل لتر (مثلاً: 0.20)
  oil_price_per_jerrican: number;// سعر جركن الزيت الافتراضي (الكبير)
  oil_price_small_jerrican?: number; // سعر جركن الزيت الصغير
}