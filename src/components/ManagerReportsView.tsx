import { useEffect, useMemo, useState } from 'react';
import {
  getAcademicTerms, getDriverExpenses, getDriverPayments, getDrivers,
  getExternalDebts, getFormRegistrations, getFuelStationOilEntries,
  getFuelStationPayments, getFuelStationSettings, getHotelDriverAdvances,
  getHotelFuelRecords, getHotelVehicleExpenses, getHotelWorkRecords,
  getMaintenanceRecords, getOperations, getStudentSubscriptions,
  getStudentWithdrawals, getUniversityExpenses, getVehicles, getPostChequeWithdrawals,
  getWalletTransactions, getWeeklySettlements,
} from '../services/database';
import { getTripBookings, tripRemainingAmount } from '../services/tripBookingService';
import { LoadingState } from './ui/primitives';
import {
  calculateDynamicExternalSummary, fetchAllExternalWeeklySettlementsFromSupabase,
  fetchDynamicExternalWeeklyDataFromSupabase,
} from '../services/dynamicExternalWeeklyService';
import { buildUniversityDashboard, termScope, DEFAULT_TERM_ID } from '../services/universitySubscriptions';
import { getStudentCards } from '../services/studentCards';
import { computeWalletLedger, isCreditWalletTx } from '../services/walletLedger';
import { computeFuelStationBalance, manualOilEntryCost, operationFuelOil, parseOilQuantity } from '../utils/fuelOilCalc';
import { formatNumber, getCurrentWeekRange, getMonthDateRange } from '../utils/arabic';
import type {
  AcademicTerm, Driver, DriverExpense, DriverPayment, ExternalDebt,
  FormRegistration, FuelStationOilEntry, FuelStationPayment,
  FuelStationSettings, HotelDriverAdvance, HotelFuelRecord,
  HotelVehicleExpenseRecord, HotelWorkRecord, MaintenanceRecord, Operation,
  StudentSubscription, StudentWithdrawal, UniversityExpense, Vehicle, PostChequeWithdrawal,
  WalletTransaction, WeeklySettlementRecord,
} from '../types';
import type { TripBooking } from '../types/tripBooking';
import type { DynamicExternalWeeklyData, SavedWeekArchiveItem } from '../types/externalWeeklySettlement';

type TabId = 'university' | 'operations' | 'external' | 'trips' | 'driver_expenses'
  | 'weekly' | 'wallet' | 'fuel' | 'hotels' | 'maintenance' | 'fleet';

const TABS: { id: TabId; label: string }[] = [
  { id: 'university', label: 'اشتراكات الجامعة' },
  { id: 'operations', label: 'تشغيل مارسيليا' },
  { id: 'external', label: 'سيارات الخارج' },
  { id: 'trips', label: 'حجز الرحلات' },
  { id: 'driver_expenses', label: 'مصاريف السائقين' },
  { id: 'weekly', label: 'الحسابات الأسبوعية' },
  { id: 'wallet', label: 'المحفظة' },
  { id: 'fuel', label: 'حساب البنزينة' },
  { id: 'hotels', label: 'الفنادق' },
  { id: 'maintenance', label: 'الصيانة' },
  { id: 'fleet', label: 'السائقين والسيارات' },
];

interface Data {
  terms: AcademicTerm[]; subs: StudentSubscription[]; withdrawals: StudentWithdrawal[];
  uniExpenses: UniversityExpense[]; debts: ExternalDebt[]; forms: FormRegistration[]; cheques: PostChequeWithdrawal[];
  cardIds: string[]; operations: Operation[]; drivers: Driver[]; vehicles: Vehicle[];
  driverExpenses: DriverExpense[]; payments: DriverPayment[];
  settlements: WeeklySettlementRecord[]; wallet: WalletTransaction[];
  fuelSettings: FuelStationSettings | null; fuelPayments: FuelStationPayment[];
  oilEntries: FuelStationOilEntry[]; hotelWork: HotelWorkRecord[];
  hotelFuel: HotelFuelRecord[]; hotelExpenses: HotelVehicleExpenseRecord[];
  hotelAdvances: HotelDriverAdvance[]; maintenance: MaintenanceRecord[];
  trips: TripBooking[]; externalWeeks: SavedWeekArchiveItem[];
  externalCurrent: DynamicExternalWeeklyData | null;
}

const EMPTY: Data = {
  terms: [], subs: [], withdrawals: [], uniExpenses: [], debts: [], forms: [], cheques: [],
  cardIds: [], operations: [], drivers: [], vehicles: [], driverExpenses: [],
  payments: [], settlements: [], wallet: [], fuelSettings: null, fuelPayments: [],
  oilEntries: [], hotelWork: [], hotelFuel: [], hotelExpenses: [], hotelAdvances: [],
  maintenance: [], trips: [], externalWeeks: [], externalCurrent: null,
};

const n = (v: unknown) => Number(v) || 0;
const money = (v: number) => `${formatNumber(Math.round(v * 100) / 100)} ج.م`;
const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);

function Stat({ label, value, navy }: { label: string; value: string; navy?: boolean }) {
  return (
    <div className={`rounded-xl border p-5 ${navy ? 'border-brand-900 bg-brand-900 text-white' : 'border-line bg-surface'}`}>
      <p className={`text-[13px] font-semibold ${navy ? 'text-white/80' : 'text-muted'}`}>{label}</p>
      <p className={`mt-2 text-2xl font-bold tabular-nums ${navy ? 'text-white' : 'text-ink'}`}>{value}</p>
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  if (!rows.length) return <p className="py-8 text-center text-sm text-muted">لا توجد بيانات</p>;
  return (
    <div className="overflow-x-auto rounded-xl shadow-card border border-line bg-surface">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="bg-brand-900 text-white">
            {head.map((h) => <th key={h} className="px-4 py-3 text-right text-[13px] font-semibold text-white">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 200).map((row, i) => (
            <tr key={i} className="border-t border-line transition-colors hover:bg-canvas">
              {row.map((cell, j) => (
                <td key={j} className="px-4 py-2.5 tabular-nums text-ink">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > 200 ? <p className="border-t border-line px-3 py-2 text-xs text-muted">{formatNumber(rows.length)} سجل</p> : null}
    </div>
  );
}

export default function ManagerReportsView() {
  const [data, setData] = useState<Data>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabId | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [preset, setPreset] = useState<'week' | 'month' | null>(null);
  const applyPreset = (kind: 'week' | 'month') => {
    const now = new Date();
    const range = kind === 'week'
      ? getCurrentWeekRange(now)
      : (() => { const r = getMonthDateRange(now.getFullYear(), now.getMonth() + 1); return { start: r.startDate, end: r.endDate }; })();
    setFrom(range.start); setTo(range.end); setPreset(kind);
  };
  const [termId, setTermId] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const settled = await Promise.allSettled([
        getAcademicTerms(), getStudentSubscriptions(), getStudentWithdrawals(),
        getUniversityExpenses(), getExternalDebts(), getFormRegistrations(),
        getStudentCards(), getOperations(), getDrivers(), getVehicles(),
        getDriverExpenses(), getDriverPayments(), getWeeklySettlements(),
        getWalletTransactions(), getFuelStationSettings(), getFuelStationPayments(),
        getFuelStationOilEntries(), getHotelWorkRecords(), getHotelFuelRecords(),
        getHotelVehicleExpenses(), getHotelDriverAdvances(), getMaintenanceRecords(),
        getTripBookings(), fetchAllExternalWeeklySettlementsFromSupabase(),
        fetchDynamicExternalWeeklyDataFromSupabase(), getPostChequeWithdrawals(),
      ]);
      if (!alive) return;
      const v = <T,>(i: number, fallback: T): T =>
        settled[i].status === 'fulfilled' ? (settled[i] as PromiseFulfilledResult<T>).value : fallback;
      const cards = v(6, new Map());
      setData({
        terms: v(0, []), subs: v(1, []), withdrawals: v(2, []), uniExpenses: v(3, []),
        debts: v(4, []), forms: v(5, []),
        cardIds: [...cards.entries()].filter(([, c]: any) => c?.status === 'active').map(([id]: any) => id),
        operations: v(7, []), drivers: v(8, []), vehicles: v(9, []),
        driverExpenses: v(10, []), payments: v(11, []), settlements: v(12, []),
        wallet: v(13, []), fuelSettings: v(14, null), fuelPayments: v(15, []),
        oilEntries: v(16, []), hotelWork: v(17, []), hotelFuel: v(18, []),
        hotelExpenses: v(19, []), hotelAdvances: v(20, []), maintenance: v(21, []),
        trips: v(22, []), externalWeeks: v(23, []), externalCurrent: v(24, null), cheques: v(25, []),
      });
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  const inPeriod = (date?: string | null) =>
    (!from || (date || '') >= from) && (!to || (date || '') <= to);
  const driverName = (id?: string) => data.drivers.find((d) => d.id === id)?.name || '';
  const vehicleName = (id?: string) => data.vehicles.find((x) => x.id === id)?.name || '';

  const activeTerm = termId || [...data.terms].sort((a, b) => (b.sort_order || 0) - (a.sort_order || 0))[0]?.id || DEFAULT_TERM_ID;
  const uni = useMemo(() => buildUniversityDashboard({
    subscriptions: termScope(data.subs, activeTerm),
    withdrawals: termScope(data.withdrawals, activeTerm),
    expenses: termScope(data.uniExpenses, activeTerm),
    externalDebts: termScope(data.debts, activeTerm),
    formRegistrations: termScope(data.forms, activeTerm),
    chequeWithdrawals: termScope(data.cheques, activeTerm),
    activeCardSubscriptionIds: data.cardIds,
  }), [data, activeTerm]);

  const ops = data.operations.filter((o) => inPeriod(o.date));
  const uniOps = ops.filter((o) => o.operation_type !== 'trip');
  const tripOps = ops.filter((o) => o.operation_type === 'trip');
  const pricing = {
    fuelPricePerLiter: n(data.fuelSettings?.fuel_price_per_liter),
    smokePricePerLiter: n(data.fuelSettings?.smoke_price_per_liter),
    oilPriceLargeCan: n(data.fuelSettings?.oil_price_per_jerrican),
    oilPriceSmallCan: n(data.fuelSettings?.oil_price_small_jerrican),
  };
  const opsFuelOil = sum(ops, (o) => operationFuelOil(o, pricing).totalCost);
  const maintenance = data.maintenance.filter((m) => inPeriod(m.date));
  const opsNet = sum(ops, (o) => n(o.operation_amount) - n(o.driver_amount) - n(o.toll_amount))
    - opsFuelOil - sum(maintenance, (m) => n(m.amount));

  const externalAll: { title: string; period: string; data: DynamicExternalWeeklyData }[] = [
    ...(data.externalCurrent ? [{ title: data.externalCurrent.title || 'الأسبوع الحالي', period: data.externalCurrent.period || '', data: data.externalCurrent }] : []),
    ...data.externalWeeks
      .filter((w) => !data.externalCurrent || w.id !== data.externalCurrent.id)
      .map((w) => ({ title: w.title, period: w.period, data: w.data })),
  ].filter((w) => !from && !to || inPeriod(w.data.startDate));
  const externalTotals = externalAll.map((w) => ({ ...w, s: calculateDynamicExternalSummary(w.data) }));

  const trips = data.trips.filter((t) => inPeriod(t.tripStartDate) && t.status !== 'cancelled');
  const dExp = data.driverExpenses.filter((e) => inPeriod(e.date));
  const advances = data.payments.filter((p) => inPeriod(p.date));
  const settlements = data.settlements.filter((s) => inPeriod(s.end_date || s.settled_at?.slice(0, 10)));
  const walletRows = data.wallet.filter((w) => inPeriod(w.date));
  const walletBalance = computeWalletLedger(data.wallet).balance;
  const fuelBalance = computeFuelStationBalance({
    openingBalance: n(data.fuelSettings?.opening_balance),
    openingBalanceDate: data.fuelSettings?.opening_balance_date || '',
    startDate: from, endDate: to,
    consumption: [
      ...data.operations.map((op) => {
        const c = operationFuelOil(op, pricing);
        return { date: op.date, solarLiters: c.liters, solarAmount: c.fuelWithSmokeCost, smokeAmount: c.smokeCost, oilJerricans: c.oilCans, oilAmount: c.oilCost };
      }),
      ...data.oilEntries.map((oil) => ({
        date: oil.date, oilJerricans: parseOilQuantity(oil.jerricans_count),
        oilAmount: manualOilEntryCost(oil, pricing),
      })),
    ],
    payments: data.fuelPayments,
  });
  const hotelWork = data.hotelWork.filter((h) => inPeriod(h.start_date));

  const cards: { id: TabId; label: string; value: string; sub: string }[] = [
    { id: 'university', label: 'اشتراكات الجامعة', value: money(uni.totals.net), sub: `صافي · ${formatNumber(uni.totals.students)} طالب · باقي ${money(uni.totals.remaining)}` },
    { id: 'operations', label: 'تشغيل مارسيليا', value: money(sum(ops, (o) => n(o.operation_amount))), sub: `${formatNumber(ops.length)} تشغيلة · صافي ${money(opsNet)}` },
    { id: 'external', label: 'سيارات الخارج', value: money(sum(externalTotals, (w) => w.s.totalExternalAmount)), sub: `تشغيل مارسيليا ${money(sum(externalTotals, (w) => w.s.totalMarsiliaAmount))} · مصاريف ${money(sum(externalTotals, (w) => w.s.totalExpensesOnly))} · مقابلات ${money(sum(externalTotals, (w) => w.s.totalMeetingsOnly))}` },
    { id: 'trips', label: 'حجز الرحلات', value: money(sum(trips, (t) => n(t.totalAmount))), sub: `${formatNumber(trips.length)} رحلة · باقي ${money(sum(trips, (t) => tripRemainingAmount(t)))}` },
    { id: 'driver_expenses', label: 'مصاريف السائقين', value: money(sum(dExp, (e) => n(e.amount))), sub: `سلف لسه ${money(sum(data.payments.filter((p) => !p.is_repaid), (p) => n(p.amount)))}` },
    { id: 'weekly', label: 'الحسابات الأسبوعية', value: money(sum(settlements, (s) => n(s.net_paid))), sub: `${formatNumber(settlements.length)} تصفية` },
    { id: 'wallet', label: 'المحفظة', value: money(walletBalance), sub: `داخل ${money(sum(walletRows.filter(isCreditWalletTx), (w) => n(w.amount)))} · خارج ${money(sum(walletRows.filter((w) => !isCreditWalletTx(w)), (w) => n(w.amount)))}` },
    { id: 'fuel', label: 'حساب البنزينة', value: money(fuelBalance.remainingDue), sub: 'المتبقي علينا للبنزينة' },
    { id: 'hotels', label: 'الفنادق', value: money(sum(hotelWork, (h) => n(h.total_amount))), sub: `باقي ${money(sum(hotelWork, (h) => n(h.remaining_amount)))}` },
    { id: 'maintenance', label: 'الصيانة', value: money(sum(maintenance, (m) => n(m.amount))), sub: `${formatNumber(maintenance.length)} عملية صيانة` },
    { id: 'fleet', label: 'السائقين والسيارات', value: `${formatNumber(data.vehicles.length)} سيارة`, sub: `${formatNumber(data.drivers.length)} سائق` },
  ];

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="text-2xl font-bold text-ink">تقارير المدير</h1>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => applyPreset('week')}
            className={`rounded-lg px-4 py-2 text-sm font-bold ${preset === 'week' ? 'bg-brand-900 text-white' : 'border border-line bg-surface text-ink'}`}>الأسبوع الحالي</button>
          <button type="button" onClick={() => applyPreset('month')}
            className={`rounded-lg px-4 py-2 text-sm font-bold ${preset === 'month' ? 'bg-brand-900 text-white' : 'border border-line bg-surface text-ink'}`}>الشهر الحالي</button>
          <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPreset(null); }} aria-label="من"
            className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink" />
          <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPreset(null); }} aria-label="إلى"
            className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink" />
          {(from || to) ? (
            <button type="button" onClick={() => { setFrom(''); setTo(''); setPreset(null); }}
              className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-bold text-white">الكل</button>
          ) : null}
        </div>
      </div>

      {!tab ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((card, i) => (
            <button key={card.id} type="button" onClick={() => setTab(card.id)}
              className={`rounded-xl p-6 text-right shadow-card transition-colors hover:border-line-strong ${
                i % 3 === 0 ? 'bg-brand-900 text-white' : 'border border-line bg-surface text-ink'}`}>
              <span className={`text-sm font-bold ${i % 3 === 0 ? 'text-white/85' : 'text-muted'}`}>{card.label}</span>
              <span className={`mt-3 block text-[28px] leading-tight font-bold tabular-nums ${i % 3 === 0 ? 'text-white' : 'text-brand-900'}`}>{card.value}</span>
              <span className={`mt-2 block text-[13px] leading-relaxed ${i % 3 === 0 ? 'text-white/75' : 'text-muted'}`}>{card.sub}</span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button key={t.id} type="button" onClick={() => setTab(t.id)}
                className={`rounded-lg px-4 py-2 text-sm font-semibold ${
                  tab === t.id ? 'bg-brand-900 text-white' : 'border border-line bg-surface text-ink'}`}>
                {t.label}
              </button>
            ))}
            <button type="button" onClick={() => setTab(null)}
              className="rounded-full border border-line bg-surface px-4 py-2 text-sm font-bold text-brand-900">كل التقارير</button>
          </div>

          {tab === 'university' && (
            <div className="space-y-5">
              {data.terms.length > 1 ? (
                <select value={activeTerm} onChange={(e) => setTermId(e.target.value)} aria-label="الترم"
                  className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-bold text-ink">
                  {data.terms.map((t) => <option key={t.id} value={t.id}>{t.name} {t.academic_year}</option>)}
                </select>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat navy label="صافي الاشتراكات" value={money(uni.totals.net)} />
                <Stat label="إجمالي المدفوع" value={money(uni.totals.paid)} />
                <Stat label="الباقي" value={`${money(uni.totals.remaining)} · ${formatNumber(uni.totals.owingStudents)} طالب`} />
                <Stat label="الطلاب" value={`${formatNumber(uni.totals.students)} · سددوا ${formatNumber(uni.totals.settledStudents)}`} />
                <Stat label="المصاريف" value={money(uni.totals.expenses)} />
                <Stat label="سحب الاشتراك" value={`${formatNumber(uni.totals.withdrawalsCount)} · ${money(uni.totals.refunded)}`} />
                <Stat label="كارنيهات طلعت" value={`${formatNumber(uni.totals.idCardsDelivered)} · لسه ${formatNumber(uni.totals.idCardsPending)}`} />
                <Stat label="فورم الاشتراك" value={formatNumber(uni.totals.formRegistrations)} />
                <Stat navy label="حساب البريد" value={money(uni.totals.postBalance)} />
                <Stat label="سحب الشيكات" value={money(uni.totals.chequeWithdrawn)} />
              </div>
              <Table head={['الجامعة', 'الطلاب', 'المدفوع', 'الباقي', 'كارنيهات']}
                rows={uni.byUniversity.map((r) => [r.name, formatNumber(r.students), money(r.paid), money(r.remaining), formatNumber(r.idCards)])} />
              <Table head={['التاريخ', 'رقم الشيك', 'سبب السحب', 'مين سحبه', 'المبلغ']}
                rows={termScope(data.cheques, activeTerm).map((c) => [c.date || '', c.cheque_number, c.reason || '', c.withdrawn_by || '', money(n(c.amount))])} />
              <Table head={['بند المصاريف', 'العدد', 'المبلغ']}
                rows={uni.expensesByCategory.map((r) => [r.name, formatNumber(r.count), money(r.amount)])} />
              <Table head={['الطالب', 'الجامعة', 'البلد', 'الموبايل', 'السعر', 'المدفوع', 'الباقي']}
                rows={termScope(data.subs, activeTerm)
                  .filter((s) => n(s.amount) - n(s.paid_amount) > 0)
                  .map((s) => [s.student_name, s.university || '', s.town || '', s.phone || '', money(n(s.amount)), money(n(s.paid_amount)), money(n(s.amount) - n(s.paid_amount))])} />
            </div>
          )}

          {tab === 'operations' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat navy label="إجمالي التشغيل" value={money(sum(ops, (o) => n(o.operation_amount)))} />
                <Stat label="جامعة" value={`${formatNumber(uniOps.length)} · ${money(sum(uniOps, (o) => n(o.operation_amount)))}`} />
                <Stat label="مشاوير" value={`${formatNumber(tripOps.length)} · ${money(sum(tripOps, (o) => n(o.operation_amount)))}`} />
                <Stat label="قبض وكارتة" value={money(sum(ops, (o) => n(o.driver_amount) + n(o.toll_amount)))} />
                <Stat label="سولار وزيت" value={money(opsFuelOil)} />
                <Stat label="صيانة" value={money(sum(maintenance, (m) => n(m.amount)))} />
                <Stat navy label="الصافي" value={money(opsNet)} />
              </div>
              <Table head={['السيارة', 'التشغيلات', 'إجمالي التشغيل', 'قبض وكارتة', 'سولار وزيت']}
                rows={data.vehicles.map((veh) => {
                  const rows = ops.filter((o) => o.vehicle_id === veh.id);
                  return [veh.name, formatNumber(rows.length), money(sum(rows, (o) => n(o.operation_amount))),
                    money(sum(rows, (o) => n(o.driver_amount) + n(o.toll_amount))),
                    money(sum(rows, (o) => operationFuelOil(o, pricing).totalCost))];
                }).filter((r) => r[1] !== '0')} />
              <Table head={['التاريخ', 'السيارة', 'السائق', 'خط السير', 'التشغيل', 'القبض', 'الكارتة']}
                rows={[...ops].sort((a, b) => b.date.localeCompare(a.date)).map((o) => [
                  o.date, vehicleName(o.vehicle_id), driverName(o.driver_id), o.description || '',
                  money(n(o.operation_amount)), money(n(o.driver_amount)), money(n(o.toll_amount))])} />
            </div>
          )}

          {tab === 'external' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat navy label="تشغيل مارسيليا" value={money(sum(externalTotals, (w) => w.s.totalMarsiliaAmount))} />
                <Stat label="السيارات الخارجية" value={money(sum(externalTotals, (w) => w.s.totalExternalAmount))} />
                <Stat label="المصاريف" value={money(sum(externalTotals, (w) => w.s.totalExpensesOnly))} />
                <Stat label="المقابلات" value={money(sum(externalTotals, (w) => w.s.totalMeetingsOnly))} />
                <Stat label="الأسابيع" value={formatNumber(externalTotals.length)} />
              </div>
              <Table head={['الأسبوع', 'الفترة', 'السيارات', 'تشغيل مارسيليا', 'السيارات الخارجية', 'المصاريف', 'المقابلات']}
                rows={externalTotals.map((w) => [w.title, w.period, formatNumber(w.s.totalCars),
                  money(w.s.totalMarsiliaAmount), money(w.s.totalExternalAmount),
                  money(w.s.totalExpensesOnly), money(w.s.totalMeetingsOnly)])} />
              <Table head={['الأسبوع', 'البند', 'النوع', 'المبلغ']}
                rows={externalAll.flatMap((w) => [
                  ...(w.data.expenses || []).map((e) => [w.title, e.description, e.isMeeting ? 'مقابلة' : 'مصروف', money(n(e.totalAmount))]),
                  ...(w.data.expensesList || []).map((e) => [w.title, e.description, 'مصروف', money(n(e.amount))]),
                  ...(w.data.meetingsList || []).map((e) => [w.title, e.description, 'مقابلة', money(n(e.amount))]),
                ])} />
            </div>
          )}

          {tab === 'trips' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat navy label="إجمالي الرحلات" value={money(sum(trips, (t) => n(t.totalAmount)))} />
                <Stat label="الرحلات" value={formatNumber(trips.length)} />
                <Stat label="العربون" value={money(sum(trips, (t) => n(t.depositAmount)))} />
                <Stat label="الباقي" value={money(sum(trips, (t) => tripRemainingAmount(t)))} />
              </div>
              <Table head={['التاريخ', 'خط السير', 'العميل', 'السيارات', 'الإجمالي', 'العربون', 'الباقي']}
                rows={[...trips].sort((a, b) => b.tripStartDate.localeCompare(a.tripStartDate)).map((t) => [
                  t.tripStartDate, t.route, t.clientName || '', formatNumber(t.vehiclesCount),
                  money(n(t.totalAmount)), money(n(t.depositAmount)), money(tripRemainingAmount(t))])} />
            </div>
          )}

          {tab === 'driver_expenses' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat navy label="مصاريف السائقين" value={money(sum(dExp, (e) => n(e.amount)))} />
                <Stat label="لسه متسددتش" value={money(sum(dExp.filter((e) => !e.is_paid && e.status !== 'paid'), (e) => n(e.amount)))} />
                <Stat label="السلف" value={money(sum(advances, (p) => n(p.amount)))} />
                <Stat label="سلف لسه" value={money(sum(data.payments.filter((p) => !p.is_repaid), (p) => n(p.amount)))} />
              </div>
              <Table head={['السائق', 'المصاريف', 'لسه', 'سلف لسه']}
                rows={data.drivers.map((d) => [
                  d.name,
                  money(sum(dExp.filter((e) => e.driver_id === d.id), (e) => n(e.amount))),
                  money(sum(dExp.filter((e) => e.driver_id === d.id && !e.is_paid && e.status !== 'paid'), (e) => n(e.amount))),
                  money(sum(data.payments.filter((p) => p.driver_id === d.id && !p.is_repaid), (p) => n(p.amount))),
                ])} />
              <Table head={['التاريخ', 'السائق', 'السيارة', 'البيان', 'المبلغ']}
                rows={[...dExp].sort((a, b) => b.date.localeCompare(a.date)).map((e) => [
                  e.date, driverName(e.driver_id), vehicleName(e.vehicle_id), e.description, money(n(e.amount))])} />
              <Table head={['التاريخ', 'السائق', 'سلفة', 'تم السداد']}
                rows={[...advances].sort((a, b) => b.date.localeCompare(a.date)).map((p) => [
                  p.date, driverName(p.driver_id), money(n(p.amount)), p.is_repaid ? 'أيوه' : 'لسه'])} />
            </div>
          )}

          {tab === 'weekly' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat navy label="صافي المدفوع" value={money(sum(settlements, (s) => n(s.net_paid)))} />
                <Stat label="التصفيات" value={formatNumber(settlements.length)} />
                <Stat label="المستحق" value={money(sum(settlements, (s) => n(s.gross_due)))} />
                <Stat label="سلف اتخصمت" value={money(sum(settlements, (s) => n(s.advances_deducted)))} />
              </div>
              <Table head={['السائق', 'من', 'إلى', 'المستحق', 'سلف اتخصمت', 'الصافي']}
                rows={[...settlements].sort((a, b) => (b.end_date || '').localeCompare(a.end_date || '')).map((s) => [
                  driverName(s.driver_id), s.start_date, s.end_date, money(n(s.gross_due)),
                  money(n(s.advances_deducted)), money(n(s.net_paid))])} />
            </div>
          )}

          {tab === 'wallet' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat navy label="رصيد المحفظة" value={money(walletBalance)} />
                <Stat label="داخل" value={money(sum(walletRows.filter(isCreditWalletTx), (w) => n(w.amount)))} />
                <Stat label="خارج" value={money(sum(walletRows.filter((w) => !isCreditWalletTx(w)), (w) => n(w.amount)))} />
                <Stat label="رسوم" value={money(sum(walletRows, (w) => n(w.service_fee)))} />
              </div>
              <Table head={['التاريخ', 'النوع', 'البيان', 'المبلغ', 'الرصيد']}
                rows={[...walletRows].sort((a, b) => b.date.localeCompare(a.date)).map((w) => [
                  w.date, isCreditWalletTx(w) ? 'داخل' : 'خارج', w.description || w.category || '',
                  money(n(w.amount)), money(n(w.balance_after))])} />
            </div>
          )}

          {tab === 'fuel' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat navy label="المتبقي علينا للبنزينة" value={money(fuelBalance.remainingDue)} />
                <Stat label="الرصيد السابق" value={money(n(data.fuelSettings?.opening_balance))} />
                <Stat label="الدفعات" value={money(sum(data.fuelPayments.filter((p) => inPeriod(p.date)), (p) => n(p.amount)))} />
                <Stat label="سولار وزيت" value={money(opsFuelOil)} />
              </div>
              <Table head={['التاريخ', 'دفعة', 'طريقة الدفع', 'البيان']}
                rows={data.fuelPayments.filter((p) => inPeriod(p.date))
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((p) => [p.date, money(n(p.amount)), p.payment_method || '', p.details || p.notes || ''])} />
              <Table head={['التاريخ', 'السيارة', 'جراكن الزيت', 'المبلغ']}
                rows={data.oilEntries.filter((o) => inPeriod(o.date))
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((o) => [o.date, vehicleName(o.vehicle_id), formatNumber(n(o.jerricans_count)), money(n(o.total_price))])} />
            </div>
          )}

          {tab === 'hotels' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat navy label="إجمالي شغل الفنادق" value={money(sum(hotelWork, (h) => n(h.total_amount)))} />
                <Stat label="المدفوع" value={money(sum(hotelWork, (h) => n(h.paid_amount)))} />
                <Stat label="الباقي" value={money(sum(hotelWork, (h) => n(h.remaining_amount)))} />
                <Stat label="جاز" value={money(sum(data.hotelFuel.filter((h) => inPeriod(h.date)), (h) => n(h.total_cost)))} />
                <Stat label="مصاريف سيارات" value={money(sum(data.hotelExpenses.filter((h) => inPeriod(h.date)), (h) => n(h.amount)))} />
                <Stat label="سلف" value={money(sum(data.hotelAdvances.filter((h) => !h.is_repaid && inPeriod(h.date)), (h) => n(h.amount)))} />
              </div>
              <Table head={['الاسم', 'الفندق', 'من', 'إلى', 'الأيام', 'الإجمالي', 'المدفوع', 'الباقي']}
                rows={[...hotelWork].sort((a, b) => b.start_date.localeCompare(a.start_date)).map((h) => [
                  h.worker_name, h.hotel_name, h.start_date, h.end_date, formatNumber(n(h.days_count)),
                  money(n(h.total_amount)), money(n(h.paid_amount)), money(n(h.remaining_amount))])} />
              <Table head={['التاريخ', 'الاسم', 'الفندق', 'البيان', 'المبلغ']}
                rows={[
                  ...data.hotelExpenses.filter((h) => inPeriod(h.date)).map((h) => [h.date, h.driver_name || '', h.hotel_name, h.description, money(n(h.amount))]),
                  ...data.hotelAdvances.filter((h) => !h.is_repaid && inPeriod(h.date)).map((h) => [h.date, h.worker_name, h.hotel_name, 'سلفة', money(n(h.amount))]),
                  ...data.hotelFuel.filter((h) => inPeriod(h.date)).map((h) => [h.date, h.worker_name, h.hotel_name || '', 'جاز', money(n(h.total_cost))]),
                ].sort((a, b) => String(b[0]).localeCompare(String(a[0])))} />
            </div>
          )}

          {tab === 'maintenance' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat navy label="إجمالي الصيانة" value={money(sum(maintenance, (m) => n(m.amount)))} />
                <Stat label="عمليات الصيانة" value={formatNumber(maintenance.length)} />
              </div>
              <Table head={['السيارة', 'عمليات', 'المبلغ']}
                rows={data.vehicles.map((veh) => {
                  const rows = maintenance.filter((m) => m.vehicle_id === veh.id);
                  return [veh.name, formatNumber(rows.length), money(sum(rows, (m) => n(m.amount)))];
                }).filter((r) => r[1] !== '0')} />
              <Table head={['التاريخ', 'السيارة', 'الورشة', 'البيان', 'المبلغ']}
                rows={[...maintenance].sort((a, b) => b.date.localeCompare(a.date)).map((m) => [
                  m.date, vehicleName(m.vehicle_id), m.workshop || '', m.description, money(n(m.amount))])} />
            </div>
          )}

          {tab === 'fleet' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat navy label="السيارات" value={formatNumber(data.vehicles.length)} />
                <Stat label="السائقين" value={formatNumber(data.drivers.length)} />
              </div>
              <Table head={['السيارة', 'اللوحة', 'السائق']}
                rows={data.vehicles.map((veh) => [veh.name, veh.plate_number || '', driverName(veh.driver_id)])} />
              <Table head={['السائق', 'الموبايل', 'السيارة', 'سلف لسه']}
                rows={data.drivers.map((d) => [
                  d.name, d.phone || '',
                  data.vehicles.find((x) => x.id === d.default_vehicle_id || x.driver_id === d.id)?.name || '',
                  money(sum(data.payments.filter((p) => p.driver_id === d.id && !p.is_repaid), (p) => n(p.amount))),
                ])} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
