import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, HardDriveDownload, RotateCcw } from 'lucide-react';
import { restoreBackupFromJson } from '../services/database';
import {
  AUTO_BACKUP_KEEP,
  AutoBackupMeta,
  listAutoBackups,
  readAutoBackup,
} from '../services/autoBackup';

function formatDay(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export default function AutoBackupCard({ isAdmin = false }: { isAdmin?: boolean }) {
  const [items, setItems] = useState<AutoBackupMeta[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [busyDate, setBusyDate] = useState<string | null>(null);
  const [confirmDate, setConfirmDate] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const refresh = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    const list = await listAutoBackups();
    setItems(list);
    setIsLoading(false);
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    void refresh();
    // The daily copy is taken a few seconds after the app opens, so the card is
    // usually on screen before it exists: listen instead of asking again on a timer.
    const handleTaken = () => {
      void refresh();
    };
    window.addEventListener('marsilia_auto_backup_done', handleTaken);
    return () => window.removeEventListener('marsilia_auto_backup_done', handleTaken);
  }, [isAdmin, refresh]);

  const handleDownload = async (date: string) => {
    if (!isAdmin) return;
    setBusyDate(date);
    setMessage(null);
    const json = await readAutoBackup(date);
    setBusyDate(null);
    if (!json) {
      setMessage({ kind: 'err', text: 'مش لاقي النسخة دي على الجهاز. يمكن تكون اتمسحت.' });
      return;
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `نسخة-${date}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setMessage({ kind: 'ok', text: `نزّلت نسخة يوم ${formatDay(date)} كملف على جهازك.` });
  };

  const handleRestore = async (date: string) => {
    if (!isAdmin) return;
    setBusyDate(date);
    setMessage(null);
    const json = await readAutoBackup(date);
    if (!json) {
      setBusyDate(null);
      setConfirmDate(null);
      setMessage({ kind: 'err', text: 'مش لاقي النسخة دي على الجهاز. يمكن تكون اتمسحت.' });
      return;
    }
    const res = await restoreBackupFromJson(json, 'merge');
    setBusyDate(null);
    setConfirmDate(null);
    if (res.success) {
      setMessage({ kind: 'ok', text: `رجّعت نسخة يوم ${formatDay(date)}. السجلات اللي في النسخة دي رجعت مكانها.` });
      await refresh();
    } else {
      setMessage({ kind: 'err', text: res.message || 'الاسترجاع ما كملش.' });
    }
  };

  // Admin-only: a non-admin with the Settings section never sees or uses
  // backup download/restore (SettingsView also gates the render).
  if (!isAdmin) return null;

  return (
    <div className="bg-white rounded-xl border border-line/80 shadow-card p-5 sm:p-6">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-bold text-ink">النسخة اليومية التلقائية</h2>
          </div>
        </div>
        <div className="shrink-0 text-xs font-bold text-slate-500">
          {isLoading ? 'بنشوف النسخ…' : `${items.length} نسخة على الجهاز`}
        </div>
      </div>

      {message && (
        <div
          className={`mt-4 rounded-xl border p-3 text-xs font-semibold leading-relaxed flex items-start gap-2 ${
            message.kind === 'ok'
              ? 'border-line bg-canvas text-slate-800'
              : 'border-slate-100 bg-canvas/70 text-rose-900'
          }`}
        >
          {message.kind === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {!isLoading && items.length === 0 && (
        <p className="mt-4 text-xs text-slate-500 leading-relaxed">
          لسه مفيش نسخة تلقائية. أول نسخة بتتحفظ أول ما تفتح البرنامج، وبعدها كل يوم مرة واحدة.
        </p>
      )}

      {items.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[620px] text-xs">
            <thead>
              <tr className="text-slate-400 font-bold text-[11px]">
                <th className="text-right py-1.5 px-2">اليوم</th>
                <th className="text-right py-1.5 px-2">السجلات</th>
                <th className="text-right py-1.5 px-2">الحجم</th>
                <th className="text-right py-1.5 px-2">تحميل</th>
                <th className="text-right py-1.5 px-2">استرجاع</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.date} className="border-t border-slate-100">
                  <td className="py-2 px-2 font-bold text-slate-800 whitespace-nowrap">{formatDay(item.date)}</td>
                  <td className="py-2 px-2 text-slate-600 whitespace-nowrap">{item.totalRecords} سجل</td>
                  <td className="py-2 px-2 text-slate-600 whitespace-nowrap">{item.sizeKb} KB</td>
                  <td className="py-2 px-2">
                    <button
                      type="button"
                      onClick={() => void handleDownload(item.date)}
                      disabled={busyDate === item.date}
                      className="px-2.5 py-1.5 text-[11px] font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-canvas transition cursor-pointer disabled:opacity-60 flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>تنزيل</span>
                    </button>
                  </td>
                  <td className="py-2 px-2">
                    {confirmDate === item.date ? (
                      <div className="flex min-w-[220px] flex-col gap-1.5">
                        <span className="text-[11px] text-slate-600 leading-relaxed">
                          السجلات اللي في النسخة دي هترجع فوق اللي موجود. مش هيمسح حاجة اتسجلت بعدها.
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleRestore(item.date)}
                            disabled={busyDate === item.date}
                            className="px-2.5 py-1.5 text-[11px] font-bold text-white bg-slate-800 rounded-xl hover:bg-brand-800 transition cursor-pointer disabled:opacity-60"
                          >
                            {busyDate === item.date ? 'بيرجّع…' : 'أيوة رجّعها'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDate(null)}
                            className="px-2.5 py-1.5 text-[11px] font-bold text-slate-600 bg-white border border-slate-300 rounded-xl hover:bg-canvas transition cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDate(item.date);
                          setMessage(null);
                        }}
                        className="px-2.5 py-1.5 text-[11px] font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-canvas transition cursor-pointer flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>استرجاع</span>
                      </button>
                    )}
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
