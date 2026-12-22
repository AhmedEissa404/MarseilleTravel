import React, { useEffect, useRef, useState } from 'react';
import { WifiOff, AlertTriangle, X, CloudUpload, RefreshCw } from 'lucide-react';
import {
  flushWriteQueue,
  getQueuedWriteCount,
  getWriteQueueEventName,
  getWriteQueueSnapshot,
  retryFailedWrites,
  type WriteQueueSnapshot,
} from '../services/supabase';
import { QUEUED_SAVE_NOTICE } from '../services/database';
import { useAccess } from '../context/AccessContext';
import { arabicUserError } from '../services/notify';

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
  const access = useAccess();
  const isOnline = useOnlineStatus();
  const [syncErrors, setSyncErrors] = useState<SyncErrorMessage[]>([]);
  const [queue, setQueue] = useState<WriteQueueSnapshot>(() => getWriteQueueSnapshot());
  const [isRetrying, setIsRetrying] = useState(false);
  // A save that only reached the device flashes here at the moment it happens,
  // whatever screen the user is on, in the same words the screens use.
  const [justQueued, setJustQueued] = useState(false);
  const parkedCount = useRef(getQueuedWriteCount());
  const flashTimer = useRef<number | null>(null);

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
      // One warning per identical failure: a bulk sync rejecting many rows
      // for the same reason must not stack the same card three times.
      setSyncErrors((prev) => (prev.some((err) => err.message === newErr.message && err.table === newErr.table)
        ? prev
        : [newErr, ...prev.slice(0, 2)]));
    };

    // Any queued write that lands (or fails) updates the panel immediately.
    const refreshQueue = () => {
      setQueue(getWriteQueueSnapshot());
      const count = getQueuedWriteCount();
      if (count > parkedCount.current) {
        parkedCount.current = count;
        setJustQueued(true);
        if (flashTimer.current) window.clearTimeout(flashTimer.current);
        flashTimer.current = window.setTimeout(() => setJustQueued(false), 6000);
      }
    };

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
      if (flashTimer.current) window.clearTimeout(flashTimer.current);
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
    <aside aria-label="حالة الاتصال والمزامنة" className="fixed bottom-4 left-4 z-50 flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm" dir="rtl">
      {/* 0. The save that just happened only reached this device */}
      {justQueued && (
        <div className="flex items-start gap-2 rounded-xl bg-surface text-ink p-3.5 text-[13px] shadow-pop border border-line border-r-4 border-r-warning-700">
          <CloudUpload className="w-4 h-4 text-muted shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <div className="font-bold text-xs">لسه ما وصلش للسحابة</div>
            <div className="text-xs text-muted leading-relaxed">{QUEUED_SAVE_NOTICE}</div>
          </div>
          <button
            onClick={() => setJustQueued(false)}
            className="text-muted hover:text-ink p-1 rounded-md transition cursor-pointer shrink-0"
            aria-label="إغلاق التنبيه"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {/* 1. Network offline indicator */}
      {!isOnline && (
        <div className="flex items-center gap-2 rounded-xl bg-brand-900 px-3.5 py-2.5 text-[13px] font-semibold text-white shadow-pop">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>وضع عدم الاتصال —   العمل الان علي البيانات المخزنة علي الجهاز</span>
        </div>
      )}

      {/* 2. Writes that have not reached the cloud yet */}
      {queue.pending > 0 && (
        <div className="flex items-start justify-between gap-2 rounded-xl bg-surface text-ink p-3.5 text-[13px] shadow-pop border border-line border-r-4 border-r-warning-700">
          <div className="flex items-start gap-2 min-w-0">
            <CloudUpload className="w-4 h-4 text-muted shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-xs text-ink">
                {queue.pending} تغيير لم يصل للسحابة بعد
              </div>
              <div className="text-xs text-muted leading-relaxed">
                محفوظة على الجهاز وهتُرسل لوحدها أول ما النت يرجع. متقفلش الصفحة قبل ما العدد يبقى صفر لو تقدر.
              </div>
              <button
                onClick={handleRetryQueue}
                disabled={isRetrying}
                className="mt-1 inline-flex items-center gap-1 text-xs underline font-bold text-muted hover:text-ink cursor-pointer disabled:opacity-60"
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
        <div className="flex items-start justify-between gap-2 rounded-xl bg-surface text-ink p-3.5 text-[13px] shadow-pop border border-line border-r-4 border-r-danger-700">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-faint shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-xs text-ink">
                {queue.failed} تغيير فشل حفظه في السحابة
              </div>
              <div className="text-xs text-danger-700 leading-relaxed">
                {arabicUserError(queue.lastError, 'تعذر الوصول لقاعدة البيانات. هيتعاد المحاولة لوحدها.')}
              </div>
              <div className="flex items-center gap-3 pt-1">
                <button
                  onClick={handleRetryQueue}
                  disabled={isRetrying}
                  className="text-xs underline font-bold text-danger-700 hover:text-ink cursor-pointer disabled:opacity-60"
                >
                  إعادة المحاولة
                </button>
                {access.isAdmin && (
                  <button
                    onClick={openSupabaseModal}
                    className="text-xs underline font-bold text-danger-700 hover:text-ink cursor-pointer"
                  >
                    فتح إعدادات Supabase
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Sync error toasts */}
      {syncErrors.map((err) => (
        <div
          key={err.id}
          className="flex items-start justify-between gap-2 rounded-xl bg-surface text-ink p-3.5 text-[13px] shadow-pop border border-line border-r-4 border-r-danger-700 "
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-faint shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-xs text-ink">
                تنبيه: تم الحفظ محلياً فقط!
              </div>
              <div className="text-xs text-danger-700 leading-relaxed">
                {arabicUserError(err.message, 'الحفظ وصل للجهاز بس. هيتعاد لما السحابة ترجع.')}
              </div>
              <div className="flex items-center gap-3 pt-1">
                <button
                  onClick={openSupabaseModal}
                  className="text-xs underline font-bold text-danger-700 hover:text-ink cursor-pointer"
                >
                  فتح إعدادات Supabase وحل المشكلة
                </button>
                <button
                  onClick={() => setSyncErrors([])}
                  className="text-xs text-faint hover:text-ink cursor-pointer"
                >
                  إخفاء الكل
                </button>
              </div>
            </div>
          </div>
          <button
            onClick={() => removeError(err.id)}
            className="text-faint hover:text-ink p-1 rounded-md transition cursor-pointer shrink-0"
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
