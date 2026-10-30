import React, { useEffect, useState } from 'react';
import { WifiOff, AlertTriangle, X } from 'lucide-react';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

interface SyncErrorMessage {
  id: string;
  table?: string;
  message: string;
  isTableMissing?: boolean;
}

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [syncErrors, setSyncErrors] = useState<SyncErrorMessage[]>([]);

  useEffect(() => {
    const handleSyncError = (e: any) => {
      const detail = e.detail;
      if (!detail) return;
      const newErr: SyncErrorMessage = {
        id: String(Date.now()),
        table: detail.table,
        message: detail.message || 'خطأ أثناء الحفظ في Supabase',
        isTableMissing: detail.isTableMissing,
      };
      setSyncErrors((prev) => [newErr, ...prev.slice(0, 2)]);
    };

    window.addEventListener('marsilia_sync_error', handleSyncError);

    return () => {
      window.removeEventListener('marsilia_sync_error', handleSyncError);
    };
  }, []);

  const openSupabaseModal = () => {
    window.dispatchEvent(new CustomEvent('marsilia-open-supabase-modal'));
  };

  const removeError = (id: string) => {
    setSyncErrors((prev) => prev.filter((err) => err.id !== id));
  };

  return (
    <aside aria-label="حالة الاتصال والمزامنة" className="fixed bottom-4 left-4 z-50 flex flex-col gap-2 max-w-sm" dir="rtl">
      {/* 1. Network offline indicator */}
      {!isOnline && (
        <div className="flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg border border-amber-400/40 animate-pulse">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>وضع عدم الاتصال —   العمل الان علي البيانات المخزنة علي الجهاز</span>
        </div>
      )}



      {/* 3. Sync error toasts */}
      {syncErrors.map((err) => (
        <div
          key={err.id}
          className="flex items-start justify-between gap-2 rounded-xl bg-rose-900/95 text-white p-3 text-xs shadow-xl border border-rose-500/40 backdrop-blur-xs animate-in fade-in slide-in-from-bottom-2"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-[11px] text-white">
                تنبيه: تم الحفظ محلياً فقط!
              </div>
              <div className="text-[10px] text-rose-200 leading-relaxed">
                {err.message}
              </div>
              <div className="flex items-center gap-3 pt-1">
                <button
                  onClick={openSupabaseModal}
                  className="text-[10px] underline font-bold text-rose-200 hover:text-white cursor-pointer"
                >
                  فتح إعدادات Supabase وحل المشكلة
                </button>
                <button
                  onClick={() => setSyncErrors([])}
                  className="text-[10px] text-rose-300 hover:text-white cursor-pointer"
                >
                  إخفاء الكل
                </button>
              </div>
            </div>
          </div>
          <button
            onClick={() => removeError(err.id)}
            className="text-rose-300 hover:text-white p-1 rounded-md transition cursor-pointer shrink-0"
            aria-label="إغلاق التنبيه"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </aside>
  );
};

export default OfflineIndicator;
