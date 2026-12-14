import React, { useState, useEffect } from 'react';
import {
  isSupabaseConfigured,
  getEffectiveSupabaseConfig,
  saveCustomSupabaseConfig,
  clearCustomSupabaseConfig,
  testSupabaseConnection,
  SUPABASE_SCHEMA_FILE,
  SupabaseTestResult,
} from '../services/supabase';
import { syncAllLocalDataToSupabase, getLocalDataCounts } from '../services/database';
import { useAccess } from '../context/AccessContext';
import {
  Database,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Copy,
  Check,
  X,
  ExternalLink,
  UploadCloud,
  FileCode2,
  Globe,
  Key,
} from 'lucide-react';

interface SupabaseConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function SupabaseConnectModal({ isOpen, onClose }: SupabaseConnectModalProps) {
  const access = useAccess();
  const [effectiveConfig, setEffectiveConfig] = useState(() => getEffectiveSupabaseConfig());
  const [urlInput, setUrlInput] = useState(() => effectiveConfig.url);
  const [keyInput, setKeyInput] = useState(() => effectiveConfig.anonKey);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<SupabaseTestResult | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ success: boolean; message: string; details?: string[] } | null>(null);
  const [showSqlDrawer, setShowSqlDrawer] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [dataCounts, setDataCounts] = useState(() => getLocalDataCounts());

  useEffect(() => {
    if (isOpen) {
      const cfg = getEffectiveSupabaseConfig();
      setEffectiveConfig(cfg);
      setUrlInput(cfg.url);
      setKeyInput(cfg.anonKey);
      setTestResult(null);
      setSyncFeedback(null);
      setDataCounts(getLocalDataCounts());
    }
  }, [isOpen]);

  // Connection changes, SQL and cloud sync are admin-only.
  if (!isOpen || !access.isAdmin) return null;

  const isConfigured = isSupabaseConfigured();

  const handleSaveAndTest = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsTesting(true);
    setTestResult(null);
    setSyncFeedback(null);

    try {
      const saveRes = saveCustomSupabaseConfig(urlInput, keyInput);
      if (!saveRes.success) {
        setTestResult({ success: false, message: saveRes.message });
        setIsTesting(false);
        return;
      }

      setEffectiveConfig(getEffectiveSupabaseConfig());
      const testRes = await testSupabaseConnection(urlInput, keyInput);
      setTestResult(testRes);
    } catch (err: any) {
      setTestResult({
        success: false,
        message: 'فشل فحص الاتصال: ' + (err?.message || err),
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleClear = () => {
    clearCustomSupabaseConfig();
    const cfg = getEffectiveSupabaseConfig();
    setEffectiveConfig(cfg);
    setUrlInput(cfg.url);
    setKeyInput(cfg.anonKey);
    setTestResult({
      success: true,
      message: 'تم قطع الاتصال والعودة لوضع التخزين المحلي.',
    });
    setSyncFeedback(null);
  };

  const handleSyncDataNow = async () => {
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      const res = await syncAllLocalDataToSupabase();
      if (res.success) {
        setSyncFeedback({
          success: true,
          message: `تم رفع ومزامنة ${res.totalSynced} سجلاً بنجاح إلى قاعدة بيانات Supabase! الآن بياناتك آمنة وسحابية.`,
        });
      } else {
        setSyncFeedback({
          success: false,
          message: `تم رفع جزء من البيانات ولكن حدثت بعض الأخطاء. تفاصيل:`,
          details: res.errors,
        });
      }
    } catch (err: any) {
      setSyncFeedback({
        success: false,
        message: 'فشلت المزامنة: ' + (err?.message || err),
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_FILE);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 3000);
    } catch (err) {
      console.warn('Copy failed:', err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-brand-800/60 backdrop-blur-xs animate-in fade-in" dir="rtl">
      <div className="bg-white w-full max-w-2xl rounded-xl shadow-sm border border-line overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-brand-800 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div>
              <h2 className="text-sm sm:text-base font-bold flex items-center gap-2">
                ربط وحفظ البيانات في Supabase السحابية
                <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                  isConfigured ? 'bg-canvas0/20 text-emerald-300 border border-line/30' : 'bg-brand-800/20 text-slate-700 border border-slate-300/30'
                }`}>
                  {isConfigured ? 'متصل سحابياً' : 'تخزين محلي فقط'}
                </span>
              </h2>
                          </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Current Status Banner */}
          <div className={`p-3.5 rounded-xl border text-xs flex items-start gap-3 ${
            isConfigured
              ? 'bg-canvas border-line text-emerald-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}>
            {isConfigured ? (
              <CheckCircle2 className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-bold">
                {isConfigured
                  ? 'تم تفعيل ربط Supabase — البيانات تُحفظ سحابياً في مشروعك.'
                  : 'تنبيه: قاعدة بيانات Supabase غير متصلة حالياً! البيانات تُحفظ مؤقتاً في متصفحك فقط.'}
              </div>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSaveAndTest} className="space-y-3.5 bg-canvas/80 p-4 rounded-xl border border-line">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-slate-500" />
                <span>رابط المشروع (Project URL)</span>
              </label>
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://your-project-id.supabase.co"
                dir="ltr"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-line outline-hidden transition"
                required
              />
                          </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-slate-500" />
                <span>مفتاح الوصول العام (Project Anon Key)</span>
              </label>
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                dir="ltr"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-line outline-hidden transition"
                required
              />
                          </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={isTesting}
                  className="px-4 py-2 bg-brand-700 hover:bg-brand-800 active:bg-slate-950 text-white rounded-xl text-xs font-bold transition shadow-card cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isTesting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>جارِ فحص الاتصال...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>حفظ واختبار الاتصال بالمشروع</span>
                    </>
                  )}
                </button>

                {isConfigured && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="px-3 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                  >
                    قطع الاتصال
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowSqlDrawer(!showSqlDrawer)}
                className="text-xs text-slate-700 hover:text-ink font-bold flex items-center gap-1 cursor-pointer py-1"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>{showSqlDrawer ? 'إخفاء تعليمات السكيما' : 'تعليمات تهيئة الجداول (ملف السكيما)'}</span>
              </button>
            </div>
          </form>

          {/* Test Feedback */}
          {testResult && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 animate-in fade-in ${
                testResult.success
                  ? 'bg-canvas border-line text-emerald-950'
                  : 'bg-canvas border-line text-rose-950'
              }`}
            >
              {testResult.success ? (
                <CheckCircle2 className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1.5 flex-1">
                <div className="font-bold">{testResult.message}</div>
                {testResult.tablesStatus && testResult.tablesStatus.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 pt-1 text-[11px]">
                    {testResult.tablesStatus.map((t) => (
                      <span
                        key={t.name}
                        className={`px-1.5 py-0.5 rounded font-mono flex items-center justify-between border ${
                          t.exists
                            ? 'bg-white border-line text-slate-800'
                            : 'bg-white border-line text-slate-800'
                        }`}
                      >
                        <span>{t.name}</span>
                        <span>{t.exists ? 'موجود' : 'غير موجود'}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Sync Local Data to Supabase Card */}
          {isConfigured && (
            <div className="p-4 rounded-xl bg-canvas border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold text-ink flex items-center gap-1.5">
                  <span>مزامنة ورفع البيانات الحالية إلى Supabase</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  لديك حالياً <strong className="font-mono text-ink">{dataCounts.total}</strong> سجل محلياً.
                </p>
              </div>

              <button
                type="button"
                onClick={handleSyncDataNow}
                disabled={isSyncing}
                className="px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition shadow-card cursor-pointer flex items-center gap-2 shrink-0 disabled:opacity-50"
              >
                {isSyncing ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>جارِ الرفع...</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>مزامنة البيانات الآن</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Sync Feedback */}
          {syncFeedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs space-y-1.5 animate-in fade-in ${
                syncFeedback.success
                  ? 'bg-canvas border-line text-emerald-950'
                  : 'bg-canvas border-line text-rose-950'
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                {syncFeedback.success ? (
                  <CheckCircle2 className="w-4 h-4 text-slate-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-slate-600 shrink-0" />
                )}
                <span>{syncFeedback.message}</span>
              </div>
              {syncFeedback.details && syncFeedback.details.length > 0 && (
                <div className="space-y-2 pt-1">
                  <ul className="text-[11px] list-disc list-inside space-y-0.5 text-slate-800 pr-2">
                    {syncFeedback.details.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                  {syncFeedback.details.some(
                    (d) => d.includes('relation') || d.includes('does not exist') || d.includes('غير موجود')
                  ) && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-950 text-2xs space-y-1.5 animate-in fade-in">
                      <div className="font-bold flex items-center gap-1 text-slate-700">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>سبب هذا الخطأ: جداول المشروع غير موجودة بعد في Supabase</span>
                      </div>
                      <p className="text-amber-900 leading-relaxed">
                        في جداول ناقصة في Supabase. لو المشروع جديد وفاضي تمامًا، افتح ملف <strong>supabase_schema.sql</strong> من مستودع المشروع وشغّله مرة واحدة في <strong>Supabase Dashboard &gt; SQL Editor</strong>. ⚠️ لو المشروع شغال وفيه بيانات، متشغّلش الملف الكامل — ده reset بيمسح البيانات، والحل ملف migration إضافي من صاحب المنظومة.
                      </p>
                      <button
                        type="button"
                        onClick={handleCopySql}
                        className="mt-1 px-3 py-1.5 bg-brand-800 hover:bg-brand-800 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer transition shadow-card"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{copiedSql ? 'تم نسخ اسم الملف!' : 'نسخ اسم ملف السكيما'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Collapsible SQL Script Drawer */}
          {showSqlDrawer && (
            <div className="p-4 rounded-xl bg-slate-950 text-slate-200 border border-slate-800 space-y-2 animate-in fade-in">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-xs">
                <span className="font-bold text-slate-300">
                  تهيئة الجداول وسياسات الأمان: ملف واحد في مستودع المشروع
                </span>
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="px-3 py-1 rounded bg-brand-700 hover:bg-brand-800 text-white text-[11px] font-bold cursor-pointer transition flex items-center gap-1.5"
                >
                  {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSql ? 'تم نسخ اسم الملف!' : 'نسخ اسم الملف'}</span>
                </button>
              </div>

              <div className="text-[11px] text-slate-400 space-y-1 bg-brand-800/80 p-2.5 rounded-xl border border-slate-800/80">
                <div><strong>طريقة التشغيل السريعة:</strong></div>
                <div>1. افتح لوحة تحكم مشروعك في Supabase (supabase.com) واضغط على <strong>SQL Editor</strong> من القائمة الجانبية.</div>
                <div>2. افتح ملف <strong>supabase_schema.sql</strong> من مستودع المشروع وانسخ محتواه كاملًا.</div>
                <div>3. الصقه في <strong>New Query</strong> واضغط <strong>Run</strong> مرة واحدة عند إعداد مشروع جديد وفاضي بس. ⚠️ الملف بيبدأ بـ reset كامل، وإعادة تشغيله على مشروع شغال بتمسح بياناته؛ أي تعديل بعد كده يكون بملف migration إضافي صغير. مفيش نسخة SQL جوه التطبيق نفسه عشان ما تتفتحش القاعدة بالغلط.</div>
              </div>

              <div className="p-3 text-[11px] leading-relaxed text-slate-300 bg-black/60 rounded-xl font-mono border border-slate-800" dir="ltr">
                {SUPABASE_SCHEMA_FILE}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-canvas border-t border-line flex items-center justify-between shrink-0">
          <a
            href="https://supabase.com/dashboard"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-slate-600 hover:text-slate-800 font-semibold flex items-center gap-1.5"
          >
            <span>فتح لوحة تحكم Supabase Dashboard</span>
            <ExternalLink className="w-3 h-3" />
          </a>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition cursor-pointer"
          >
            إغلاق النافذة
          </button>
        </div>
      </div>
    </div>
  );
}
