import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { getDrivers, getDriverExpenses } from '../services/database';
import { toLocalDateString } from '../utils/dates';
import {
  AppExpenseRow,
  STATUS_LABELS,
  SheetWeek,
  compareWeekToApp,
  exportComparisonToExcel,
  parseHishamWorkbook,
} from '../services/sheetReconciliation';
import { readDraft, saveDraft } from '../services/draft';
import { toArabicDigits } from '../utils/arabic';
import { arabicUserError } from '../services/notify';

function formatDay(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso || '—';
}

function money(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/**
 * A number inside Arabic text. Without the isolation a minus sign jumps to the
 * wrong side of the digits and "-600" reads as "600-".
 */
function Money({ value, className = '' }: { value: number; className?: string }) {
  return (
    <span dir="ltr" className={`inline-block ${className}`}>
      {money(value)}
    </span>
  );
}

const STATUS_STYLES: Record<string, string> = {
  match: 'bg-slate-100 text-slate-700 border-slate-200',
  differs: 'bg-amber-50 text-amber-900 border-amber-100',
  'sheet-only': 'bg-slate-50/70 text-rose-900 border-slate-100',
  'app-only': 'bg-slate-50 text-slate-900 border-slate-200',
};

export default function SheetReconciliationView() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [weeks, setWeeks] = useState<SheetWeek[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [selected, setSelected] = useState(0);
  const [appRows, setAppRows] = useState<AppExpenseRow[]>([]);
  const [isReading, setIsReading] = useState(false);
  const [error, setError] = useState('');

  // Days he has looked at and confirmed. Kept on the device per week, so the
  // ones that need his eye stay flagged until he says so, and no further.
  const [confirmed, setConfirmed] = useState<string[]>([]);

  const loadAppRows = useCallback(async (week: SheetWeek) => {
    const [expenses, driverList] = await Promise.all([
      getDriverExpenses({ startDate: week.startDate, endDate: week.endDate }),
      getDrivers(),
    ]);
    const names = new Map(driverList.map((driver) => [driver.id, driver.name]));
    setAppRows(
      expenses.map((expense) => ({
        id: expense.id,
        date: (expense.date || '').slice(0, 10),
        driverName: names.get(expense.driver_id) || 'سائق مش معروف',
        description: expense.description || expense.category || '',
        amount: Number(expense.amount) || 0,
      }))
    );
  }, []);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setIsReading(true);
    setError('');
    setWeeks([]);
    setAppRows([]);
    setFileName(file.name);
    try {
      const parsed = await parseHishamWorkbook(file);
      const ordered = parsed.weeks
        .slice()
        .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
      // Opens on the week that holds today, so the file he just downloaded lands
      // on the week he is closing. Falls back to the newest week in the file.
      const today = toLocalDateString(new Date());
      const holdingToday = ordered.findIndex(
        (week) => week.startDate && week.endDate && today >= week.startDate && today <= week.endDate
      );
      const startIndex = holdingToday >= 0 ? holdingToday : ordered.length - 1;
      setWeeks(ordered);
      setSkipped(parsed.skipped);
      setSelected(startIndex);
      await loadAppRows(ordered[startIndex]);
    } catch (err) {
      setError(arabicUserError(err, 'مش عارف أقرا الملف ده. اتأكد إنه شيت هشام وحاول تاني.'));
    } finally {
      setIsReading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const selectWeek = async (index: number) => {
    setSelected(index);
    const week = weeks[index];
    if (week) await loadAppRows(week);
  };

  const week = weeks[selected];
  const comparison = useMemo(() => (week ? compareWeekToApp(week, appRows) : null), [week, appRows]);

  const confirmKey = week ? `marsilia_sheet_confirm_${week.startDate}_${week.endDate}` : '';

  useEffect(() => {
    if (!confirmKey) {
      setConfirmed([]);
      return;
    }
    const stored = readDraft<string[]>(confirmKey);
    setConfirmed(Array.isArray(stored?.value) ? stored!.value : []);
  }, [confirmKey]);

  const toggleConfirmed = (date: string) => {
    if (!confirmKey) return;
    const next = confirmed.includes(date)
      ? confirmed.filter((d) => d !== date)
      : [...confirmed, date];
    setConfirmed(next);
    saveDraft<string[]>(confirmKey, next);
  };

  const pendingCount = comparison
    ? comparison.days.filter((day) => day.status !== 'match' && !confirmed.includes(day.date)).length
    : 0;

  const handleExport = () => {
    if (!week || !comparison) return;
    const base = `مطابقة-${week.startDate || 'شيت'}-${week.endDate || ''}`.replace(/\s+/g, '');
    exportComparisonToExcel(week, comparison, `${base}.xlsx`);
  };

  return (
    <div className="space-y-6 pb-12 select-none" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          مطابقة شيت هشام مع البرنامج
        </h1>
        <button
          type="button"
          onClick={handleExport}
          disabled={!week || !comparison}
          className="px-3.5 py-2 text-xs font-bold text-white bg-slate-800 rounded-xl hover:bg-slate-900 transition cursor-pointer disabled:opacity-40 flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          <span>تنزيل نتيجة المطابقة</span>
        </button>
      </div>

      {/* The one line he asked for, before anything else on the screen. */}
      <div className="rounded-xl border border-amber-100 bg-amber-50/60 px-4 py-3 text-xs font-semibold text-amber-900 leading-relaxed">
        الملف بيتقرأ هنا في المتصفح بس، مفيش رفع ومفيش كتابة في الشيت ولا في البرنامج، وأول ما تقفل الصفحة النتيجة بتختفي.
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              اختار ملف مصاريف الأسابيع
            </h2>
                      </div>
          <div className="shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(event) => void handleFile(event.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isReading}
              className="px-3.5 py-2 text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isReading ? 'بيقرا الملف…' : 'اختار الملف'}</span>
            </button>
          </div>
        </div>

        {fileName && (
          <p className="mt-3 text-xs font-bold text-slate-600 truncate">الملف: {fileName}</p>
        )}

        {error && (
          <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs font-semibold text-rose-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {weeks.length > 1 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {weeks.map((item, index) => (
              <button
                key={item.sheetName}
                type="button"
                onClick={() => void selectWeek(index)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                  index === selected
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {item.sheetName}
              </button>
            ))}
          </div>
        )}

        {skipped.length > 0 && (
          <p className="mt-3 text-[11px] text-slate-400 leading-relaxed">
            أوراق اتخطّت لأنها مش أسبوع: {skipped.join('، ')}
          </p>
        )}
      </div>

      {week && comparison && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/60">
              <span className="text-slate-400 block mb-0.5 text-[11px] font-medium">الفترة</span>
              <span className="text-xs font-black text-slate-800">
                {formatDay(week.startDate)} - {formatDay(week.endDate)}
              </span>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/60">
              <span className="text-slate-400 block mb-0.5 text-[11px] font-medium">مصاريف الشيت</span>
              <span className="text-sm font-black text-slate-800">
                <Money value={comparison.totalSheet} /> ج.م
              </span>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/60">
              <span className="text-slate-400 block mb-0.5 text-[11px] font-medium">مصاريف البرنامج</span>
              <span className="text-sm font-black text-slate-800">
                <Money value={comparison.totalApp} /> ج.م
              </span>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/60">
              <span className="text-slate-400 block mb-0.5 text-[11px] font-medium">الفرق</span>
              <span
                className={`text-sm font-black ${
                  Math.abs(comparison.totalDifference) < 0.5 ? 'text-slate-600' : 'text-amber-900'
                }`}
              >
                <Money value={comparison.totalDifference} /> ج.م
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900">يوم بيوم</h2>
                          </div>
            <div className="px-5 pb-3 -mt-1">
              <span className={`text-xs font-semibold ${pendingCount > 0 ? 'text-amber-900' : 'text-slate-500'}`}>
                {pendingCount > 0
                  ? `فاضل ${toArabicDigits(pendingCount)} يوم محتاج مراجعة`
                  : 'كل الأيام اللي فيها فرق اتأكدت'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/70">
                  <tr className="text-slate-500 font-bold text-[11px]">
                    <th className="text-right py-2 px-3">التاريخ</th>
                    <th className="text-right py-2 px-3">اليوم في الشيت</th>
                    <th className="text-right py-2 px-3">الشيت</th>
                    <th className="text-right py-2 px-3">البرنامج</th>
                    <th className="text-right py-2 px-3">الفرق</th>
                    <th className="text-right py-2 px-3">الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.days.map((day) => (
                    <tr key={day.date} className="border-t border-slate-100 align-top">
                      <td className="py-2 px-3 font-bold text-slate-800 whitespace-nowrap">{formatDay(day.date)}</td>
                      <td className="py-2 px-3 text-slate-500 whitespace-nowrap">{day.label || '—'}</td>
                      <td className="py-2 px-3 font-mono text-slate-800 whitespace-nowrap">
                        <Money value={day.sheetAmount} />
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-800 whitespace-nowrap">
                        <Money value={day.appAmount} />
                      </td>
                      <td
                        className={`py-2 px-3 font-mono whitespace-nowrap ${
                          Math.abs(day.difference) < 0.5 ? 'text-slate-400' : 'text-slate-700 font-bold'
                        }`}
                      >
                        <Money value={day.difference} />
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                            STATUS_STYLES[day.status]
                          }`}
                        >
                          {STATUS_LABELS[day.status]}
                        </span>
                        {day.status !== 'match' && (
                          <button
                            type="button"
                            onClick={() => toggleConfirmed(day.date)}
                            className={`mt-1 block text-[11px] font-semibold rounded-lg px-2 py-0.5 border transition cursor-pointer ${
                              confirmed.includes(day.date)
                                ? 'border-slate-200 text-slate-500 hover:bg-slate-50'
                                : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {confirmed.includes(day.date) ? 'اتأكدت ✓' : 'اتأكدت'}
                          </button>
                        )}
                        {day.status !== 'match' && day.appRows.length > 0 && (
                          <ul className="mt-1.5 space-y-0.5">
                            {day.appRows.map((row) => (
                              <li key={row.id} className="text-[11px] text-slate-500 leading-relaxed">
                                {row.driverName}: {row.description || 'بدون وصف'} (<Money value={row.amount} />)
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-slate-200 bg-slate-50/60 font-black text-slate-900">
                    <td className="py-2 px-3">الإجمالي</td>
                    <td className="py-2 px-3" />
                    <td className="py-2 px-3 font-mono">
                      <Money value={comparison.totalSheet} />
                    </td>
                    <td className="py-2 px-3 font-mono">
                      <Money value={comparison.totalApp} />
                    </td>
                    <td className="py-2 px-3 font-mono">
                      <Money value={comparison.totalDifference} />
                    </td>
                    <td className="py-2 px-3" />
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {week.subscriptionLines.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-xs font-bold text-slate-800">سطور الاشتراكات في الشيت</h3>
                            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                {week.subscriptionLines.map((line, index) => (
                  <li key={`${line.label}-${index}`}>
                    {line.label}: <Money value={line.amount} className="font-mono" />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {week.sideExpenseLines.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-xs font-bold text-slate-800">مصاريف جانبية في الشيت</h3>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                دي كمان مش داخلة المقارنة، لأنها متسجلة في الشيت لوحدها مش في مصاريف اليوم.
              </p>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                {week.sideExpenseLines.map((line, index) => (
                  <li key={`${line.label}-${index}`}>
                    {line.label}: <Money value={line.amount} className="font-mono" />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {comparison.days.every((day) => day.status === 'match') && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>كل أيام الأسبوع دي زي بعض، مفيش فرق بين الشيت والبرنامج.</span>
            </div>
          )}
        </>
      )}

      {!week && !error && (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center">
          <p className="text-xs text-slate-500 leading-relaxed">
            لسه مفيش ملف. اختار ملف مصاريف الأسابيع من فوق، والنتيجة هتظهر هنا يوم بيوم.
          </p>
        </div>
      )}
    </div>
  );
}
