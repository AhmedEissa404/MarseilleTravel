import { useState, useEffect, useCallback, useMemo } from 'react';
import { History, ChevronDown, ChevronLeft, ShieldCheck, Trash2, Undo2 } from 'lucide-react';
import {
  getAuditLog,
  getDrivers,
  getVehicles,
  restoreDeletedRow,
  RESTORABLE_TABLES,
  AuditEntry,
} from '../services/database';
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
   The change log, in the owner's words, and the trash that sits on top of it.

   The database records every change to a table that carries money. This screen
   turns those rows into sentences he can read: who, what it was, what it became,
   and when. An approval of a week arrives as one entry, not as the handful of
   row updates it really is.

   The trash is the same records, read the other way: everything deleted, with a
   button that puts it back exactly as it was. Nothing in the app hides rows, so
   a restore cannot make a deleted expense start counting again by itself.
   ========================================================================= */

type Tab = 'changes' | 'trash';

export default function AuditLogView() {
  const access = useAccess();
  const [tab, setTab] = useState<Tab>('changes');
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState('');
  const [showEverything, setShowEverything] = useState(false);
  const [limit, setLimit] = useState(50);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [restoringId, setRestoringId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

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
    const result =
      tab === 'trash'
        ? await getAuditLog({ limit, onlyDeletes: true, tables: RESTORABLE_TABLES })
        : await getAuditLog({ limit, includeAdditions: showEverything });
    setEntries(result.entries);
    setHasMore(result.hasMore);
    setProblem(result.ok ? '' : result.message || '');
    setLoading(false);
  }, [limit, showEverything, tab]);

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

  const handleRestore = async (entry: AuditEntry) => {
    setRestoringId(entry.id);
    setNotice(null);
    const result = await restoreDeletedRow(entry);
    setNotice({ kind: result.ok ? 'ok' : 'error', text: result.message });
    setRestoringId(null);
    if (result.ok) void load();
  };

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
              setTab('changes');
              setLimit(50);
              setNotice(null);
            }}
            className={`px-3 py-1 rounded transition cursor-pointer flex items-center gap-1 ${
              tab === 'changes' ? 'bg-slate-900 text-white font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            التغييرات
          </button>
          <button
            onClick={() => {
              setTab('trash');
              setLimit(50);
              setNotice(null);
            }}
            className={`px-3 py-1 rounded transition cursor-pointer flex items-center gap-1 ${
              tab === 'trash' ? 'bg-slate-900 text-white font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            اللي اتحذف
          </button>
        </div>
      </div>

      {tab === 'changes' && (
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200 text-[11px] font-semibold w-fit">
          <button
            onClick={() => {
              setLimit(50);
              setShowEverything(false);
            }}
            className={`px-2.5 py-0.5 rounded transition cursor-pointer ${
              !showEverything ? 'bg-white text-slate-900 font-bold shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            تعديلات وحذف
          </button>
          <button
            onClick={() => {
              setLimit(50);
              setShowEverything(true);
            }}
            className={`px-2.5 py-0.5 rounded transition cursor-pointer ${
              showEverything ? 'bg-white text-slate-900 font-bold shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            كل التغييرات
          </button>
        </div>
      )}

      {tab === 'trash' && (
        <p className="text-[11px] text-slate-500 leading-relaxed">
          كل اللي اتحذف من التشغيلات والمصاريف والدفعات والصيانة والمحفظة والفنادق والبنزينة، وزرّ الاسترجاع بيرجّعه زي ما كان بالظبط.
          السلة بترجع لحد ما السجل بيرجع: لو اتمسح السجل القديم، الحذف القديم مش هينفع يترجع.
        </p>
      )}

      {notice && (
        <div
          className={`rounded-lg border p-2.5 text-xs font-bold ${
            notice.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      {problem && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-900 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
          <span className="leading-relaxed">{problem}</span>
        </div>
      )}

      {loading && entries.length === 0 ? (
        <div className="text-center text-slate-400 text-xs py-10">بيتحمّل…</div>
      ) : displayed.length === 0 && !problem ? (
        <div className="text-center text-slate-400 text-xs py-10">
          {tab === 'trash' ? 'مفيش حاجة محذوفة.' : 'مفيش تغييرات مسجلة لحد دلوقتي.'}
        </div>
      ) : (
        <div className="space-y-1.5">
          {displayed.map((item) => {
            const { date, time } = formatAuditWhen(item.at);
            const isOpen = expanded === item.key;
            const single = item.rows[0];
            return (
              <div key={item.key} className="bg-white rounded-lg border border-slate-200 px-3 py-2.5 shadow-2xs">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-xs text-slate-800 leading-relaxed">{item.sentence}</p>
                  <div className="flex items-start gap-2 shrink-0">
                    <div className="text-[10px] text-slate-400 font-mono text-left">
                      <div>{date}</div>
                      <div dir="ltr">{time}</div>
                    </div>
                    {tab === 'trash' && single && (
                      <button
                        onClick={() => handleRestore(single)}
                        disabled={restoringId === single.id}
                        className={`px-2 py-1 rounded text-[10px] font-bold transition flex items-center gap-1 ${
                          restoringId === single.id
                            ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                            : 'bg-slate-900 hover:bg-slate-800 text-white cursor-pointer'
                        }`}
                      >
                        <Undo2 className="w-3 h-3" />
                        {restoringId === single.id ? 'بيرجّع…' : 'استرجاع'}
                      </button>
                    )}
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
