import { useState, useEffect, useRef } from 'react';
import { toNumber } from '../utils/numbers';
import { WalletTransaction } from '../types';
import {
  getWalletTransactions,
  createWalletTransaction,
  updateWalletTransaction,
  deleteWalletTransaction,
} from '../services/database';
import {
  formatCurrency,
  formatArabicDate,
  getTodayString,
  getMonthDateRange,
} from '../utils/arabic';
import { printOfficialReport } from '../utils/printReport';
import ConfirmModal from './ConfirmModal';
import MarsiliaLogo from './MarsiliaLogo';
import { ArrowUpRight, ArrowDownLeft, Calendar, ChevronDown, X, Printer, Lock } from 'lucide-react';

interface WalletViewProps {
  readOnly?: boolean;
}

export default function WalletView({ readOnly = false }: WalletViewProps = {}) {
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);

  // Default to Current Month
  const currentMonthRange = (() => {
    const now = new Date();
    return getMonthDateRange(now.getFullYear(), now.getMonth() + 1);
  })();

  // Date Filter & Search
  const [startDate, setStartDate] = useState(currentMonthRange.startDate);
  const [endDate, setEndDate] = useState(currentMonthRange.endDate);
  const [isPeriodPickerOpen, setIsPeriodPickerOpen] = useState(false);
  const [filterType, setFilterType] = useState<'all' | 'in' | 'out'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Modal State (Add & Edit)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<WalletTransaction | null>(null);
  const [type, setType] = useState<'in' | 'out'>('in');
  const [amount, setAmount] = useState<number | ''>('');
  const [serviceFee, setServiceFee] = useState<number | ''>('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(getTodayString());
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Delete State
  const [txToDelete, setTxToDelete] = useState<{ id: string; desc: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // PDF Export State
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const tablePrintRef = useRef<HTMLDivElement>(null);

  const loadData = async () => {
    const list = await getWalletTransactions();
    setTransactions(list);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleOpenAdd = (defaultType: 'in' | 'out') => {
    setEditingTx(null);
    setType(defaultType);
    setAmount('');
    setServiceFee('');
    setDescription(''); // فارغ تماماً حسب رغبة المستخدم
    setDate(getTodayString());
    setFormError('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (tx: WalletTransaction) => {
    setEditingTx(tx);
    const txType = tx.type === 'in' || tx.type === 'إضافة' ? 'in' : 'out';
    setType(txType);
    setAmount(tx.amount || '');
    setServiceFee(tx.service_fee !== undefined && tx.service_fee !== null && tx.service_fee > 0 ? tx.service_fee : '');
    setDescription(tx.description || tx.category || '');
    setDate(tx.date || getTodayString());
    setFormError('');
    setIsModalOpen(true);
  };

  const handleDelete = (id: string, desc?: string) => {
    setTxToDelete({ id, desc: desc || 'هذه المعاملة' });
  };

  const handleConfirmDelete = async () => {
    if (!txToDelete) return;
    setIsDeleting(true);
    await deleteWalletTransaction(txToDelete.id);
    setIsDeleting(false);
    setTxToDelete(null);
    await loadData();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!amount || Number(amount) <= 0) {
      setFormError('يرجى كتابة مبلغ صحيح أكبر من الصفر');
      return;
    }

    const numFee = serviceFee === '' ? 0 : Number(serviceFee);
    if (isNaN(numFee) || numFee < 0) {
      setFormError('يرجى إدخال مصاريف خدمة صحيحة (صفر أو أكثر)');
      return;
    }

    const trimmedDesc = description.trim();
    const finalDescription = trimmedDesc || (type === 'in' ? 'استلام من الآخرين' : 'تحويل للآخرين');
    const finalCategory = trimmedDesc || (type === 'in' ? 'استلام' : 'تحويل');

    setIsSaving(true);
    try {
      if (editingTx) {
        await updateWalletTransaction(editingTx.id, {
          date,
          type,
          category: finalCategory,
          amount: Number(amount),
          service_fee: numFee,
          description: finalDescription,
        });
      } else {
        await createWalletTransaction({
          date,
          type,
          category: finalCategory,
          amount: Number(amount),
          service_fee: numFee,
          description: finalDescription,
        });
      }

      setIsModalOpen(false);
      setEditingTx(null);
      await loadData();
    } catch (err) {
      console.error('Failed to save wallet transaction:', err);
      setFormError('فشل حفظ العملية');
    } finally {
      setIsSaving(false);
    }
  };

  // Helper to reliably recognize credit / incoming transactions in all formats
  const isCreditTransaction = (tx: { type?: string }) => {
    const val = (tx.type || '').trim().toLowerCase();
    return (
      val === 'in' ||
      val === 'إضافة' ||
      val === 'اضافة' ||
      val === 'استلام' ||
      val === 'إيداع' ||
      val === 'ايداع' ||
      val === 'قبض'
    );
  };

  // 1. Sort transactions strictly by:
  // - Primary: date ascending (top to bottom: e.g. 14 then 15 then 16)
  // - Secondary: user entry priority (order_seq or order of entry)
  const sortedTransactions = [...transactions].sort((a, b) => {
    const cmpDate = (a.date || '').localeCompare(b.date || '');
    if (cmpDate !== 0) return cmpDate;
    if (typeof a.order_seq === 'number' && typeof b.order_seq === 'number') {
      return a.order_seq - b.order_seq;
    }
    if (a.created_at && b.created_at && a.created_at !== b.created_at) {
      return a.created_at.localeCompare(b.created_at);
    }
    return 0;
  });

  // 2. Compute progressive running balance forward in exact input order without negative numbers
  let running = 0;
  const computedWithBalances = sortedTransactions.map((t) => {
    const amt = Number(t.amount) || 0;
    const fee = Number(t.service_fee) || 0;
    const isCredit = isCreditTransaction(t);
    if (isCredit) {
      running += (amt - fee);
    } else {
      running -= (amt + fee);
    }
    // The real running balance, negatives included: clamping to zero hid a real
    // shortfall and made every balance after the first negative one wrong.
    return {
      ...t,
      amount: amt,
      service_fee: fee,
      isCredit,
      balanceAfter: running,
    };
  });

  // Current balance is the final running balance, including a negative one.
  const currentBalance = running;

  const inCount = computedWithBalances.filter((t) => t.isCredit).length;
  const outCount = computedWithBalances.filter((t) => !t.isCredit).length;

  // 3. For display in UI table: TOP TO BOTTOM BY DATE (ascending: 14 then 15),
  // and in exact order of entry within the same date
  const displayChronological = computedWithBalances;

  // 5. Apply filters (type, date range, search)
  const listWithBalances = displayChronological.filter((t) => {
    if (filterType === 'in' && !t.isCredit) return false;
    if (filterType === 'out' && t.isCredit) return false;
    if (startDate && t.date < startDate) return false;
    if (endDate && t.date > endDate) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const descMatch = (t.description || '').toLowerCase().includes(q);
      const catMatch = (t.category || '').toLowerCase().includes(q);
      return descMatch || catMatch;
    }
    return true;
  });

  // Export PDF Handler
  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    try {
      const typeLabel =
        filterType === 'in' ? 'الإستلام' : filterType === 'out' ? 'التحويل' : 'عمليات الإستلام والتحويل';
      // In print: use the exact same order as on the screen (date ascending + entry priority)
      const sortedForPrint = [...listWithBalances];
      const totalFilteredIn = sortedForPrint
        .filter((t) => t.isCredit)
        .reduce((sum, t) => sum + toNumber(t.amount) - (t.service_fee || 0), 0);
      const totalFilteredOut = sortedForPrint
        .filter((t) => !t.isCredit)
        .reduce((sum, t) => sum + toNumber(t.amount) + (t.service_fee || 0), 0);
      const totalFilteredFees = sortedForPrint
        .reduce((sum, t) => sum + toNumber(t.service_fee), 0);

      await printOfficialReport({
        title: `محفظة فودافون كاش - احمد `,
        period:
          startDate && endDate
            ? `من ${formatArabicDate(startDate)} إلى ${formatArabicDate(endDate)}`
            : startDate
            ? `من ${formatArabicDate(startDate)} إلى ${formatArabicDate(getTodayString())}`
            : endDate
            ? `حتى تاريخ ${formatArabicDate(endDate)}`
            : `حتى تاريخ ${formatArabicDate(getTodayString())}`,
        summaryCards: [
          { label: 'إجمالي الإستلام +', value: formatCurrency(totalFilteredIn) },
          { label: 'إجمالي التحويل والمصاريف -', value: formatCurrency(totalFilteredOut) },
          ...(totalFilteredFees > 0 ? [{ label: 'إجمالي مصاريف الخدمة', value: formatCurrency(totalFilteredFees) }] : []),
          { label: 'الرصيد الحالي بالمحفظة', value: formatCurrency(currentBalance), highlight: true },
        ],
        tables: [
          {
            title: `${typeLabel}`,
            preserveOrder: true,
            columns: [
              { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
              { header: 'التاريخ', align: 'center', render: (item) => formatArabicDate(item.date) },
              {
                header: 'النوع',
                align: 'center',
                render: (item) => (item.isCredit ? 'إستلام +' : 'تحويل -'),
              },
              {
                header: 'السبب',
                align: 'right',
                render: (item) => item.description || item.category || (item.isCredit ? 'إيداع' : 'سحب'),
              },
              {
                header: 'المبلغ',
                align: 'left',
                render: (item) => formatCurrency(item.amount),
              },
              {
                header: 'مصاريف الخدمة',
                align: 'left',
                render: (item) => (item.service_fee && item.service_fee > 0 ? formatCurrency(item.service_fee) : '—'),
              },
              {
                header: 'الرصيد بعد العملية',
                align: 'left',
                render: (item) => formatCurrency(item.balanceAfter),
              },
            ],
            rows: sortedForPrint,
            footerCells: [
              { colSpan: 5, content: 'الرصيد الحالي بالمحفظة:', align: 'right' },
              { content: '', align: 'center' },
              { content: formatCurrency(currentBalance), align: 'left' },
            ],
          },
        ],
      });
    } catch (err) {
      console.error('Error exporting wallet PDF:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10 select-none" dir="rtl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-baseline gap-4">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              المحفظة 
            </h1>
            <span className="text-slate-300">·</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xs text-slate-500 font-medium">الرصيد الحالي:</span>
              <span className="text-xl sm:text-2xl font-bold font-mono text-emerald-700">
                {formatCurrency(currentBalance)}
              </span>
            </div>
          </div>
        </div>

        {/* Top Header Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Export PDF Button: ICON ONLY (hidden in readOnly mode) */}
          {!readOnly && (
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isExportingPdf || listWithBalances.length === 0}
              className="p-2 bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white rounded-lg transition shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center"
              title="طباعة كشف المحفظة"
              aria-label="طباعة كشف المحفظة"
            >
              <Printer className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Action Cards (تحويل و استلام) */}
      {!readOnly && (
        <div className="flex items-center gap-3 flex-wrap justify-start">
          {/* تحويل */}
          <button
            type="button"
            onClick={() => handleOpenAdd('out')}
            className="bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-rose-300 rounded-xl px-4 py-2.5 flex items-center gap-3 transition-all duration-150 cursor-pointer text-right group shadow-2xs hover:shadow-xs active:scale-[0.99]"
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#c0223c] flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
              <ArrowUpRight className="w-4 h-4 sm:w-5 sm:h-5 text-white stroke-[2.5]" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-rose-950 transition-colors">
                تحويل
              </span>
              <span className="text-[11px] text-slate-500 font-medium">
                {outCount} تحويل
              </span>
            </div>
          </button>

          {/* استلام */}
          <button
            type="button"
            onClick={() => handleOpenAdd('in')}
            className="bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-emerald-300 rounded-xl px-4 py-2.5 flex items-center gap-3 transition-all duration-150 cursor-pointer text-right group shadow-2xs hover:shadow-xs active:scale-[0.99]"
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#138a36] flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
              <ArrowDownLeft className="w-4 h-4 sm:w-5 sm:h-5 text-white stroke-[2.5]" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-emerald-950 transition-colors">
                استلام
              </span>
              <span className="text-[11px] text-slate-500 font-medium">
                {inCount} تحويل
              </span>
            </div>
          </button>
        </div>
      )}

      {/* Filter row */}
      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {/* Status Filter Buttons with Arrows */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilterType('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                filterType === 'all'
                  ? 'bg-slate-900 text-white font-bold'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              عمليات الاستلام والتحويل({transactions.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('in')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                filterType === 'in'
                  ? 'bg-emerald-700 text-white font-bold'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>استلام ({inCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setFilterType('out')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                filterType === 'out'
                  ? 'bg-[#c0223c] text-white font-bold'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>تحويل ({outCount})</span>
            </button>
          </div>

          {/* Manager Mode Quick All/Month Filter vs Normal Mode Period Picker */}
          {readOnly ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  !startDate && !endDate
                    ? 'bg-slate-900 text-white font-bold'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                كل العمليات
              </button>
              <button
                type="button"
                onClick={() => {
                  setStartDate(currentMonthRange.startDate);
                  setEndDate(currentMonthRange.endDate);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  startDate === currentMonthRange.startDate && endDate === currentMonthRange.endDate
                    ? 'bg-slate-900 text-white font-bold'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                الشهر الحالي
              </button>
            </div>
          ) : (
            /* Clean Period Selector (تحديد فترة) */
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsPeriodPickerOpen((prev) => !prev)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center gap-1.5 transition cursor-pointer border border-slate-200"
                title="تحديد فترة"
              >
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span>
                {startDate === currentMonthRange.startDate && endDate === currentMonthRange.endDate
                  ? 'الشهر الحالي'
                  : startDate && endDate
                  ? `${formatArabicDate(startDate)} - ${formatArabicDate(endDate)}`
                  : 'تحديد فترة'}
              </span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            {isPeriodPickerOpen && (
              <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200 p-3.5 z-30 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="font-bold text-xs text-slate-800">تحديد الفترة </span>
                  <button
                    type="button"
                    onClick={() => setIsPeriodPickerOpen(false)}
                    className="text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="text-[11px] text-slate-500 font-medium block mb-1">من تاريخ:</label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono bg-slate-50 focus:bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 font-medium block mb-1">إلى تاريخ:</label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono bg-slate-50 focus:bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900 outline-none"
                    />
                  </div>
                </div>

                <div className="pt-1 flex items-center justify-between gap-1.5 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate(currentMonthRange.startDate);
                      setEndDate(currentMonthRange.endDate);
                      setIsPeriodPickerOpen(false);
                    }}
                    className="px-2 py-1 text-2xs font-bold text-amber-700 hover:bg-amber-50 rounded transition cursor-pointer"
                  >
                    الشهر الحالي
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate('');
                      setEndDate('');
                      setIsPeriodPickerOpen(false);
                    }}
                    className="px-2 py-1 text-2xs font-bold text-slate-600 hover:bg-slate-100 rounded transition cursor-pointer"
                  >
                    كل الفترات
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPeriodPickerOpen(false)}
                    className="px-3 py-1 bg-slate-900 text-white rounded-lg text-2xs font-bold hover:bg-slate-800 transition cursor-pointer"
                  >
                    تطبيق
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

        <div className="w-full sm:w-64 relative">
          <input
            type="text"
            placeholder="بحث ..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full px-3 py-1 border border-slate-200 rounded-md bg-slate-50 text-xs outline-none focus:bg-white focus:border-orange-500"
          />
        </div>
      </div>

      {/* Transactions Table & Print Wrapper */}
      <div ref={tablePrintRef} className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-2xs">
        {/* PDF Header (Only in Print / PDF export) */}
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <MarsiliaLogo variant="dark" size="sm" showSubtitle={false} />
            <div>
              <h2 className="text-sm font-black text-slate-900">
              {filterType === 'in' ? 'إستلام' : filterType === 'out' ? 'تحويل' : 'عمليات التحويل والاستلام '}
              </h2>
              {!readOnly && (
                <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                  التاريخ : {formatArabicDate(getTodayString())}
                  {startDate && endDate
                    ? ` • الفترة من ${formatArabicDate(startDate)} إلى ${formatArabicDate(endDate)}`
                    : startDate
                    ? ` • من ${formatArabicDate(startDate)}`
                    : endDate
                    ? ` • حتى ${formatArabicDate(endDate)}`
                    : ''}
                </p>
              )}
            </div>
          </div>
          <div className="text-left font-mono">
            <span className="text-[11px] text-slate-500 block">الرصيدالحالي بالمحفظة</span>
            <span className="text-base font-black text-emerald-700">
              {formatCurrency(currentBalance)}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                <th className="py-2.5 px-3.5">التاريخ</th>
                <th className="py-2.5 px-3.5">النوع</th>
                <th className="py-2.5 px-3.5">السبب</th>
                <th className="py-2.5 px-3.5">المبلغ</th>
                <th className="py-2.5 px-3.5">مصاريف الخدمة</th>
                <th className="py-2.5 px-3.5">الرصيد بعد العملية</th>
                {!readOnly && <th className="py-2.5 px-3.5 text-center no-print">الإجراءات</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {listWithBalances.length === 0 ? (
                <tr>
                  <td colSpan={readOnly ? 6 : 7} className="py-12 text-center text-slate-400 text-xs">
                    لا يوجد 
                  </td>
                </tr>
              ) : (
                listWithBalances.map((item) => {
                  const isCredit = item.isCredit;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition">
                      {/* التاريخ */}
                      <td className="py-2.5 px-3.5 text-slate-600 font-mono whitespace-nowrap">
                        {formatArabicDate(item.date)}
                      </td>

                      {/* النوع */}
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold border inline-flex items-center gap-1 ${
                            isCredit
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          {isCredit ? (
                            <>
                              <ArrowDownLeft className="w-3 h-3 text-emerald-600" />
                              <span>استلام</span>
                            </>
                          ) : (
                            <>
                              <ArrowUpRight className="w-3 h-3 text-rose-600" />
                              <span>تحويل</span>
                            </>
                          )}
                        </span>
                      </td>

                      {/* السبب / البيان (اختياري) */}
                      <td className="py-2.5 px-3.5 font-bold text-slate-900">
                        {item.description || item.category || (isCredit ? 'استلام' : 'تحويل')}
                      </td>

                      {/* المبلغ */}
                      <td className="py-2.5 px-3.5 font-mono font-bold whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 ${isCredit ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {isCredit ? (
                            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                          )}
                          <span>{formatCurrency(item.amount)}</span>
                        </span>
                      </td>

                      {/* مصاريف الخدمة */}
                      <td className="py-2.5 px-3.5 font-mono whitespace-nowrap">
                        {item.service_fee && item.service_fee > 0 ? (
                          <span className="text-rose-600 font-semibold text-xs">
                            {formatCurrency(item.service_fee)}
                          </span>
                        ) : (
                          <span className="text-slate-300 font-normal">—</span>
                        )}
                      </td>

                      {/* الرصيد بعد العملية */}
                      <td className="py-2.5 px-3.5 font-mono font-semibold text-slate-700 whitespace-nowrap">
                        {formatCurrency(item.balanceAfter)}
                      </td>

                      {/* الإجراءات (تعديل وحذف) */}
                      {!readOnly && (
                        <td className="py-2.5 px-3.5 text-center whitespace-nowrap no-print">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(item)}
                              className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-amber-600 hover:bg-amber-50 rounded transition cursor-pointer"
                              title="تعديل العملية"
                            >
                              تعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item.id, item.description)}
                              className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded transition cursor-pointer"
                              title="حذف العملية"
                            >
                              حذف
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal (Add & Edit) */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-md w-full p-5 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <h3 className="font-bold text-sm text-slate-900">
                {editingTx
                  ? 'تعديل عملية بالمحفظة'
                  : type === 'in'
                  ? 'استلام من الآخرين'
                  : 'تحويل للآخرين'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-3.5 p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg flex items-center gap-2">
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3.5">
              {/* Type Switcher when editing */}
              {editingTx && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">نوع العملية</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setType('in')}
                      className={`py-1.5 text-xs font-bold rounded-md border transition cursor-pointer ${
                        type === 'in'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-400'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      استلام (+)
                    </button>
                    <button
                      type="button"
                      onClick={() => setType('out')}
                      className={`py-1.5 text-xs font-bold rounded-md border transition cursor-pointer ${
                        type === 'out'
                          ? 'bg-rose-50 text-rose-800 border-rose-400'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      تحويل (-)
                    </button>
                  </div>
                </div>
              )}

              {/* Amount */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {type === 'in' ? 'المبلغ المستلم (ج.م)' : 'مبلغ التحويل (ج.م)'}
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-md text-sm font-mono font-bold bg-slate-50 focus:bg-white focus:border-orange-500 outline-none"
                  autoFocus
                />
              </div>

              {/* Service Fee (مصاريف الخدمة) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    مصاريف الخدمة (ج.م)
                  </label>
                  <span className="text-[11px] text-slate-400 font-normal">اختياري</span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="0"
                  value={serviceFee}
                  onChange={(e) => setServiceFee(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-md text-sm font-mono bg-slate-50 focus:bg-white focus:border-orange-500 outline-none"
                />
                {Number(serviceFee) > 0 && (
                  <div className="mt-1.5 p-2 bg-rose-50/70 border border-rose-100 rounded-md text-[11px] text-rose-800 flex items-center justify-between font-medium">
                    <span>{type === 'out' ? 'إجمالي المخصوم من المحفظة:' : 'صافي المضاف للمحفظة:'}</span>
                    <span className="font-mono font-bold text-xs text-rose-900">
                      {formatCurrency(
                        type === 'out'
                          ? (Number(amount) || 0) + Number(serviceFee)
                          : Math.max(0, (Number(amount) || 0) - Number(serviceFee))
                      )}
                    </span>
                  </div>
                )}
              </div>

              {/* Reason (السبب) - Optional for both In and Out */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    السبب
                  </label>
                 
                </div>
                <input
                  type="text"
                  
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-md text-xs bg-slate-50 focus:bg-white focus:border-orange-500 outline-none font-medium"
                />
              </div>

              {/* Date */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">التاريخ</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-md text-xs bg-slate-50 focus:bg-white focus:border-orange-500 outline-none font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 border border-slate-200 text-slate-600 rounded-md font-medium hover:bg-slate-50 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className={`px-4 py-1.5 text-white rounded-md font-semibold cursor-pointer transition shadow-2xs ${
                    type === 'in'
                      ? 'bg-emerald-700 hover:bg-emerald-800'
                      : 'bg-slate-900 hover:bg-slate-800'
                  }`}
                >
                  {isSaving ? 'جاري الحفظ...' : editingTx ? 'حفظ التعديلات' : 'حفظ العملية'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmModal
        isOpen={Boolean(txToDelete)}
        title="حذف عملية محفظة"
        message={`هل أنت متأكد من حذف ${txToDelete?.desc || 'هذه العملية'}؟.`}
        isDeleting={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setTxToDelete(null)}
      />
    </div>
  );
}


















// import { useState, useEffect, useRef } from 'react';
// import { WalletTransaction } from '../types';
// import {
//   getWalletTransactions,
//   createWalletTransaction,
//   updateWalletTransaction,
//   deleteWalletTransaction,
// } from '../services/database';
// import {
//   formatCurrency,
//   formatArabicDate,
//   getTodayString,
//   getMonthDateRange,
// } from '../utils/arabic';
// import { printOfficialReport } from '../utils/printReport';
// import ConfirmModal from './ConfirmModal';
// import MarsiliaLogo from './MarsiliaLogo';
// import { ArrowUpRight, ArrowDownLeft, Calendar, ChevronDown, X, Printer } from 'lucide-react';

// export default function WalletView() {
//   const [transactions, setTransactions] = useState<WalletTransaction[]>([]);

//   // Default to Current Month
//   const currentMonthRange = (() => {
//     const now = new Date();
//     return getMonthDateRange(now.getFullYear(), now.getMonth() + 1);
//   })();

//   // Date Filter & Search
//   const [startDate, setStartDate] = useState(currentMonthRange.startDate);
//   const [endDate, setEndDate] = useState(currentMonthRange.endDate);
//   const [isPeriodPickerOpen, setIsPeriodPickerOpen] = useState(false);
//   const [filterType, setFilterType] = useState<'all' | 'in' | 'out'>('all');
//   const [searchTerm, setSearchTerm] = useState('');

//   // Modal State (Add & Edit)
//   const [isModalOpen, setIsModalOpen] = useState(false);
//   const [editingTx, setEditingTx] = useState<WalletTransaction | null>(null);
//   const [type, setType] = useState<'in' | 'out'>('in');
//   const [amount, setAmount] = useState<number | ''>('');
//   const [serviceFee, setServiceFee] = useState<number | ''>('');
//   const [description, setDescription] = useState('');
//   const [date, setDate] = useState(getTodayString());
//   const [formError, setFormError] = useState('');
//   const [isSaving, setIsSaving] = useState(false);

//   // Delete State
//   const [txToDelete, setTxToDelete] = useState<{ id: string; desc: string } | null>(null);
//   const [isDeleting, setIsDeleting] = useState(false);

//   // PDF Export State
//   const [isExportingPdf, setIsExportingPdf] = useState(false);
//   const tablePrintRef = useRef<HTMLDivElement>(null);

//   const loadData = async () => {
//     const list = await getWalletTransactions();
//     setTransactions(list);
//   };

//   useEffect(() => {
//     loadData();
//   }, []);

//   const handleOpenAdd = (defaultType: 'in' | 'out') => {
//     setEditingTx(null);
//     setType(defaultType);
//     setAmount('');
//     setServiceFee('');
//     setDescription(''); // فارغ تماماً حسب رغبة المستخدم
//     setDate(getTodayString());
//     setFormError('');
//     setIsModalOpen(true);
//   };

//   const handleOpenEdit = (tx: WalletTransaction) => {
//     setEditingTx(tx);
//     const txType = tx.type === 'in' || tx.type === 'إضافة' ? 'in' : 'out';
//     setType(txType);
//     setAmount(tx.amount || '');
//     setServiceFee(tx.service_fee !== undefined && tx.service_fee !== null && tx.service_fee > 0 ? tx.service_fee : '');
//     setDescription(tx.description || tx.category || '');
//     setDate(tx.date || getTodayString());
//     setFormError('');
//     setIsModalOpen(true);
//   };

//   const handleDelete = (id: string, desc?: string) => {
//     setTxToDelete({ id, desc: desc || 'هذه المعاملة' });
//   };

//   const handleConfirmDelete = async () => {
//     if (!txToDelete) return;
//     setIsDeleting(true);
//     await deleteWalletTransaction(txToDelete.id);
//     setIsDeleting(false);
//     setTxToDelete(null);
//     await loadData();
//   };

//   const handleSave = async (e: React.FormEvent) => {
//     e.preventDefault();
//     setFormError('');
//     if (!amount || Number(amount) <= 0) {
//       setFormError('يرجى كتابة مبلغ صحيح أكبر من الصفر');
//       return;
//     }

//     const numFee = serviceFee === '' ? 0 : Number(serviceFee);
//     if (isNaN(numFee) || numFee < 0) {
//       setFormError('يرجى إدخال مصاريف خدمة صحيحة (صفر أو أكثر)');
//       return;
//     }

//     const trimmedDesc = description.trim();
//     const finalDescription = trimmedDesc || (type === 'in' ? 'استلام من الآخرين' : 'تحويل للآخرين');
//     const finalCategory = trimmedDesc || (type === 'in' ? 'استلام' : 'تحويل');

//     setIsSaving(true);
//     try {
//       if (editingTx) {
//         await updateWalletTransaction(editingTx.id, {
//           date,
//           type,
//           category: finalCategory,
//           amount: Number(amount),
//           service_fee: numFee,
//           description: finalDescription,
//         });
//       } else {
//         await createWalletTransaction({
//           date,
//           type,
//           category: finalCategory,
//           amount: Number(amount),
//           service_fee: numFee,
//           description: finalDescription,
//         });
//       }

//       setIsModalOpen(false);
//       setEditingTx(null);
//       await loadData();
//     } catch (err) {
//       console.error('Failed to save wallet transaction:', err);
//       setFormError('فشل حفظ العملية');
//     } finally {
//       setIsSaving(false);
//     }
//   };

//   // Helper to reliably recognize credit / incoming transactions in all formats
//   const isCreditTransaction = (tx: { type?: string }) => {
//     const val = (tx.type || '').trim().toLowerCase();
//     return (
//       val === 'in' ||
//       val === 'إضافة' ||
//       val === 'اضافة' ||
//       val === 'استلام' ||
//       val === 'إيداع' ||
//       val === 'ايداع' ||
//       val === 'قبض'
//     );
//   };

//   // 1. Sort transactions strictly by:
//   // - Primary: date ascending (top to bottom: e.g. 14 then 15 then 16)
//   // - Secondary: user entry priority (order_seq or order of entry)
//   const sortedTransactions = [...transactions].sort((a, b) => {
//     const cmpDate = (a.date || '').localeCompare(b.date || '');
//     if (cmpDate !== 0) return cmpDate;
//     if (typeof a.order_seq === 'number' && typeof b.order_seq === 'number') {
//       return a.order_seq - b.order_seq;
//     }
//     if (a.created_at && b.created_at && a.created_at !== b.created_at) {
//       return a.created_at.localeCompare(b.created_at);
//     }
//     return 0;
//   });

//   // 2. Compute progressive running balance forward in exact input order without negative numbers
//   let running = 0;
//   const computedWithBalances = sortedTransactions.map((t) => {
//     const amt = Number(t.amount) || 0;
//     const fee = Number(t.service_fee) || 0;
//     const isCredit = isCreditTransaction(t);
//     if (isCredit) {
//       running += (amt - fee);
//     } else {
//       running -= (amt + fee);
//     }
//     // Prevent any negative numbers as requested
//     const safeBalance = Math.max(0, running);
//     return {
//       ...t,
//       amount: amt,
//       service_fee: fee,
//       isCredit,
//       balanceAfter: safeBalance,
//     };
//   });

//   // Current balance is the final balance (or 0 if empty / never negative)
//   const currentBalance = Math.max(0, running);

//   const inCount = computedWithBalances.filter((t) => t.isCredit).length;
//   const outCount = computedWithBalances.filter((t) => !t.isCredit).length;

//   // 3. For display in UI table: TOP TO BOTTOM BY DATE (ascending: 14 then 15),
//   // and in exact order of entry within the same date
//   const displayChronological = computedWithBalances;

//   // 5. Apply filters (type, date range, search)
//   const listWithBalances = displayChronological.filter((t) => {
//     if (filterType === 'in' && !t.isCredit) return false;
//     if (filterType === 'out' && t.isCredit) return false;
//     if (startDate && t.date < startDate) return false;
//     if (endDate && t.date > endDate) return false;
//     if (searchTerm) {
//       const q = searchTerm.toLowerCase();
//       const descMatch = (t.description || '').toLowerCase().includes(q);
//       const catMatch = (t.category || '').toLowerCase().includes(q);
//       return descMatch || catMatch;
//     }
//     return true;
//   });

//   // Export PDF Handler
//   const handleExportPdf = async () => {
//     setIsExportingPdf(true);
//     try {
//       const typeLabel =
//         filterType === 'in' ? 'الإستلام' : filterType === 'out' ? 'التحويل' : 'عمليات الإستلام والتحويل';
//       // In print: use the exact same order as on the screen (date ascending + entry priority)
//       const sortedForPrint = [...listWithBalances];
//       const totalFilteredIn = sortedForPrint
//         .filter((t) => t.isCredit)
//         .reduce((sum, t) => sum + toNumber(t.amount) - (t.service_fee || 0), 0);
//       const totalFilteredOut = sortedForPrint
//         .filter((t) => !t.isCredit)
//         .reduce((sum, t) => sum + toNumber(t.amount) + (t.service_fee || 0), 0);
//       const totalFilteredFees = sortedForPrint
//         .reduce((sum, t) => sum + toNumber(t.service_fee), 0);

//       await printOfficialReport({
//         title: `محفظة فودافون كاش - احمد `,
//         period:
//           startDate && endDate
//             ? `من ${formatArabicDate(startDate)} إلى ${formatArabicDate(endDate)}`
//             : startDate
//             ? `من ${formatArabicDate(startDate)} إلى ${formatArabicDate(getTodayString())}`
//             : endDate
//             ? `حتى تاريخ ${formatArabicDate(endDate)}`
//             : `حتى تاريخ ${formatArabicDate(getTodayString())}`,
//         summaryCards: [
//           { label: 'إجمالي الإستلام +', value: formatCurrency(totalFilteredIn) },
//           { label: 'إجمالي التحويل والمصاريف -', value: formatCurrency(totalFilteredOut) },
//           ...(totalFilteredFees > 0 ? [{ label: 'إجمالي مصاريف الخدمة', value: formatCurrency(totalFilteredFees) }] : []),
//           { label: 'الرصيد الحالي بالمحفظة', value: formatCurrency(currentBalance), highlight: true },
//         ],
//         tables: [
//           {
//             title: `${typeLabel}`,
//             preserveOrder: true,
//             columns: [
//               { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
//               { header: 'التاريخ', align: 'center', render: (item) => formatArabicDate(item.date) },
//               {
//                 header: 'النوع',
//                 align: 'center',
//                 render: (item) => (item.isCredit ? 'إستلام +' : 'تحويل -'),
//               },
//               {
//                 header: 'السبب',
//                 align: 'right',
//                 render: (item) => item.description || item.category || (item.isCredit ? 'إيداع' : 'سحب'),
//               },
//               {
//                 header: 'المبلغ',
//                 align: 'left',
//                 render: (item) => formatCurrency(item.amount),
//               },
//               {
//                 header: 'مصاريف الخدمة',
//                 align: 'left',
//                 render: (item) => (item.service_fee && item.service_fee > 0 ? formatCurrency(item.service_fee) : '—'),
//               },
//               {
//                 header: 'الرصيد بعد العملية',
//                 align: 'left',
//                 render: (item) => formatCurrency(item.balanceAfter),
//               },
//             ],
//             rows: sortedForPrint,
//             footerCells: [
//               { colSpan: 5, content: 'الرصيد الحالي بالمحفظة:', align: 'right' },
//               { content: '', align: 'center' },
//               { content: formatCurrency(currentBalance), align: 'left' },
//             ],
//           },
//         ],
//       });
//     } catch (err) {
//       console.error('Error exporting wallet PDF:', err);
//     } finally {
//       setIsExportingPdf(false);
//     }
//   };

//   return (
//     <div className="space-y-6 max-w-7xl mx-auto pb-10 select-none" dir="rtl">
//       {/* Top Header */}
//       <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
//         <div>
//           <div className="flex items-baseline gap-4">
//             <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
//               المحفظة 
//             </h1>
//             <span className="text-slate-300">·</span>
//             <div className="flex items-baseline gap-1.5">
//               <span className="text-xs text-slate-500 font-medium">الرصيد الحالي:</span>
//               <span className="text-xl sm:text-2xl font-bold font-mono text-emerald-700">
//                 {formatCurrency(currentBalance)}
//               </span>
//             </div>
//           </div>
//         </div>

//         {/* Top Header Actions */}
//         <div className="flex items-center gap-2 flex-wrap">
//           {/* Export PDF Button: ICON ONLY */}
//           <button
//             type="button"
//             onClick={handleExportPdf}
//             disabled={isExportingPdf || listWithBalances.length === 0}
//             className="p-2 bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white rounded-lg transition shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center"
//             title="طباعة كشف المحفظة"
//             aria-label="طباعة كشف المحفظة"
//           >
//             <Printer className="w-4 h-4" />
//           </button>
//         </div>
//       </div>

//       {/* Action Cards (تحويل و استلام - مدمجين أصغر ناحية اليمين) */}
//       <div className="flex items-center gap-3 flex-wrap justify-start">
//         {/* تحويل */}
//         <button
//           type="button"
//           onClick={() => handleOpenAdd('out')}
//           className="bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-rose-300 rounded-xl px-4 py-2.5 flex items-center gap-3 transition-all duration-150 cursor-pointer text-right group shadow-2xs hover:shadow-xs active:scale-[0.99]"
//         >
//           <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#c0223c] flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
//             <ArrowUpRight className="w-4 h-4 sm:w-5 sm:h-5 text-white stroke-[2.5]" />
//           </div>
//           <div className="flex flex-col">
//             <span className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-rose-950 transition-colors">
//               تحويل
//             </span>
//             <span className="text-[11px] text-slate-500 font-medium">
//               {outCount} تحويل
//             </span>
//           </div>
//         </button>

//         {/* استلام */}
//         <button
//           type="button"
//           onClick={() => handleOpenAdd('in')}
//           className="bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-emerald-300 rounded-xl px-4 py-2.5 flex items-center gap-3 transition-all duration-150 cursor-pointer text-right group shadow-2xs hover:shadow-xs active:scale-[0.99]"
//         >
//           <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#138a36] flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
//             <ArrowDownLeft className="w-4 h-4 sm:w-5 sm:h-5 text-white stroke-[2.5]" />
//           </div>
//           <div className="flex flex-col">
//             <span className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-emerald-950 transition-colors">
//               استلام
//             </span>
//             <span className="text-[11px] text-slate-500 font-medium">
//               {inCount} تحويل
//             </span>
//           </div>
//         </button>
//       </div>

//       {/* Filter row */}
//       <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
//         <div className="flex flex-wrap items-center gap-3">
//           {/* Status Filter Buttons with Arrows */}
//           <div className="flex items-center gap-1.5">
//             <button
//               type="button"
//               onClick={() => setFilterType('all')}
//               className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
//                 filterType === 'all'
//                   ? 'bg-slate-900 text-white font-bold'
//                   : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
//               }`}
//             >
//               عمليات الاستلام والتحويل({transactions.length})
//             </button>
//             <button
//               type="button"
//               onClick={() => setFilterType('in')}
//               className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
//                 filterType === 'in'
//                   ? 'bg-emerald-700 text-white font-bold'
//                   : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
//               }`}
//             >
//               <ArrowDownLeft className="w-3.5 h-3.5" />
//               <span>استلام ({inCount})</span>
//             </button>
//             <button
//               type="button"
//               onClick={() => setFilterType('out')}
//               className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
//                 filterType === 'out'
//                   ? 'bg-[#c0223c] text-white font-bold'
//                   : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
//               }`}
//             >
//               <ArrowUpRight className="w-3.5 h-3.5" />
//               <span>تحويل ({outCount})</span>
//             </button>
//           </div>

//           {/* Clean Period Selector (تحديد فترة) */}
//           <div className="relative">
//             <button
//               type="button"
//               onClick={() => setIsPeriodPickerOpen((prev) => !prev)}
//               className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center gap-1.5 transition cursor-pointer border border-slate-200"
//               title="تحديد فترة"
//             >
//               <Calendar className="w-3.5 h-3.5 text-slate-500" />
//               <span>
//                 {startDate === currentMonthRange.startDate && endDate === currentMonthRange.endDate
//                   ? 'الشهر الحالي'
//                   : startDate && endDate
//                   ? `${formatArabicDate(startDate)} - ${formatArabicDate(endDate)}`
//                   : 'تحديد فترة'}
//               </span>
//               <ChevronDown className="w-3 h-3 text-slate-400" />
//             </button>

//             {isPeriodPickerOpen && (
//               <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200 p-3.5 z-30 space-y-3">
//                 <div className="flex items-center justify-between border-b border-slate-100 pb-2">
//                   <span className="font-bold text-xs text-slate-800">تحديد الفترة </span>
//                   <button
//                     type="button"
//                     onClick={() => setIsPeriodPickerOpen(false)}
//                     className="text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
//                   >
//                     <X className="w-3.5 h-3.5" />
//                   </button>
//                 </div>

//                 <div className="space-y-2">
//                   <div>
//                     <label className="text-[11px] text-slate-500 font-medium block mb-1">من تاريخ:</label>
//                     <input
//                       type="date"
//                       value={startDate}
//                       onChange={(e) => setStartDate(e.target.value)}
//                       className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono bg-slate-50 focus:bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900 outline-none"
//                     />
//                   </div>
//                   <div>
//                     <label className="text-[11px] text-slate-500 font-medium block mb-1">إلى تاريخ:</label>
//                     <input
//                       type="date"
//                       value={endDate}
//                       onChange={(e) => setEndDate(e.target.value)}
//                       className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono bg-slate-50 focus:bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900 outline-none"
//                     />
//                   </div>
//                 </div>

//                 <div className="pt-1 flex items-center justify-between gap-1.5 border-t border-slate-100">
//                   <button
//                     type="button"
//                     onClick={() => {
//                       setStartDate(currentMonthRange.startDate);
//                       setEndDate(currentMonthRange.endDate);
//                       setIsPeriodPickerOpen(false);
//                     }}
//                     className="px-2 py-1 text-2xs font-bold text-amber-700 hover:bg-amber-50 rounded transition cursor-pointer"
//                   >
//                     الشهر الحالي
//                   </button>
//                   <button
//                     type="button"
//                     onClick={() => {
//                       setStartDate('');
//                       setEndDate('');
//                       setIsPeriodPickerOpen(false);
//                     }}
//                     className="px-2 py-1 text-2xs font-bold text-slate-600 hover:bg-slate-100 rounded transition cursor-pointer"
//                   >
//                     كل الفترات
//                   </button>
//                   <button
//                     type="button"
//                     onClick={() => setIsPeriodPickerOpen(false)}
//                     className="px-3 py-1 bg-slate-900 text-white rounded-lg text-2xs font-bold hover:bg-slate-800 transition cursor-pointer"
//                   >
//                     تطبيق
//                   </button>
//                 </div>
//               </div>
//             )}
//           </div>
//         </div>

//         <div className="w-full sm:w-64 relative">
//           <input
//             type="text"
//             placeholder="بحث ..."
//             value={searchTerm}
//             onChange={(e) => setSearchTerm(e.target.value)}
//             className="w-full px-3 py-1 border border-slate-200 rounded-md bg-slate-50 text-xs outline-none focus:bg-white focus:border-orange-500"
//           />
//         </div>
//       </div>

//       {/* Transactions Table & Print Wrapper */}
//       <div ref={tablePrintRef} className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-2xs">
//         {/* PDF Header (Only in Print / PDF export) */}
//         <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
//           <div className="flex items-center gap-3">
//             <MarsiliaLogo variant="dark" size="sm" showSubtitle={false} />
//             <div>
//               <h2 className="text-sm font-black text-slate-900">
//               {filterType === 'in' ? 'إستلام' : filterType === 'out' ? 'تحويل' : 'عمليات التحويل والاستلام '}
//               </h2>
//               <p className="text-[11px] text-slate-500 font-medium mt-0.5">
//                 التاريخ : {formatArabicDate(getTodayString())}
//                 {startDate && endDate
//                   ? ` • الفترة من ${formatArabicDate(startDate)} إلى ${formatArabicDate(endDate)}`
//                   : startDate
//                   ? ` • من ${formatArabicDate(startDate)}`
//                   : endDate
//                   ? ` • حتى ${formatArabicDate(endDate)}`
//                   : ''}
//               </p>
//             </div>
//           </div>
//           <div className="text-left font-mono">
//             <span className="text-[11px] text-slate-500 block">الرصيدالحالي بالمحفظة</span>
//             <span className="text-base font-black text-emerald-700">
//               {formatCurrency(currentBalance)}
//             </span>
//           </div>
//         </div>

//         <div className="overflow-x-auto">
//           <table className="w-full text-right border-collapse text-xs">
//             <thead>
//               <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
//                 <th className="py-2.5 px-3.5">التاريخ</th>
//                 <th className="py-2.5 px-3.5">النوع</th>
//                 <th className="py-2.5 px-3.5">السبب</th>
//                 <th className="py-2.5 px-3.5">المبلغ</th>
//                 <th className="py-2.5 px-3.5">مصاريف الخدمة</th>
//                 <th className="py-2.5 px-3.5">الرصيد بعد العملية</th>
//                 <th className="py-2.5 px-3.5 text-center no-print">الإجراءات</th>
//               </tr>
//             </thead>
//             <tbody className="divide-y divide-slate-100 font-medium">
//               {listWithBalances.length === 0 ? (
//                 <tr>
//                   <td colSpan={7} className="py-12 text-center text-slate-400 text-xs">
//                     لا يوجد 
//                   </td>
//                 </tr>
//               ) : (
//                 listWithBalances.map((item) => {
//                   const isCredit = item.isCredit;
//                   return (
//                     <tr key={item.id} className="hover:bg-slate-50/70 transition">
//                       {/* التاريخ */}
//                       <td className="py-2.5 px-3.5 text-slate-600 font-mono whitespace-nowrap">
//                         {formatArabicDate(item.date)}
//                       </td>

//                       {/* النوع */}
//                       <td className="py-2.5 px-3.5 whitespace-nowrap">
//                         <span
//                           className={`px-2 py-0.5 rounded text-[11px] font-semibold border inline-flex items-center gap-1 ${
//                             isCredit
//                               ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
//                               : 'bg-rose-50 text-rose-800 border-rose-200'
//                           }`}
//                         >
//                           {isCredit ? (
//                             <>
//                               <ArrowDownLeft className="w-3 h-3 text-emerald-600" />
//                               <span>استلام</span>
//                             </>
//                           ) : (
//                             <>
//                               <ArrowUpRight className="w-3 h-3 text-rose-600" />
//                               <span>تحويل</span>
//                             </>
//                           )}
//                         </span>
//                       </td>

//                       {/* السبب / البيان (اختياري) */}
//                       <td className="py-2.5 px-3.5 font-bold text-slate-900">
//                         {item.description || item.category || (isCredit ? 'استلام' : 'تحويل')}
//                       </td>

//                       {/* المبلغ */}
//                       <td className="py-2.5 px-3.5 font-mono font-bold whitespace-nowrap">
//                         <span className={`inline-flex items-center gap-1 ${isCredit ? 'text-emerald-700' : 'text-rose-700'}`}>
//                           {isCredit ? (
//                             <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
//                           ) : (
//                             <ArrowUpRight className="w-3.5 h-3.5 text-rose-600 shrink-0" />
//                           )}
//                           <span>{formatCurrency(item.amount)}</span>
//                         </span>
//                       </td>

//                       {/* مصاريف الخدمة */}
//                       <td className="py-2.5 px-3.5 font-mono whitespace-nowrap">
//                         {item.service_fee && item.service_fee > 0 ? (
//                           <span className="text-rose-600 font-semibold text-xs">
//                             {formatCurrency(item.service_fee)}
//                           </span>
//                         ) : (
//                           <span className="text-slate-300 font-normal">—</span>
//                         )}
//                       </td>

//                       {/* الرصيد بعد العملية */}
//                       <td className="py-2.5 px-3.5 font-mono font-semibold text-slate-700 whitespace-nowrap">
//                         {formatCurrency(item.balanceAfter)}
//                       </td>

//                       {/* الإجراءات (تعديل وحذف) */}
//                       <td className="py-2.5 px-3.5 text-center whitespace-nowrap no-print">
//                         <div className="inline-flex items-center gap-1">
//                           <button
//                             type="button"
//                             onClick={() => handleOpenEdit(item)}
//                             className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-amber-600 hover:bg-amber-50 rounded transition cursor-pointer"
//                             title="تعديل العملية"
//                           >
//                             تعديل
//                           </button>
//                           <button
//                             type="button"
//                             onClick={() => handleDelete(item.id, item.description)}
//                             className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded transition cursor-pointer"
//                             title="حذف العملية"
//                           >
//                             حذف
//                           </button>
//                         </div>
//                       </td>
//                     </tr>
//                   );
//                 })
//               )}
//             </tbody>
//           </table>
//         </div>
//       </div>

//       {/* Modal (Add & Edit) */}
//       {isModalOpen && (
//         <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
//           <div className="bg-white rounded-lg max-w-md w-full p-5 shadow-xl border border-slate-200">
//             <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
//               <h3 className="font-bold text-sm text-slate-900">
//                 {editingTx
//                   ? 'تعديل عملية بالمحفظة'
//                   : type === 'in'
//                   ? 'استلام من الآخرين'
//                   : 'تحويل للآخرين'}
//               </h3>
//               <button
//                 type="button"
//                 onClick={() => setIsModalOpen(false)}
//                 className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
//                 title="إغلاق"
//                 aria-label="إغلاق"
//               >
//                 <X className="w-5 h-5" />
//               </button>
//             </div>

//             {formError && (
//               <div className="mb-3.5 p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg flex items-center gap-2">
//                 <span>{formError}</span>
//               </div>
//             )}

//             <form onSubmit={handleSave} className="space-y-3.5">
//               {/* Type Switcher when editing */}
//               {editingTx && (
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700 mb-1">نوع العملية</label>
//                   <div className="grid grid-cols-2 gap-2">
//                     <button
//                       type="button"
//                       onClick={() => setType('in')}
//                       className={`py-1.5 text-xs font-bold rounded-md border transition cursor-pointer ${
//                         type === 'in'
//                           ? 'bg-emerald-50 text-emerald-800 border-emerald-400'
//                           : 'bg-slate-50 text-slate-600 border-slate-200'
//                       }`}
//                     >
//                       استلام (+)
//                     </button>
//                     <button
//                       type="button"
//                       onClick={() => setType('out')}
//                       className={`py-1.5 text-xs font-bold rounded-md border transition cursor-pointer ${
//                         type === 'out'
//                           ? 'bg-rose-50 text-rose-800 border-rose-400'
//                           : 'bg-slate-50 text-slate-600 border-slate-200'
//                       }`}
//                     >
//                       تحويل (-)
//                     </button>
//                   </div>
//                 </div>
//               )}

//               {/* Amount */}
//               <div>
//                 <label className="block text-xs font-semibold text-slate-700 mb-1">
//                   {type === 'in' ? 'المبلغ المستلم (ج.م)' : 'مبلغ التحويل (ج.م)'}
//                 </label>
//                 <input
//                   type="number"
//                   required
//                   min="0.01"
//                   step="any"
//                   value={amount}
//                   onChange={(e) => setAmount(e.target.value === '' ? '' : Number(e.target.value))}
//                   className="w-full px-3 py-1.5 border border-slate-200 rounded-md text-sm font-mono font-bold bg-slate-50 focus:bg-white focus:border-orange-500 outline-none"
//                   autoFocus
//                 />
//               </div>

//               {/* Service Fee (مصاريف الخدمة) */}
//               <div>
//                 <div className="flex items-center justify-between mb-1">
//                   <label className="block text-xs font-semibold text-slate-700">
//                     مصاريف الخدمة (ج.م)
//                   </label>
//                   <span className="text-[11px] text-slate-400 font-normal">اختياري</span>
//                 </div>
//                 <input
//                   type="number"
//                   min="0"
//                   step="any"
//                   placeholder="0"
//                   value={serviceFee}
//                   onChange={(e) => setServiceFee(e.target.value === '' ? '' : Number(e.target.value))}
//                   className="w-full px-3 py-1.5 border border-slate-200 rounded-md text-sm font-mono bg-slate-50 focus:bg-white focus:border-orange-500 outline-none"
//                 />
//                 {Number(serviceFee) > 0 && (
//                   <div className="mt-1.5 p-2 bg-rose-50/70 border border-rose-100 rounded-md text-[11px] text-rose-800 flex items-center justify-between font-medium">
//                     <span>{type === 'out' ? 'إجمالي المخصوم من المحفظة:' : 'صافي المضاف للمحفظة:'}</span>
//                     <span className="font-mono font-bold text-xs text-rose-900">
//                       {formatCurrency(
//                         type === 'out'
//                           ? (Number(amount) || 0) + Number(serviceFee)
//                           : Math.max(0, (Number(amount) || 0) - Number(serviceFee))
//                       )}
//                     </span>
//                   </div>
//                 )}
//               </div>

//               {/* Reason (السبب) - Optional for both In and Out */}
//               <div>
//                 <div className="flex items-center justify-between mb-1">
//                   <label className="block text-xs font-semibold text-slate-700">
//                     السبب
//                   </label>
                 
//                 </div>
//                 <input
//                   type="text"
                  
//                   value={description}
//                   onChange={(e) => setDescription(e.target.value)}
//                   className="w-full px-3 py-1.5 border border-slate-200 rounded-md text-xs bg-slate-50 focus:bg-white focus:border-orange-500 outline-none font-medium"
//                 />
//               </div>

//               {/* Date */}
//               <div>
//                 <label className="block text-xs font-semibold text-slate-700 mb-1">التاريخ</label>
//                 <input
//                   type="date"
//                   required
//                   value={date}
//                   onChange={(e) => setDate(e.target.value)}
//                   className="w-full px-3 py-1.5 border border-slate-200 rounded-md text-xs bg-slate-50 focus:bg-white focus:border-orange-500 outline-none font-mono"
//                 />
//               </div>

//               <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 text-xs">
//                 <button
//                   type="button"
//                   onClick={() => setIsModalOpen(false)}
//                   className="px-3 py-1.5 border border-slate-200 text-slate-600 rounded-md font-medium hover:bg-slate-50 cursor-pointer"
//                 >
//                   إلغاء
//                 </button>
//                 <button
//                   type="submit"
//                   disabled={isSaving}
//                   className={`px-4 py-1.5 text-white rounded-md font-semibold cursor-pointer transition shadow-2xs ${
//                     type === 'in'
//                       ? 'bg-emerald-700 hover:bg-emerald-800'
//                       : 'bg-slate-900 hover:bg-slate-800'
//                   }`}
//                 >
//                   {isSaving ? 'جاري الحفظ...' : editingTx ? 'حفظ التعديلات' : 'حفظ العملية'}
//                 </button>
//               </div>
//             </form>
//           </div>
//         </div>
//       )}

//       {/* Confirm Delete Modal */}
//       <ConfirmModal
//         isOpen={Boolean(txToDelete)}
//         title="حذف عملية محفظة"
//         message={`هل أنت متأكد من حذف ${txToDelete?.desc || 'هذه العملية'}؟.`}
//         isDeleting={isDeleting}
//         onConfirm={handleConfirmDelete}
//         onCancel={() => setTxToDelete(null)}
//       />
//     </div>
//   );
// }
