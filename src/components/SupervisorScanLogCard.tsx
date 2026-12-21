import { useCallback, useEffect, useState } from 'react';
import { LoadingState } from './ui/primitives';
import { clearSupervisorScanLog, getSupervisorScanLog, type SupervisorScanLogEntry } from '../services/studentCards';
import { Trash2 } from 'lucide-react';
import { confirmDialog } from '../services/dialog';

/** Owner/admin log of every supervisor's card scans, one Cairo day at a time. */

function todayCairo(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function resultLabel(result: string): string {
  if (result === 'valid') return 'ساري';
  if (result === 'revoked') return 'ملغي';
  if (result === 'inactive_term') return 'غير ساري للترم الحالي';
  return 'غير صالح';
}

export default function SupervisorScanLogCard() {
  const [date, setDate] = useState<string>(todayCairo);
  const [rows, setRows] = useState<SupervisorScanLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [clearing, setClearing] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async (day: string) => {
    setIsLoading(true);
    setError('');
    try {
      setRows(await getSupervisorScanLog(day));
    } catch (err: any) {
      setRows([]);
      setError(err?.message || 'تعذر تحميل سجل الاسكانات. حاول تاني.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleClearAll = async () => {
    const ok = await confirmDialog({
      title: 'حذف كل سجل اسكانات المشرفين',
      message: 'هيتحذف سجل الاسكانات كله بكل الأيام، ومش هينفع يرجع.',
      confirmText: 'حذف الكل',
      destructive: true,
    });
    if (!ok) return;
    setClearing(true);
    setNotice('');
    setError('');
    try {
      const deleted = await clearSupervisorScanLog();
      setNotice(`اتحذف سجل الاسكانات كله (${deleted} سطر).`);
      await load(date);
    } catch (err: any) {
      setError(err?.message || 'السجل ما اتحذفش. حاول تاني.');
    } finally {
      setClearing(false);
    }
  };

  useEffect(() => {
    void load(date);
  }, [date, load]);

  return (
    <div className="bg-white border border-line/90 rounded-xl p-4 sm:p-5 shadow-card space-y-4" dir="rtl">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <h2 className="text-sm sm:text-base font-bold text-ink">سجل اسكانات المشرفين</h2>
        <div className="flex items-center gap-2">
        <button
          onClick={() => void handleClearAll()}
          disabled={clearing}
          className="px-3 py-2 rounded-md border border-line bg-white text-xs font-bold text-danger-700 hover:bg-canvas transition cursor-pointer disabled:opacity-60 flex items-center gap-1 shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
          {clearing ? 'جاري الحذف...' : 'حذف كل السجل'}
        </button>
        <input
          type="date"
          value={date}
          max={todayCairo()}
          onChange={(e) => setDate(e.target.value || todayCairo())}
          aria-label="اليوم"
          className="w-full px-2.5 py-2 border border-line rounded-md bg-canvas outline-none focus:border-slate-300 focus:bg-white text-xs font-mono sm:w-auto"
        />
        </div>
      </div>

      {notice ? (
        <div className="px-3 py-2 rounded-xl border bg-canvas border-line text-slate-800 text-xs font-semibold">
          {notice}
        </div>
      ) : null}

      {error ? (
        <div className="px-3 py-2 rounded-xl border bg-canvas border-line text-slate-800 text-xs font-semibold">
          {error}
        </div>
      ) : isLoading ? (
        <LoadingState compact />
      ) : rows.length === 0 ? (
        <div className="py-4 text-center text-xs font-semibold text-slate-400">مفيش اسكانات في اليوم ده.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="border-b border-line text-slate-500">
                <th className="py-2 px-2 text-right font-bold">الوقت</th>
                <th className="py-2 px-2 text-right font-bold">المشرف</th>
                <th className="py-2 px-2 text-right font-bold">الطالب</th>
                <th className="py-2 px-2 text-right font-bold">النتيجة</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={`${row.scannedAt}-${index}`} className="border-b border-line/60">
                  <td className="py-2 px-2 whitespace-nowrap font-semibold" dir="ltr">
                    {row.scannedAt
                      ? new Date(row.scannedAt).toLocaleTimeString('ar-EG', {
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: 'Africa/Cairo',
                        })
                      : '—'}
                  </td>
                  <td className="py-2 px-2">
                    <span className="font-bold text-ink">{row.supervisorName || row.supervisorEmail}</span>
                    {row.supervisorName ? (
                      <span className="block break-all text-[11px] text-slate-500" dir="ltr">{row.supervisorEmail}</span>
                    ) : null}
                  </td>
                  <td className="py-2 px-2 font-semibold">{row.studentName || 'كارنيه غير معروف'}</td>
                  <td className={`py-2 px-2 font-bold whitespace-nowrap ${row.result === 'valid' ? 'text-emerald-700' : 'text-danger-700'}`}>
                    {resultLabel(row.result)}
                    {row.duplicateWarning ? ' · مكرر' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
