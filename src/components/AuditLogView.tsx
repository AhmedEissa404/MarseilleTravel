import { useState, useEffect, useCallback, useMemo } from 'react';
import { History, ChevronDown, ChevronLeft, ShieldCheck } from 'lucide-react';
import { getAuditLog, getDrivers, getVehicles, AuditEntry } from '../services/database';
import { Driver, Vehicle } from '../types';
import { toArabicDigits } from '../utils/arabic';
import {
  buildDisplayEntries,
  columnLabel,
  tableLabel,
  formatAuditWhen,
  AuditContext,
} from '../utils/auditText';
import { useAccess } from '../context/AccessContext';
import { isOwnerEmail } from '../services/accessControl';

/* =========================================================================
   The change log, in the owner's words.

   The database records every change to a table that carries money. This screen
   turns those rows into sentences he can read: who, what it was, what it became,
   and when. An approval of a week arrives as one entry, not as the handful of
   row updates it really is. The wording itself lives in utils/auditText so it
   can be tested without a browser.
   ========================================================================= */

export default function AuditLogView() {
  const access = useAccess();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState('');
  const [showEverything, setShowEverything] = useState(false);
  const [limit, setLimit] = useState(50);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const [d, v] = await Promise.all([getDrivers(), getVehicles()]);
        setDrivers(d);
        setVehicles(v);
      } catch {
        // Names are a courtesy here; the log still reads without them.
      }
    })();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await getAuditLog({ limit, includeAdditions: showEverything });
    setEntries(result.entries);
    setHasMore(result.hasMore);
    setProblem(result.ok ? '' : result.message || '');
    setLoading(false);
  }, [limit, showEverything]);

  useEffect(() => {
    void load();
  }, [load]);

  const ctx = useMemo<AuditContext>(
    () => ({
      actorLabel: (email: string, action: string) => {
        if (!email) {
          if (action === 'delete') return 'حذف من غير مستخدم مسجّل';
          if (action === 'insert') return 'إضافة من غير مستخدم مسجّل';
          return 'تعديل من غير مستخدم مسجّل';
        }
        if (access.email && email.toLowerCase() === access.email.toLowerCase()) return 'انت';
        // Only the owner can read this log, so a row carrying his email is his.
        if (isOwnerEmail(email)) return 'انت';
        return `مستخدم (${email})`;
      },
      driverName: (id?: string | null) =>
        id ? drivers.find((d) => d.id === id)?.name || '' : '',
      vehicleName: (id?: string | null) =>
        id ? vehicles.find((v) => v.id === id)?.name || '' : '',
    }),
    [access.email, drivers, vehicles]
  );

  const displayed = useMemo(() => buildDisplayEntries(entries, ctx), [entries, ctx]);

  return (
    <div className="space-y-5 max-w-5xl mx-auto pb-10" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <History className="w-5 h-5 text-slate-700" />
            <span>سجل التعديلات</span>
          </h1>
          <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
            مين عدّل، وامتى، وكان كام قبله. السجل بيتكتب من قاعدة البيانات نفسها، ومحدش يقدر يعدّل فيه أو يمسح منه من البرنامج.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200 text-xs font-semibold shrink-0">
          <button
            onClick={() => {
              setLimit(50);
              setShowEverything(false);
            }}
            className={`px-3 py-1 rounded transition cursor-pointer ${
              !showEverything ? 'bg-slate-900 text-white font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            تعديلات وحذف
          </button>
          <button
            onClick={() => {
              setLimit(50);
              setShowEverything(true);
            }}
            className={`px-3 py-1 rounded transition cursor-pointer ${
              showEverything ? 'bg-slate-900 text-white font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            كل التغييرات
          </button>
        </div>
      </div>

      {problem && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-900 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
          <span className="leading-relaxed">{problem}</span>
        </div>
      )}

      {loading && entries.length === 0 ? (
        <div className="text-center text-slate-400 text-xs py-10">بيتحمّل…</div>
      ) : displayed.length === 0 && !problem ? (
        <div className="text-center text-slate-400 text-xs py-10">مفيش تغييرات مسجلة لحد دلوقتي.</div>
      ) : (
        <div className="space-y-1.5">
          {displayed.map((item) => {
            const { date, time } = formatAuditWhen(item.at);
            const isOpen = expanded === item.key;
            return (
              <div key={item.key} className="bg-white rounded-lg border border-slate-200 px-3 py-2.5 shadow-2xs">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-xs text-slate-800 leading-relaxed">{item.sentence}</p>
                  <div className="text-[10px] text-slate-400 font-mono shrink-0 text-left">
                    <div>{date}</div>
                    <div dir="ltr">{time}</div>
                  </div>
                </div>

                {item.rows.length > 1 && (
                  <button
                    onClick={() => setExpanded(isOpen ? null : item.key)}
                    className="mt-1.5 text-[10px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer flex items-center gap-1"
                  >
                    {isOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
                    {isOpen ? 'اخفاء التفاصيل' : `التفاصيل (${toArabicDigits(item.rows.length)})`}
                  </button>
                )}

                {isOpen && (
                  <div className="mt-2 pt-2 border-t border-slate-100 space-y-1">
                    {item.rows.map((row) => (
                      <div key={row.id} className="text-[10px] text-slate-600 font-mono leading-relaxed">
                        {tableLabel(row.table_name)} —{' '}
                        {row.action === 'update'
                          ? `تعديل: ${(row.changed_columns || []).map(columnLabel).join('، ')}`
                          : row.action === 'delete'
                            ? 'حذف'
                            : 'إضافة'}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {hasMore && (
            <button
              onClick={() => setLimit((n) => n + 50)}
              className="w-full py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition cursor-pointer"
            >
              عرض 50 كمان
            </button>
          )}
        </div>
      )}
    </div>
  );
}
