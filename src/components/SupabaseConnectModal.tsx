import React, { useState, useEffect } from 'react';
import {
  isSupabaseConfigured,
  getEffectiveSupabaseConfig,
  saveCustomSupabaseConfig,
  clearCustomSupabaseConfig,
  testSupabaseConnection,
  SUPABASE_SQL_SCHEMA,
  SupabaseTestResult,
} from '../services/supabase';
import { syncAllLocalDataToSupabase, getLocalDataCounts } from '../services/database';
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

  if (!isOpen) return null;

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
      await navigator.clipboard.writeText(SUPABASE_SQL_SCHEMA);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 3000);
    } catch (err) {
      console.warn('Copy failed:', err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in" dir="rtl">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold flex items-center gap-2">
                ربط وحفظ البيانات في Supabase السحابية
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                  isConfigured ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                }`}>
                  {isConfigured ? 'متصل سحابياً' : 'تخزين محلي فقط'}
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                تأكد من حفظ وتسميع كل مدخلات المنظومة (المشاوير، السائقين، السيارات، المحفظة) سحابياً
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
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
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}>
            {isConfigured ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-bold">
                {isConfigured
                  ? 'تم تفعيل ربط Supabase — البيانات تُحفظ سحابياً في مشروعك.'
                  : 'تنبيه: قاعدة بيانات Supabase غير متصلة حالياً! البيانات تُحفظ مؤقتاً في متصفحك فقط.'}
              </div>
              <div className="text-[11px] leading-relaxed opacity-90">
                {isConfigured
                  ? 'أي حركة أو مشوار أو سائق تدخله يتم إرساله إلى خوادم Supabase فوراً. يمكنك أيضاً الضغط على زر المزامنة لرفع أي بيانات محلية سابقة.'
                  : 'لحفظ بياناتك سحابياً ومنع ضياعها عند إعادة تحميل الصفحة أو تغيير الجهاز، أدخل رابط المشروع ومفتاح الوصول (Anon Key) بالأسفل واضغط حفظ.'}
              </div>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSaveAndTest} className="space-y-3.5 bg-slate-50/80 p-4 rounded-xl border border-slate-200">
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
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-hidden transition"
                required
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                تجد هذا الرابط في Supabase تحت: Project Settings &gt; API &gt; Project URL
              </span>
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
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-hidden transition"
                required
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                تجد هذا المفتاح تحت: Project Settings &gt; API &gt; Project API keys &gt; anon public
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={isTesting}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-lg text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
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
                    className="px-3 py-2 text-xs font-bold text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                  >
                    قطع الاتصال
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowSqlDrawer(!showSqlDrawer)}
                className="text-xs text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1 cursor-pointer py-1"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>{showSqlDrawer ? 'إخفاء كود الـ SQL' : 'عرض كود تهيئة الجداول (SQL Script)'}</span>
              </button>
            </div>
          </form>

          {/* Test Feedback */}
          {testResult && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 animate-in fade-in ${
                testResult.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-rose-50 border-rose-200 text-rose-950'
              }`}
            >
              {testResult.success ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1.5 flex-1">
                <div className="font-bold">{testResult.message}</div>
                {testResult.tablesStatus && testResult.tablesStatus.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 pt-1 text-[10px]">
                    {testResult.tablesStatus.map((t) => (
                      <span
                        key={t.name}
                        className={`px-1.5 py-0.5 rounded font-mono flex items-center justify-between border ${
                          t.exists
                            ? 'bg-white border-emerald-200 text-emerald-700'
                            : 'bg-white border-rose-200 text-rose-700'
                        }`}
                      >
                        <span>{t.name}</span>
                        <span>{t.exists ? '✓' : '✗'}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Sync Local Data to Supabase Card */}
          {isConfigured && (
            <div className="p-4 rounded-xl bg-gradient-to-l from-emerald-50 via-slate-50 to-blue-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <UploadCloud className="w-4 h-4 text-emerald-600" />
                  <span>مزامنة ورفع البيانات الحالية إلى Supabase</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  لديك حالياً <strong className="font-mono text-slate-900">{dataCounts.total}</strong> سجل محلياً. اضغط لرفع كل السجلات إلى Supabase بضغطة زر.
                </p>
              </div>

              <button
                type="button"
                onClick={handleSyncDataNow}
                disabled={isSyncing}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-2 shrink-0 disabled:opacity-50"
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
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-rose-50 border-rose-200 text-rose-950'
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                {syncFeedback.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{syncFeedback.message}</span>
              </div>
              {syncFeedback.details && syncFeedback.details.length > 0 && (
                <div className="space-y-2 pt-1">
                  <ul className="text-[11px] list-disc list-inside space-y-0.5 text-rose-800 pr-2">
                    {syncFeedback.details.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                  {syncFeedback.details.some(
                    (d) => d.includes('relation') || d.includes('does not exist') || d.includes('غير موجود')
                  ) && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-950 text-2xs space-y-1.5 animate-in fade-in">
                      <div className="font-bold flex items-center gap-1 text-amber-800">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>💡 سبب هذا الخطأ: جداول المشروع غير موجودة بعد في Supabase</span>
                      </div>
                      <p className="text-amber-900 leading-relaxed">
                        مشروع Supabase الخاص بك جديد والجداول لم يتم إنشاؤها بعد. لحل المشكلة فوراً: انسخ كود الـ SQL أدناه ثم توجه إلى <strong>Supabase Dashboard &gt; SQL Editor</strong> والصق الكود واضغط <strong>Run</strong>.
                      </p>
                      <button
                        type="button"
                        onClick={handleCopySql}
                        className="mt-1 px-3 py-1.5 bg-amber-800 hover:bg-amber-900 text-white font-bold rounded-lg flex items-center gap-1.5 cursor-pointer transition shadow-2xs"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{copiedSql ? 'تم نسخ كود SQL بنجاح!' : 'نسخ كود إنشاء الجداول (SQL)'}</span>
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
                  كود تهيئة الجداول وسياسات الأمان في Supabase (SQL Editor):
                </span>
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer transition flex items-center gap-1.5"
                >
                  {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSql ? 'تم نسخ كود الـ SQL!' : 'نسخ كود الـ SQL بالكامل'}</span>
                </button>
              </div>

              <div className="text-[11px] text-slate-400 space-y-1 bg-slate-900/80 p-2.5 rounded-lg border border-slate-800/80">
                <div><strong>طريقة التشغيل السريعة:</strong></div>
                <div>1. افتح لوحة تحكم مشروعك في Supabase (supabase.com) واضغط على <strong>SQL Editor</strong> من القائمة الجانبية.</div>
                <div>2. اضغط على <strong>+ New Query</strong> ثم الصق الكود واضغط <strong>Run</strong> (تشغيل).</div>
                <div>3. الكود يُنشئ كافة الجداول (المشاوير، السائقين، السيارات، المحفظة) ويضبط صلاحيات القراءة والكتابة (RLS) تلقائياً.</div>
              </div>

              <pre className="max-h-52 overflow-y-auto p-3 text-[10px] leading-relaxed text-emerald-400 bg-black/60 rounded-lg font-mono border border-slate-800">
                {SUPABASE_SQL_SCHEMA}
              </pre>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <a
            href="https://supabase.com/dashboard"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-slate-600 hover:text-emerald-700 font-semibold flex items-center gap-1.5"
          >
            <span>فتح لوحة تحكم Supabase Dashboard</span>
            <ExternalLink className="w-3 h-3" />
          </a>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition cursor-pointer"
          >
            إغلاق النافذة
          </button>
        </div>
      </div>
    </div>
  );
}













// import React, { useState, useEffect } from 'react';
// import {
//   isSupabaseConfigured,
//   getEffectiveSupabaseConfig,
//   saveCustomSupabaseConfig,
//   clearCustomSupabaseConfig,
//   testSupabaseConnection,
//   SUPABASE_SQL_SCHEMA,
//   SupabaseTestResult,
// } from '../services/supabase';
// import { syncAllLocalDataToSupabase, getLocalDataCounts } from '../services/database';
// import {
//   Database,
//   CheckCircle2,
//   AlertCircle,
//   RefreshCw,
//   Copy,
//   Check,
//   X,
//   ExternalLink,
//   UploadCloud,
//   FileCode2,
//   Globe,
//   Key,
// } from 'lucide-react';

// interface SupabaseConnectModalProps {
//   isOpen: boolean;
//   onClose: () => void;
// }

// export default function SupabaseConnectModal({ isOpen, onClose }: SupabaseConnectModalProps) {
//   const [effectiveConfig, setEffectiveConfig] = useState(() => getEffectiveSupabaseConfig());
//   const [urlInput, setUrlInput] = useState(() => effectiveConfig.url);
//   const [keyInput, setKeyInput] = useState(() => effectiveConfig.anonKey);
//   const [isTesting, setIsTesting] = useState(false);
//   const [testResult, setTestResult] = useState<SupabaseTestResult | null>(null);
//   const [isSyncing, setIsSyncing] = useState(false);
//   const [syncFeedback, setSyncFeedback] = useState<{ success: boolean; message: string; details?: string[] } | null>(null);
//   const [showSqlDrawer, setShowSqlDrawer] = useState(false);
//   const [copiedSql, setCopiedSql] = useState(false);
//   const [dataCounts, setDataCounts] = useState(() => getLocalDataCounts());

//   useEffect(() => {
//     if (isOpen) {
//       const cfg = getEffectiveSupabaseConfig();
//       setEffectiveConfig(cfg);
//       setUrlInput(cfg.url);
//       setKeyInput(cfg.anonKey);
//       setTestResult(null);
//       setSyncFeedback(null);
//       setDataCounts(getLocalDataCounts());
//     }
//   }, [isOpen]);

//   if (!isOpen) return null;

//   const isConfigured = isSupabaseConfigured();

//   const handleSaveAndTest = async (e?: React.FormEvent) => {
//     if (e) e.preventDefault();
//     setIsTesting(true);
//     setTestResult(null);
//     setSyncFeedback(null);

//     try {
//       const saveRes = saveCustomSupabaseConfig(urlInput, keyInput);
//       if (!saveRes.success) {
//         setTestResult({ success: false, message: saveRes.message });
//         setIsTesting(false);
//         return;
//       }

//       setEffectiveConfig(getEffectiveSupabaseConfig());
//       const testRes = await testSupabaseConnection(urlInput, keyInput);
//       setTestResult(testRes);
//     } catch (err: any) {
//       setTestResult({
//         success: false,
//         message: 'فشل فحص الاتصال: ' + (err?.message || err),
//       });
//     } finally {
//       setIsTesting(false);
//     }
//   };

//   const handleClear = () => {
//     clearCustomSupabaseConfig();
//     const cfg = getEffectiveSupabaseConfig();
//     setEffectiveConfig(cfg);
//     setUrlInput(cfg.url);
//     setKeyInput(cfg.anonKey);
//     setTestResult({
//       success: true,
//       message: 'تم قطع الاتصال والعودة لوضع التخزين المحلي.',
//     });
//     setSyncFeedback(null);
//   };

//   const handleSyncDataNow = async () => {
//     setIsSyncing(true);
//     setSyncFeedback(null);
//     try {
//       const res = await syncAllLocalDataToSupabase();
//       if (res.success) {
//         setSyncFeedback({
//           success: true,
//           message: `تم رفع ومزامنة ${res.totalSynced} سجلاً بنجاح إلى قاعدة بيانات Supabase! الآن بياناتك آمنة وسحابية.`,
//         });
//       } else {
//         setSyncFeedback({
//           success: false,
//           message: `تم رفع جزء من البيانات ولكن حدثت بعض الأخطاء. تفاصيل:`,
//           details: res.errors,
//         });
//       }
//     } catch (err: any) {
//       setSyncFeedback({
//         success: false,
//         message: 'فشلت المزامنة: ' + (err?.message || err),
//       });
//     } finally {
//       setIsSyncing(false);
//     }
//   };

//   const handleCopySql = async () => {
//     try {
//       await navigator.clipboard.writeText(SUPABASE_SQL_SCHEMA);
//       setCopiedSql(true);
//       setTimeout(() => setCopiedSql(false), 3000);
//     } catch (err) {
//       console.warn('Copy failed:', err);
//     }
//   };

//   return (
//     <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in" dir="rtl">
//       <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
//         {/* Header */}
//         <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
//           <div className="flex items-center gap-2.5">
//             <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30">
//               <Database className="w-4 h-4" />
//             </div>
//             <div>
//               <h2 className="text-sm sm:text-base font-bold flex items-center gap-2">
//                 ربط وحفظ البيانات في Supabase السحابية
//                 <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
//                   isConfigured ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
//                 }`}>
//                   {isConfigured ? 'متصل سحابياً' : 'تخزين محلي فقط'}
//                 </span>
//               </h2>
//               <p className="text-[11px] text-slate-400 mt-0.5">
//                 تأكد من حفظ وتسميع كل مدخلات المنظومة (المشاوير، السائقين، السيارات، المحفظة) سحابياً
//               </p>
//             </div>
//           </div>
//           <button
//             onClick={onClose}
//             className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
//             aria-label="إغلاق"
//           >
//             <X className="w-5 h-5" />
//           </button>
//         </div>

//         {/* Modal Body */}
//         <div className="p-5 overflow-y-auto space-y-4 flex-1">
//           {/* Current Status Banner */}
//           <div className={`p-3.5 rounded-xl border text-xs flex items-start gap-3 ${
//             isConfigured
//               ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
//               : 'bg-amber-50 border-amber-200 text-amber-950'
//           }`}>
//             {isConfigured ? (
//               <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
//             ) : (
//               <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
//             )}
//             <div className="space-y-1">
//               <div className="font-bold">
//                 {isConfigured
//                   ? 'تم تفعيل ربط Supabase — البيانات تُحفظ سحابياً في مشروعك.'
//                   : 'تنبيه: قاعدة بيانات Supabase غير متصلة حالياً! البيانات تُحفظ مؤقتاً في متصفحك فقط.'}
//               </div>
//               <div className="text-[11px] leading-relaxed opacity-90">
//                 {isConfigured
//                   ? 'أي حركة أو مشوار أو سائق تدخله يتم إرساله إلى خوادم Supabase فوراً. يمكنك أيضاً الضغط على زر المزامنة لرفع أي بيانات محلية سابقة.'
//                   : 'لحفظ بياناتك سحابياً ومنع ضياعها عند إعادة تحميل الصفحة أو تغيير الجهاز، أدخل رابط المشروع ومفتاح الوصول (Anon Key) بالأسفل واضغط حفظ.'}
//               </div>
//             </div>
//           </div>

//           {/* Form */}
//           <form onSubmit={handleSaveAndTest} className="space-y-3.5 bg-slate-50/80 p-4 rounded-xl border border-slate-200">
//             <div>
//               <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
//                 <Globe className="w-3.5 h-3.5 text-slate-500" />
//                 <span>رابط المشروع (Project URL)</span>
//               </label>
//               <input
//                 type="url"
//                 value={urlInput}
//                 onChange={(e) => setUrlInput(e.target.value)}
//                 placeholder="https://your-project-id.supabase.co"
//                 dir="ltr"
//                 className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-hidden transition"
//                 required
//               />
//               <span className="text-[10px] text-slate-400 mt-0.5 block">
//                 تجد هذا الرابط في Supabase تحت: Project Settings &gt; API &gt; Project URL
//               </span>
//             </div>

//             <div>
//               <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
//                 <Key className="w-3.5 h-3.5 text-slate-500" />
//                 <span>مفتاح الوصول العام (Project Anon Key)</span>
//               </label>
//               <input
//                 type="password"
//                 value={keyInput}
//                 onChange={(e) => setKeyInput(e.target.value)}
//                 placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
//                 dir="ltr"
//                 className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-hidden transition"
//                 required
//               />
//               <span className="text-[10px] text-slate-400 mt-0.5 block">
//                 تجد هذا المفتاح تحت: Project Settings &gt; API &gt; Project API keys &gt; anon public
//               </span>
//             </div>

//             <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
//               <div className="flex items-center gap-2">
//                 <button
//                   type="submit"
//                   disabled={isTesting}
//                   className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-lg text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
//                 >
//                   {isTesting ? (
//                     <>
//                       <RefreshCw className="w-3.5 h-3.5 animate-spin" />
//                       <span>جارِ فحص الاتصال...</span>
//                     </>
//                   ) : (
//                     <>
//                       <Check className="w-3.5 h-3.5" />
//                       <span>حفظ واختبار الاتصال بالمشروع</span>
//                     </>
//                   )}
//                 </button>

//                 {isConfigured && (
//                   <button
//                     type="button"
//                     onClick={handleClear}
//                     className="px-3 py-2 text-xs font-bold text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition cursor-pointer"
//                   >
//                     قطع الاتصال
//                   </button>
//                 )}
//               </div>

//               <button
//                 type="button"
//                 onClick={() => setShowSqlDrawer(!showSqlDrawer)}
//                 className="text-xs text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1 cursor-pointer py-1"
//               >
//                 <FileCode2 className="w-3.5 h-3.5" />
//                 <span>{showSqlDrawer ? 'إخفاء كود الـ SQL' : 'عرض كود تهيئة الجداول (SQL Script)'}</span>
//               </button>
//             </div>
//           </form>

//           {/* Test Feedback */}
//           {testResult && (
//             <div
//               className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 animate-in fade-in ${
//                 testResult.success
//                   ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
//                   : 'bg-rose-50 border-rose-200 text-rose-950'
//               }`}
//             >
//               {testResult.success ? (
//                 <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
//               ) : (
//                 <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
//               )}
//               <div className="space-y-1.5 flex-1">
//                 <div className="font-bold">{testResult.message}</div>
//                 {testResult.tablesStatus && testResult.tablesStatus.length > 0 && (
//                   <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 pt-1 text-[10px]">
//                     {testResult.tablesStatus.map((t) => (
//                       <span
//                         key={t.name}
//                         className={`px-1.5 py-0.5 rounded font-mono flex items-center justify-between border ${
//                           t.exists
//                             ? 'bg-white border-emerald-200 text-emerald-700'
//                             : 'bg-white border-rose-200 text-rose-700'
//                         }`}
//                       >
//                         <span>{t.name}</span>
//                         <span>{t.exists ? '✓' : '✗'}</span>
//                       </span>
//                     ))}
//                   </div>
//                 )}
//               </div>
//             </div>
//           )}

//           {/* Sync Local Data to Supabase Card */}
//           {isConfigured && (
//             <div className="p-4 rounded-xl bg-gradient-to-l from-emerald-50 via-slate-50 to-blue-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
//               <div>
//                 <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
//                   <UploadCloud className="w-4 h-4 text-emerald-600" />
//                   <span>مزامنة ورفع البيانات الحالية إلى Supabase</span>
//                 </h3>
//                 <p className="text-[11px] text-slate-500 mt-0.5">
//                   لديك حالياً <strong className="font-mono text-slate-900">{dataCounts.total}</strong> سجل محلياً. اضغط لرفع كل السجلات إلى Supabase بضغطة زر.
//                 </p>
//               </div>

//               <button
//                 type="button"
//                 onClick={handleSyncDataNow}
//                 disabled={isSyncing}
//                 className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-2 shrink-0 disabled:opacity-50"
//               >
//                 {isSyncing ? (
//                   <>
//                     <RefreshCw className="w-3.5 h-3.5 animate-spin" />
//                     <span>جارِ الرفع...</span>
//                   </>
//                 ) : (
//                   <>
//                     <UploadCloud className="w-3.5 h-3.5" />
//                     <span>مزامنة البيانات الآن</span>
//                   </>
//                 )}
//               </button>
//             </div>
//           )}

//           {/* Sync Feedback */}
//           {syncFeedback && (
//             <div
//               className={`p-3.5 rounded-xl border text-xs space-y-1.5 animate-in fade-in ${
//                 syncFeedback.success
//                   ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
//                   : 'bg-rose-50 border-rose-200 text-rose-950'
//               }`}
//             >
//               <div className="flex items-center gap-2 font-bold">
//                 {syncFeedback.success ? (
//                   <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
//                 ) : (
//                   <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
//                 )}
//                 <span>{syncFeedback.message}</span>
//               </div>
//               {syncFeedback.details && syncFeedback.details.length > 0 && (
//                 <ul className="text-[11px] list-disc list-inside space-y-0.5 text-rose-800 pr-2">
//                   {syncFeedback.details.map((d, i) => (
//                     <li key={i}>{d}</li>
//                   ))}
//                 </ul>
//               )}
//             </div>
//           )}

//           {/* Collapsible SQL Script Drawer */}
//           {showSqlDrawer && (
//             <div className="p-4 rounded-xl bg-slate-950 text-slate-200 border border-slate-800 space-y-2 animate-in fade-in">
//               <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-xs">
//                 <span className="font-bold text-slate-300">
//                   كود تهيئة الجداول وسياسات الأمان في Supabase (SQL Editor):
//                 </span>
//                 <button
//                   type="button"
//                   onClick={handleCopySql}
//                   className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer transition flex items-center gap-1.5"
//                 >
//                   {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
//                   <span>{copiedSql ? 'تم نسخ كود الـ SQL!' : 'نسخ كود الـ SQL بالكامل'}</span>
//                 </button>
//               </div>

//               <div className="text-[11px] text-slate-400 space-y-1 bg-slate-900/80 p-2.5 rounded-lg border border-slate-800/80">
//                 <div><strong>طريقة التشغيل السريعة:</strong></div>
//                 <div>1. افتح لوحة تحكم مشروعك في Supabase (supabase.com) واضغط على <strong>SQL Editor</strong> من القائمة الجانبية.</div>
//                 <div>2. اضغط على <strong>+ New Query</strong> ثم الصق الكود واضغط <strong>Run</strong> (تشغيل).</div>
//                 <div>3. الكود يُنشئ كافة الجداول (المشاوير، السائقين، السيارات، المحفظة) ويضبط صلاحيات القراءة والكتابة (RLS) تلقائياً.</div>
//               </div>

//               <pre className="max-h-52 overflow-y-auto p-3 text-[10px] leading-relaxed text-emerald-400 bg-black/60 rounded-lg font-mono border border-slate-800">
//                 {SUPABASE_SQL_SCHEMA}
//               </pre>
//             </div>
//           )}
//         </div>

//         {/* Footer */}
//         <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
//           <a
//             href="https://supabase.com/dashboard"
//             target="_blank"
//             rel="noopener noreferrer"
//             className="text-xs text-slate-600 hover:text-emerald-700 font-semibold flex items-center gap-1.5"
//           >
//             <span>فتح لوحة تحكم Supabase Dashboard</span>
//             <ExternalLink className="w-3 h-3" />
//           </a>

//           <button
//             type="button"
//             onClick={onClose}
//             className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition cursor-pointer"
//           >
//             إغلاق النافذة
//           </button>
//         </div>
//       </div>
//     </div>
//   );
// }
