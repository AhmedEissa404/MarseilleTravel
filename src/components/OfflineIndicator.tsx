import React, { useEffect, useState } from 'react';
import { WifiOff, AlertTriangle, X, CloudUpload, RefreshCw } from 'lucide-react';
import {
  flushWriteQueue,
  getWriteQueueEventName,
  getWriteQueueSnapshot,
  retryFailedWrites,
  type WriteQueueSnapshot,
} from '../services/supabase';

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
  const [queue, setQueue] = useState<WriteQueueSnapshot>(() => getWriteQueueSnapshot());
  const [isRetrying, setIsRetrying] = useState(false);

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

    // Any queued write that lands (or fails) updates the panel immediately.
    const refreshQueue = () => setQueue(getWriteQueueSnapshot());

    window.addEventListener('marsilia_sync_error', handleSyncError);
    window.addEventListener(getWriteQueueEventName(), refreshQueue as EventListener);
    window.addEventListener('marsilia_sync_success', refreshQueue);
    window.addEventListener('online', refreshQueue);
    refreshQueue();

    return () => {
      window.removeEventListener('marsilia_sync_error', handleSyncError);
      window.removeEventListener(getWriteQueueEventName(), refreshQueue as EventListener);
      window.removeEventListener('marsilia_sync_success', refreshQueue);
      window.removeEventListener('online', refreshQueue);
    };
  }, []);

  const openSupabaseModal = () => {
    window.dispatchEvent(new CustomEvent('marsilia-open-supabase-modal'));
  };

  const removeError = (id: string) => {
    setSyncErrors((prev) => prev.filter((err) => err.id !== id));
  };

  const handleRetryQueue = async () => {
    setIsRetrying(true);
    try {
      if (queue.failed > 0) {
        await retryFailedWrites();
      } else {
        await flushWriteQueue();
      }
    } finally {
      setQueue(getWriteQueueSnapshot());
      setIsRetrying(false);
    }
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

      {/* 2. Writes that have not reached the cloud yet */}
      {queue.pending > 0 && (
        <div className="flex items-start justify-between gap-2 rounded-xl bg-amber-900/95 text-white p-3 text-xs shadow-xl border border-amber-400/40 backdrop-blur-xs">
          <div className="flex items-start gap-2 min-w-0">
            <CloudUpload className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-[11px] text-white">
                {queue.pending} تغيير لم يصل للسحابة بعد
              </div>
              <div className="text-[10px] text-amber-200 leading-relaxed">
                محفوظة على الجهاز وهتُرسل لوحدها أول ما النت يرجع. متقفلش الصفحة قبل ما العدد يبقى صفر لو تقدر.
              </div>
              <button
                onClick={handleRetryQueue}
                disabled={isRetrying}
                className="mt-1 inline-flex items-center gap-1 text-[10px] underline font-bold text-amber-200 hover:text-white cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3 h-3 ${isRetrying ? 'animate-spin' : ''}`} />
                إعادة المحاولة الآن
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Writes that kept failing */}
      {queue.failed > 0 && (
        <div className="flex items-start justify-between gap-2 rounded-xl bg-rose-900/95 text-white p-3 text-xs shadow-xl border border-rose-500/40 backdrop-blur-xs">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-[11px] text-white">
                {queue.failed} تغيير فشل حفظه في السحابة
              </div>
              <div className="text-[10px] text-rose-200 leading-relaxed">
                {queue.lastError || 'تعذر الوصول لقاعدة البيانات'}
              </div>
              <div className="flex items-center gap-3 pt-1">
                <button
                  onClick={handleRetryQueue}
                  disabled={isRetrying}
                  className="text-[10px] underline font-bold text-rose-200 hover:text-white cursor-pointer disabled:opacity-60"
                >
                  إعادة المحاولة
                </button>
                <button
                  onClick={openSupabaseModal}
                  className="text-[10px] underline font-bold text-rose-200 hover:text-white cursor-pointer"
                >
                  فتح إعدادات Supabase
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Sync error toasts */}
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
