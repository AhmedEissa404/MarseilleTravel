import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  getLocalDataCounts,
  getFullLocalBackup,
  downloadLocalBackupJson,
  downloadSectionBackupJson,
  restoreBackupFromJson,
  clearAllLocalData,
  wipeAllSystemData,
  wipeSectionData,
  syncAllLocalDataToSupabase,
  cleanAndDeduplicateAll,
  STORAGE_KEYS,
  BackupDateFilter,
  SYSTEM_SECTIONS,
} from '../services/database';
import {
  isSupabaseConfigured,
  getWriteQueueSnapshot,
  getEffectiveSupabaseConfig,
  saveCustomSupabaseConfig,
  clearCustomSupabaseConfig,
  testSupabaseConnection,
  SUPABASE_SQL_SCHEMA,
  SUPABASE_PERFORMANCE_INDEXES_SQL,
} from '../services/supabase';
import {
  initAuth,
  googleSignIn,
  googleLogout,
  GoogleDriveUser,
} from '../services/googleDriveAuth';
import {
  archiveMonthToGoogleDrive,
  listGoogleDriveMonthlyFolders,
  syncCurrentMonthDailyToGoogleDrive,
  isDailySyncDue,
  getLastDailySyncInfo,
  DriveFolderItem,
  ArchiveResult,
} from '../services/googleDriveService';
import {
  buildLocalCacheReport,
  clearMirroredCache,
  LocalCacheReport,
  ClearCacheResult,
} from '../services/localCache';
import ConfirmModal from './ConfirmModal';
import {
  X,
  Calendar,
  Filter,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  LogOut,
  Check,
  Clock,
  Eye,
  EyeOff,
  Database,
  Trash2,
  Copy,
  FileCode2,
  ShieldAlert,
  Key,
  Globe,
  UploadCloud,
  Download,
} from 'lucide-react';

export default function SettingsView() {
  const SETTINGS_PASSWORD = 'ivx-9856';
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('marsilia_settings_auth_unlocked') === 'true';
    } catch {
      return false;
    }
  });
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleUnlockSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordInput.trim() === SETTINGS_PASSWORD) {
      setIsUnlocked(true);
      setPasswordError(false);
      try {
        sessionStorage.setItem('marsilia_settings_auth_unlocked', 'true');
      } catch {
        // ignore
      }
    } else {
      setPasswordError(true);
    }
  };

  const handleLockSettings = () => {
    setIsUnlocked(false);
    setPasswordInput('');
    setPasswordError(false);
    try {
      sessionStorage.removeItem('marsilia_settings_auth_unlocked');
    } catch {
      // ignore
    }
  };

  const [counts, setCounts] = useState(() => getLocalDataCounts());
  const [isExporting, setIsExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState<{ filename: string; totalRecords: number } | null>(null);
  const [copiedToast, setCopiedToast] = useState(false);
  const [showJsonPreview, setShowJsonPreview] = useState(false);
  const [jsonPreviewText, setJsonPreviewText] = useState('');

  // Backup period filtering: 'all' | 'current_month' | 'last_month' | 'month' | 'custom'
  const [exportFilterMode, setExportFilterMode] = useState<'all' | 'current_month' | 'last_month' | 'month' | 'custom'>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  
  // Import state
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<any | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ success: boolean; message: string } | null>(null);
  const [showConfirmRestoreModal, setShowConfirmRestoreModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Supabase connection state
  const effectiveSupabase = getEffectiveSupabaseConfig();
  const [supabaseUrlInput, setSupabaseUrlInput] = useState<string>(() => effectiveSupabase.url);
  const [supabaseAnonKeyInput, setSupabaseAnonKeyInput] = useState<string>(() => effectiveSupabase.anonKey);
  const [isTestingSupabase, setIsTestingSupabase] = useState<boolean>(false);
  const [supabaseFeedback, setSupabaseFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [isSyncingToSupabase, setIsSyncingToSupabase] = useState<boolean>(false);
  const [supabaseSyncMessage, setSupabaseSyncMessage] = useState<{ success: boolean; message: string } | null>(null);
  const [showSqlSchema, setShowSqlSchema] = useState<boolean>(false);
  const [sqlCopied, setSqlCopied] = useState<boolean>(false);
  const [showIndexesSql, setShowIndexesSql] = useState<boolean>(false);
  const [indexesCopied, setIndexesCopied] = useState<boolean>(false);
  const [isDeduplicating, setIsDeduplicating] = useState<boolean>(false);
  const [dedupFeedback, setDedupFeedback] = useState<{ success: boolean; message: string } | null>(null);

  // Section-specific backup and clear state
  const [selectedExportSection, setSelectedExportSection] = useState<string>('all');
  const [selectedWipeSection, setSelectedWipeSection] = useState<string>('operations');
  const [wipeIncludeRemote, setWipeIncludeRemote] = useState<boolean>(true);

  // Clear data state
  const [showClearModal, setShowClearModal] = useState(false);
  const [cacheReport, setCacheReport] = useState<LocalCacheReport | null>(null);
  const [isCacheLoading, setIsCacheLoading] = useState(false);
  const [showClearCacheModal, setShowClearCacheModal] = useState(false);
  const [isClearingCache, setIsClearingCache] = useState(false);
  const [cacheResult, setCacheResult] = useState<ClearCacheResult | null>(null);
  const [pendingWritesCount, setPendingWritesCount] = useState(0);
  const [wipeMode, setWipeMode] = useState<'all' | 'local' | 'section'>('section');
  const [isClearing, setIsClearing] = useState(false);
  const [clearFeedback, setClearFeedback] = useState<{ success: boolean; message: string } | null>(null);

  // General system settings
  const [fuelPrice, setFuelPrice] = useState<string>(() => {
    return localStorage.getItem('marsilia_fuel_price') || '15';
  });
  const [fuelSavedFeedback, setFuelSavedFeedback] = useState(false);

  const [lastBackupDate, setLastBackupDate] = useState<string | null>(() => {
    return localStorage.getItem('marsilia_last_backup_date');
  });

  // Google Drive state
  const [currentUser, setCurrentUser] = useState<GoogleDriveUser | null>(null);
  const [gDriveToken, setGDriveToken] = useState<string | null>(null);
  const [isLoggingInToGoogle, setIsLoggingInToGoogle] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isArchivingToDrive, setIsArchivingToDrive] = useState(false);
  const [driveArchiveResult, setDriveArchiveResult] = useState<ArchiveResult | null>(null);
  const [driveArchiveError, setDriveArchiveError] = useState<string | null>(null);
  const [driveArchivedFolders, setDriveArchivedFolders] = useState<DriveFolderItem[]>([]);
  const [isLoadingFolders, setIsLoadingFolders] = useState(false);
  const [autoDriveArchiveEnabled, setAutoDriveArchiveEnabled] = useState<boolean>(() => {
    return localStorage.getItem('marsilia_gdrive_auto_archive') === 'true';
  });
  const [driveSelectedMonth, setDriveSelectedMonth] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  // Daily 24-hour sync state
  const [isDailySyncing, setIsDailySyncing] = useState(false);
  const [dailySyncInfo, setDailySyncInfo] = useState(() => getLastDailySyncInfo());
  const [dailySyncFeedback, setDailySyncFeedback] = useState<string | null>(null);

  // Advanced Google Client ID state
  const [showAdvancedGoogleConfig, setShowAdvancedGoogleConfig] = useState(false);
  const [customClientId, setCustomClientId] = useState(() => {
    try {
      return localStorage.getItem('marsilia_google_client_id') || '';
    } catch {
      return '';
    }
  });
  const [clientIdSavedToast, setClientIdSavedToast] = useState(false);

  const handleSaveCustomClientId = () => {
    try {
      if (customClientId.trim()) {
        localStorage.setItem('marsilia_google_client_id', customClientId.trim());
      } else {
        localStorage.removeItem('marsilia_google_client_id');
      }
      setClientIdSavedToast(true);
      setTimeout(() => setClientIdSavedToast(false), 2500);
    } catch {}
  };

  const loadDriveFolders = async (token: string) => {
    setIsLoadingFolders(true);
    try {
      const folders = await listGoogleDriveMonthlyFolders(token);
      setDriveArchivedFolders(folders);
    } catch {
      // ignore
    } finally {
      setIsLoadingFolders(false);
    }
  };

  const checkAndRunAutoDailySync = async (token: string) => {
    if (isDailySyncDue()) {
      try {
        const res = await syncCurrentMonthDailyToGoogleDrive(token);
        if (res.success) {
          setDailySyncInfo(getLastDailySyncInfo());
          await loadDriveFolders(token);
        }
      } catch (err) {
        console.warn('Silent auto daily sync error:', err);
      }
    }
  };

  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setCurrentUser(user);
        setGDriveToken(token);
        loadDriveFolders(token);
        checkAndRunAutoDailySync(token);
      },
      () => {
        setCurrentUser(null);
        setGDriveToken(null);
      }
    );
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  const handleGoogleLogin = async () => {
    setIsLoggingInToGoogle(true);
    setLoginError(null);
    try {
      const res = await googleSignIn();
      if (res) {
        setCurrentUser(res.user);
        setGDriveToken(res.accessToken);
        await loadDriveFolders(res.accessToken);
        await checkAndRunAutoDailySync(res.accessToken);
      }
    } catch (err: any) {
      console.error('Google sign in error:', err);
      setLoginError(err.message || 'فشل تسجيل الدخول بحساب Google');
    } finally {
      setIsLoggingInToGoogle(false);
    }
  };

  const handleGoogleLogout = async () => {
    await googleLogout();
    setCurrentUser(null);
    setGDriveToken(null);
    setDriveArchivedFolders([]);
  };

  const handleToggleAutoArchive = (enabled: boolean) => {
    setAutoDriveArchiveEnabled(enabled);
    localStorage.setItem('marsilia_gdrive_auto_archive', enabled ? 'true' : 'false');
  };

  const handleManualDailySync = async () => {
    let token = gDriveToken;
    if (!token) {
      try {
        const loginRes = await googleSignIn();
        if (!loginRes) return;
        token = loginRes.accessToken;
        setCurrentUser(loginRes.user);
        setGDriveToken(token);
      } catch (err: any) {
        setDriveArchiveError(err.message || 'يرجى تسجيل الدخول بحساب Google أولاً');
        return;
      }
    }

    setIsDailySyncing(true);
    setDailySyncFeedback(null);
    setDriveArchiveError(null);

    try {
      const res = await syncCurrentMonthDailyToGoogleDrive(token);
      setDriveArchiveResult(res);
      setDailySyncInfo(getLastDailySyncInfo());
      setDailySyncFeedback(`تمت مزامنة بيانات اليوم بنجاح في مجلد (${res.folderName}) على Google Drive بدون أي تكرار!`);
      await loadDriveFolders(token);
    } catch (err: any) {
      console.error('Daily sync error:', err);
      if (err.message?.includes('401') || err.message?.includes('UNAUTHENTICATED')) {
        setGDriveToken(null);
        setDriveArchiveError('انتهت صلاحية الاتصال بـ Google، يرجى تسجيل الدخول مجدداً.');
      } else {
        setDriveArchiveError(err.message || 'حدث خطأ أثناء المزامنة اليومية');
      }
    } finally {
      setIsDailySyncing(false);
    }
  };

  const handleArchiveMonthToDrive = async (targetMonth: string) => {
    let token = gDriveToken;
    if (!token) {
      try {
        const loginRes = await googleSignIn();
        if (!loginRes) return;
        token = loginRes.accessToken;
        setCurrentUser(loginRes.user);
        setGDriveToken(token);
      } catch (err: any) {
        setDriveArchiveError(err.message || 'يرجى تسجيل الدخول بحساب Google أولاً');
        return;
      }
    }

    setIsArchivingToDrive(true);
    setDriveArchiveResult(null);
    setDriveArchiveError(null);

    try {
      const res = await archiveMonthToGoogleDrive(token, targetMonth);
      setDriveArchiveResult(res);
      await loadDriveFolders(token);
    } catch (err: any) {
      console.error('Archive error:', err);
      if (err.message?.includes('401') || err.message?.includes('UNAUTHENTICATED')) {
        setGDriveToken(null);
        setDriveArchiveError('انتهت صلاحية الاتصال بـ Google، يرجى تسجيل الدخول مجدداً.');
      } else {
        setDriveArchiveError(err.message || 'حدث خطأ أثناء الرفع إلى Google Drive');
      }
    } finally {
      setIsArchivingToDrive(false);
    }
  };

  const refreshCounts = () => {
    setCounts(getLocalDataCounts());
    try {
      setPendingWritesCount(getWriteQueueSnapshot().pending);
    } catch {
      setPendingWritesCount(0);
    }
  };

  // Review the device cache before touching anything: which keys are only a copy of
  // what Supabase already has, which live only on this device, and how many writes
  // are still waiting to be sent.
  const handleOpenClearCache = async () => {
    setIsCacheLoading(true);
    setCacheResult(null);
    try {
      const report = await buildLocalCacheReport();
      setCacheReport(report);
      setShowClearCacheModal(true);
    } catch (err: any) {
      setSupabaseFeedback({ success: false, message: 'مقدرناش نراجع الكاش: ' + (err?.message || err) });
    } finally {
      setIsCacheLoading(false);
    }
  };

  const handleConfirmClearCache = async () => {
    setIsClearingCache(true);
    try {
      const result = await clearMirroredCache();
      setCacheResult(result);
      setShowClearCacheModal(false);
      setCacheReport(await buildLocalCacheReport());
      refreshCounts();
    } catch (err: any) {
      setSupabaseFeedback({ success: false, message: 'مقدرناش نفرّغ الكاش: ' + (err?.message || err) });
      setShowClearCacheModal(false);
    } finally {
      setIsClearingCache(false);
    }
  };

  useEffect(() => {
    refreshCounts();
    const handleStorageUpdate = () => refreshCounts();
    window.addEventListener('marsilia_data_changed', handleStorageUpdate);
    window.addEventListener('storage', handleStorageUpdate);
    return () => {
      window.removeEventListener('marsilia_data_changed', handleStorageUpdate);
      window.removeEventListener('storage', handleStorageUpdate);
    };
  }, []);

  // Calculate local storage approximate footprint
  const storageMetrics = useMemo(() => {
    let totalBytes = 0;
    let keysCount = 0;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        keysCount = localStorage.length;
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key) {
            const val = localStorage.getItem(key) || '';
            totalBytes += key.length + val.length;
          }
        }
      }
    } catch {
      // ignore
    }
    const kb = (totalBytes / 1024).toFixed(1);
    return { totalKb: kb, keysCount };
  }, [counts, exportSuccess, importResult]);

  // Compute effective date filter for backup
  const currentBackupFilter: BackupDateFilter | undefined = useMemo(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');

    if (exportFilterMode === 'all') {
      return undefined;
    }

    if (exportFilterMode === 'current_month') {
      const year = now.getFullYear();
      const month = now.getMonth() + 1;
      const lastDay = new Date(year, month, 0).getDate();
      return {
        startDate: `${year}-${pad(month)}-01`,
        endDate: `${year}-${pad(month)}-${pad(lastDay)}`,
        periodLabel: `${year}-${pad(month)}`,
      };
    }

    if (exportFilterMode === 'last_month') {
      const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const year = prevDate.getFullYear();
      const month = prevDate.getMonth() + 1;
      const lastDay = new Date(year, month, 0).getDate();
      return {
        startDate: `${year}-${pad(month)}-01`,
        endDate: `${year}-${pad(month)}-${pad(lastDay)}`,
        periodLabel: `${year}-${pad(month)}`,
      };
    }

    if (exportFilterMode === 'month') {
      if (!selectedMonth) return undefined;
      const [yStr, mStr] = selectedMonth.split('-');
      const y = parseInt(yStr, 10);
      const m = parseInt(mStr, 10);
      const lastDay = new Date(y, m, 0).getDate();
      return {
        startDate: `${yStr}-${mStr}-01`,
        endDate: `${yStr}-${mStr}-${pad(lastDay)}`,
        periodLabel: `${yStr}-${mStr}`,
      };
    }

    if (exportFilterMode === 'custom') {
      return {
        startDate: customStartDate || undefined,
        endDate: customEndDate || undefined,
        periodLabel: 'فترة_مخصصة',
      };
    }

    return undefined;
  }, [exportFilterMode, selectedMonth, customStartDate, customEndDate]);

  // Dynamic filtered backup data and counts
  const activeBackupData = useMemo(() => {
    return getFullLocalBackup(currentBackupFilter);
  }, [currentBackupFilter, counts]);

  // Handle Export to JSON
  const handleExportJson = () => {
    try {
      setIsExporting(true);
      let res: { success: boolean; filename: string; totalRecords: number };
      if (selectedExportSection === 'all') {
        res = downloadLocalBackupJson(currentBackupFilter);
      } else {
        res = downloadSectionBackupJson(selectedExportSection, currentBackupFilter);
      }

      const nowStr = new Date().toLocaleString('ar-EG', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      localStorage.setItem('marsilia_last_backup_date', nowStr);
      setLastBackupDate(nowStr);

      setExportSuccess({
        filename: res.filename,
        totalRecords: res.totalRecords,
      });

      // If preview is open, update preview text
      if (showJsonPreview) {
        const currentBackup = getFullLocalBackup(currentBackupFilter);
        setJsonPreviewText(JSON.stringify(currentBackup, null, 2));
      }

      setTimeout(() => {
        setIsExporting(false);
      }, 500);
    } catch (err: any) {
      setIsExporting(false);
      console.error('Export error:', err);
    }
  };

  // Copy JSON to clipboard
  const handleCopyJson = async () => {
    try {
      const backup = getFullLocalBackup(currentBackupFilter);
      const json = JSON.stringify(backup, null, 2);
      await navigator.clipboard.writeText(json);
      setCopiedToast(true);
      setTimeout(() => setCopiedToast(false), 3000);
    } catch (err) {
      console.warn('Clipboard write error:', err);
    }
  };

  // Toggle JSON preview
  const handleTogglePreview = () => {
    if (!showJsonPreview) {
      const currentBackup = getFullLocalBackup(currentBackupFilter);
      setJsonPreviewText(JSON.stringify(currentBackup, null, 2));
      setShowJsonPreview(true);
    } else {
      setShowJsonPreview(false);
    }
  };

  // Handle file select for restore
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setImportError(null);
    setImportResult(null);
    if (!file) {
      setImportFile(null);
      setImportPreview(null);
      return;
    }

    if (!file.name.endsWith('.json')) {
      setImportError('يرجى اختيار ملف بصيغة JSON فقط.');
      return;
    }

    setImportFile(file);
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const parsed = JSON.parse(content);

        // Analyze file content
        const rawData = parsed.data || parsed;
        const total =
          (rawData.universities?.length || 0) +
          (rawData.drivers?.length || 0) +
          (rawData.vehicles?.length || 0) +
          (rawData.operations?.length || 0) +
          (rawData.driverExpenses?.length || 0) +
          (rawData.maintenance?.length || 0) +
          (rawData.invoices?.length || 0) +
          (rawData.walletTransactions?.length || 0) +
          (rawData.driverPayments?.length || 0) +
          (rawData.hotelWork?.length || 0) +
          (rawData.hotelFuel?.length || 0) +
          (rawData.fuelStationPayments?.length || 0) +
          (rawData.fuelStationOil?.length || 0);

        setImportPreview({
          rawContent: content,
          parsed,
          counts: {
            universities: rawData.universities?.length || 0,
            drivers: rawData.drivers?.length || 0,
            vehicles: rawData.vehicles?.length || 0,
            operations: rawData.operations?.length || 0,
            driverExpenses: rawData.driverExpenses?.length || 0,
            maintenance: rawData.maintenance?.length || 0,
            invoices: rawData.invoices?.length || 0,
            walletTransactions: rawData.walletTransactions?.length || 0,
            driverPayments: rawData.driverPayments?.length || 0,
            hotelWork: rawData.hotelWork?.length || 0,
            hotelFuel: rawData.hotelFuel?.length || 0,
            fuelStationPayments: rawData.fuelStationPayments?.length || 0,
            fuelStationOil: rawData.fuelStationOil?.length || 0,
            total,
          },
          date: parsed.exportDateFormatted || parsed.exportDate || 'غير محدد',
          appName: parsed.appName || 'نسخة Marsilia',
        });
      } catch (err: any) {
        setImportError('الملف المحدد غير صالح أو ليس بتنسيق JSON صحيح: ' + err.message);
        setImportPreview(null);
      }
    };
    reader.onerror = () => {
      setImportError('حدث خطأ أثناء قراءة الملف من جهازك.');
    };
    reader.readAsText(file);
  };

  const handleExecuteRestore = () => {
    if (!importPreview?.rawContent) return;
    setIsImporting(true);
    try {
      const res = restoreBackupFromJson(importPreview.rawContent, importMode);
      setImportResult(res);
      refreshCounts();
      setShowConfirmRestoreModal(false);
      setImportFile(null);
      setImportPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err: any) {
      setImportResult({
        success: false,
        message: 'فشلت عملية الاسترجاع: ' + (err.message || err),
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleSaveFuelPrice = (val: string) => {
    setFuelPrice(val);
    localStorage.setItem('marsilia_fuel_price', val);
    setFuelSavedFeedback(true);
    window.dispatchEvent(new Event('storage'));
    setTimeout(() => setFuelSavedFeedback(false), 2000);
  };

  const handleSaveAndTestSupabase = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsTestingSupabase(true);
    setSupabaseFeedback(null);
    try {
      const saveRes = saveCustomSupabaseConfig(supabaseUrlInput, supabaseAnonKeyInput);
      if (!saveRes.success) {
        setSupabaseFeedback({ success: false, message: saveRes.message });
        setIsTestingSupabase(false);
        return;
      }

      const testRes = await testSupabaseConnection(supabaseUrlInput, supabaseAnonKeyInput);
      setSupabaseFeedback(testRes);
      refreshCounts();
    } catch (err: any) {
      setSupabaseFeedback({
        success: false,
        message: 'فشل اختبار الاتصال: ' + (err?.message || err),
      });
    } finally {
      setIsTestingSupabase(false);
    }
  };

  const handleClearCustomSupabase = () => {
    clearCustomSupabaseConfig();
    const config = getEffectiveSupabaseConfig();
    setSupabaseUrlInput(config.url);
    setSupabaseAnonKeyInput(config.anonKey);
    setSupabaseFeedback({ success: true, message: 'تم مسح إعدادات الربط المخصصة بنجاح.' });
    setSupabaseSyncMessage(null);
    refreshCounts();
  };

  const handleSyncToSupabaseNow = async () => {
    setIsSyncingToSupabase(true);
    setSupabaseSyncMessage(null);
    try {
      const res = await syncAllLocalDataToSupabase();
      if (res.success) {
        setSupabaseSyncMessage({
          success: true,
          message: `تم رفع ومزامنة ${res.totalSynced} سجلاً بنجاح إلى قاعدة بيانات Supabase!`,
        });
      } else {
        setSupabaseSyncMessage({
          success: false,
          message: `تم رفع جزء من البيانات مع وجود ملاحظات: ${res.errors.join(' | ')}`,
        });
      }
      refreshCounts();
    } catch (err: any) {
      setSupabaseSyncMessage({
        success: false,
        message: 'فشلت المزامنة: ' + (err?.message || err),
      });
    } finally {
      setIsSyncingToSupabase(false);
    }
  };

  const handleRunDeduplication = async () => {
    setIsDeduplicating(true);
    setDedupFeedback(null);
    try {
      const res = await cleanAndDeduplicateAll();
      const total = res.driversRemoved + res.vehiclesRemoved + res.universitiesRemoved;
      if (total > 0) {
        setDedupFeedback({
          success: true,
          message: `تم تنظيف وحذف ${res.driversRemoved} سائق مكرر و ${res.vehiclesRemoved} سيارة مكررة بنجاح محلياً ومن Supabase!`,
        });
      } else {
        setDedupFeedback({
          success: true,
          message: 'قاعدة البيانات نظيفة ومثالية، لا توجد أي سيارات أو سائقين مكررين.',
        });
      }
      refreshCounts();
    } catch (err: any) {
      setDedupFeedback({
        success: false,
        message: 'حدث خطأ أثناء فحص التكرارات: ' + (err?.message || err),
      });
    } finally {
      setIsDeduplicating(false);
    }
  };

  const handleCopySqlSchema = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SQL_SCHEMA);
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 3000);
    } catch {
      // fallback
    }
  };

  const handleCopyIndexesSql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_PERFORMANCE_INDEXES_SQL);
      setIndexesCopied(true);
      setTimeout(() => setIndexesCopied(false), 3000);
    } catch {
      // fallback
    }
  };

  const handleExecuteWipe = async () => {
    setIsClearing(true);
    setClearFeedback(null);
    try {
      if (wipeMode === 'section') {
        const res = await wipeSectionData(selectedWipeSection, wipeIncludeRemote);
        refreshCounts();
        setShowClearModal(false);
        setClearFeedback({
          success: res.success,
          message: res.message,
        });
      } else {
        const includeRemote = wipeMode === 'all';
        const res = await wipeAllSystemData(includeRemote);
        refreshCounts();
        setShowClearModal(false);
        setClearFeedback({
          success: true,
          message: res.message,
        });
      }
    } catch (err: any) {
      setClearFeedback({
        success: false,
        message: 'حدث خطأ أثناء المسح: ' + (err?.message || err),
      });
      setShowClearModal(false);
    } finally {
      setIsClearing(false);
    }
  };

  const isSupabaseActive = isSupabaseConfigured();

  const entityBadges = [
    { label: 'الجامعة', count: counts.universities, color: 'text-orange-600 bg-orange-50 border-orange-200' },
    { label: 'السائقين', count: counts.drivers, color: 'text-blue-600 bg-blue-50 border-blue-200' },
    { label: 'السيارات', count: counts.vehicles, color: 'text-amber-600 bg-amber-50 border-amber-200' },
    { label: 'المشاوير والتشغيل', count: counts.operations, color: 'text-emerald-600 bg-emerald-50 border-emerald-200' },
    { label: 'شغل الفنادق', count: counts.hotelWork, color: 'text-violet-600 bg-violet-50 border-violet-200' },
    { label: 'تفويل الجاز', count: counts.hotelFuel, color: 'text-rose-600 bg-rose-50 border-rose-200' },
    { label: 'مصاريف السائقين', count: counts.driverExpenses, color: 'text-pink-600 bg-pink-50 border-pink-200' },
    { label: 'الصيانة', count: counts.maintenance, color: 'text-indigo-600 bg-indigo-50 border-indigo-200' },
    { label: 'المحفظة', count: counts.walletTransactions, color: 'text-teal-600 bg-teal-50 border-teal-200' },
  ];

  if (!isUnlocked) {
    return (
      <div className="min-h-[500px] flex items-center justify-center p-4 select-none" dir="rtl">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200/90 shadow-xs p-6 sm:p-8 space-y-6 text-center animate-in fade-in duration-200">
          <div className="flex flex-col items-center justify-center gap-2">
            <div className="w-16 h-16 rounded-full bg-[#ea8c16] shrink-0 shadow-xs flex items-center justify-center ring-2 ring-slate-200/90 overflow-hidden">
              <img
                src="/marsilia-logo.jpg"
                alt="Marseille Travel Logo"
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/icon.svg';
                }}
              />
            </div>
            <div className="flex flex-col items-center leading-none mt-0.5">
              <span className="text-sm font-black tracking-wider text-slate-900" style={{ fontFamily: 'system-ui, -apple-system, sans-serif' }}>
                MARSEILLA
              </span>
              <span className="text-[9px] font-extrabold tracking-[0.28em] text-[#ea8c16] uppercase mt-0.5">
                TRAVEL
              </span>
            </div>
          </div>

          <div className="space-y-1.5">

          </div>

          <form onSubmit={handleUnlockSettings} className="space-y-4 text-right">
            <div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    if (passwordError) setPasswordError(false);
                  }}
                  autoFocus
                  placeholder=" كلمة المرور"
                  dir="ltr"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono tracking-wider text-slate-900 bg-slate-50/50 outline-none transition focus:bg-white ${
                    passwordError
                      ? 'border-rose-400 focus:border-rose-500 bg-rose-50/30'
                      : 'border-slate-300 focus:border-slate-800'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {passwordError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs text-center font-medium animate-in fade-in">
                كلمة المرور غير صحيحة، يرجى المحاولة مرة أخرى.
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white rounded-xl text-xs sm:text-sm font-bold transition shadow-2xs cursor-pointer"
            >
              تسجيل الدخول
            </button>
          </form>


        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12 select-none" dir="rtl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            الإعدادات والنسخ الاحتياطي
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleLockSettings}
            className="px-3 py-2 text-xs font-semibold text-slate-700 hover:text-slate-950 bg-white hover:bg-slate-50 rounded-lg transition shadow-2xs cursor-pointer border border-slate-200 flex items-center gap-1.5"
            title="قفل قسم الإعدادات"
          >
            <span>قفل الإعدادات</span>
          </button>
        </div>
      </div>

        {/* Quick Storage Status Strip */}
        <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-200/60">
            <span className="text-slate-400 block mb-0.5 font-medium">إجمالي السجلات المحلية</span>
            <span className="text-base font-black text-slate-800">{counts.total} سجل</span>
          </div>

          <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-200/60">
            <span className="text-slate-400 block mb-0.5 font-medium">حجم التخزين التقريبي</span>
            <span className="text-base font-black text-slate-800">{storageMetrics.totalKb} KB</span>
          </div>

          <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-200/60">
            <span className="text-slate-400 block mb-0.5 font-medium">وضع التخزين الحالي</span>
            <span className="flex items-center gap-1.5 font-black text-slate-800 mt-0.5">
              {isSupabaseActive ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                  <span className="text-emerald-700">سحابي ومحلي متزامن</span>
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
                  <span className="text-amber-700">ذاكرة الجهاز المحلية</span>
                </>
              )}
            </span>
          </div>

          <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-200/60">
            <span className="text-slate-400 block mb-0.5 font-medium">آخر تصدير احتياطي</span>
            <span className="text-xs font-bold text-slate-700 block truncate mt-1">
              {lastBackupDate ? lastBackupDate : 'لم يتم التصدير مؤخراً'}
            </span>
          </div>
        </div>

      {/* SECTION: DEVICE CACHE (نسخة الجهاز من السحابة) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center font-bold">
                <Trash2 className="w-4 h-4" />
              </div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">كاش الجهاز (النسخة المحلية)</h2>
            </div>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed max-w-2xl">
              التطبيق بيحفظ نسخة من بياناتك على الجهاز عشان يفتح بسرعة ويشتغل بدون نت. التفريغ هنا بيمسح
              النسخة المحلية بس بعد التأكد إن السحابة فيها نفس البيانات، ومش بيلمس Supabase ولا أي حاجة
              محفوظة على الجهاز لوحدها (تشغيل الطلاب، حجز الرحلات، الأسعار، العلامة المائية).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenClearCache}
              disabled={isCacheLoading}
              className="px-3.5 py-2 text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCacheLoading ? 'animate-spin' : ''}`} />
              <span>{isCacheLoading ? 'بنراجع الكاش…' : 'مراجعة وتفريغ الكاش'}</span>
            </button>
          </div>
        </div>

        {cacheResult && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 font-semibold leading-relaxed">
            <div className="flex items-start gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <span>
                  تم مسح {cacheResult.removed.length} نسخة محلية ({(cacheResult.freedBytes / 1024).toFixed(1)} KB).
                </span>
                {cacheResult.kept.length > 0 && (
                  <span> اتساب {cacheResult.kept.length} جدول لأن السحابة مش مأكد إن فيها نفس بياناته.</span>
                )}
                {cacheResult.pendingWrites > 0 && (
                  <span>
                    {' '}
                    في {cacheResult.pendingWrites} عملية مستنية تتبعت للسحابة واتسابت زي ما هي.
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {cacheReport && (
          <div className="mt-4 space-y-3">
            {cacheReport.blockedReason && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900 flex items-start gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{cacheReport.blockedReason}</span>
              </div>
            )}

            {cacheReport.pendingWrites > 0 && (
              <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs font-semibold text-sky-900 flex items-start gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  في {cacheReport.pendingWrites} عملية لسه ما وصلتش للسحابة. طابور الإرسال مش هيتمسح خالص،
                  وهيتعاد إرسالها أول ما النت يرجع.
                </span>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold">
                  <tr>
                    <th className="py-2 px-3">القسم</th>
                    <th className="py-2 px-3 font-mono text-center">على الجهاز</th>
                    <th className="py-2 px-3 font-mono text-center">في السحابة</th>
                    <th className="py-2 px-3">القرار</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cacheReport.mirrored
                    .filter((m) => m.localRows > 0)
                    .map((m) => (
                      <tr key={m.key} className="hover:bg-slate-50/60">
                        <td className="py-2 px-3 font-semibold text-slate-800">{m.label}</td>
                        <td className="py-2 px-3 font-mono text-center text-slate-700">{m.localRows}</td>
                        <td className="py-2 px-3 font-mono text-center text-slate-700">
                          {m.remoteRows === null ? '—' : m.remoteRows}
                        </td>
                        <td className="py-2 px-3">
                          {m.clearable ? (
                            <span className="text-emerald-700 font-bold">
                              {m.localRows > 0 ? 'يتمسح (السحابة فيها نسخة)' : 'فاضي'}
                            </span>
                          ) : (
                            <span className="text-amber-700 font-semibold">{m.reason}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  {cacheReport.mirrored.every((m) => m.localRows === 0) && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400 font-semibold">
                        مفيش أي نسخة محلية متخزنة على الجهاز دلوقتي
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {cacheReport.kept.length > 0 && (
              <details className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <summary className="cursor-pointer font-bold text-slate-800">
                  محفوظ على الجهاز ومش هيتمسح ({cacheReport.kept.length})
                </summary>
                <ul className="mt-2 space-y-1">
                  {cacheReport.kept.map((k) => (
                    <li key={k.key} className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{k.label}</span>
                      <span className="text-slate-500">{k.note}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </div>

      {/* SECTION: SUPABASE DATABASE CONFIGURATION */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 relative">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                <Database className="w-4 h-4" />
              </div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                ربط وإعداد قاعدة بيانات Supabase السحابية
                <span className="text-2xs px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
                  Cloud Database
                </span>
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              ربط المنظومة بمشروع Supabase الجديد لحفظ كافة السجلات سحابياً ومزامنتها بين الأجهزة.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50">
              {isSupabaseActive ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-emerald-700">متصل بـ Supabase</span>
                </>
              ) : (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                  <span className="text-amber-700">وضع التخزين المحلي فقط</span>
                </>
              )}
            </span>
          </div>
        </div>

        {/* Supabase Config Form */}
        <form onSubmit={handleSaveAndTestSupabase} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                <span>رابط المشروع (Project URL)</span>
              </label>
              <input
                type="url"
                value={supabaseUrlInput}
                onChange={(e) => setSupabaseUrlInput(e.target.value)}
                placeholder="https://your-project-id.supabase.co"
                dir="ltr"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono bg-white text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition"
              />
              <span className="text-[11px] text-slate-400 mt-1 block">
                تجد هذا الرابط في لوحة تحكم Supabase تحت: Project Settings &gt; API &gt; Project URL
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-slate-400" />
                <span>مفتاح الوصول العام (Project Anon Key)</span>
              </label>
              <input
                type="password"
                value={supabaseAnonKeyInput}
                onChange={(e) => setSupabaseAnonKeyInput(e.target.value)}
                placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                dir="ltr"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono bg-white text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition"
              />
              <span className="text-[11px] text-slate-400 mt-1 block">
                تجد هذا المفتاح تحت: Project Settings &gt; API &gt; Project API keys &gt; anon public
              </span>
            </div>
          </div>

          {supabaseFeedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 animate-in fade-in ${
                supabaseFeedback.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {supabaseFeedback.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span className="font-bold">{supabaseFeedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setSupabaseFeedback(null)}
                className="p-1 rounded cursor-pointer opacity-70 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={isTestingSupabase}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-2 disabled:opacity-50"
              >
                {isTestingSupabase ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>جارِ الفحص والحفظ...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>حفظ واختبار الاتصال بالمشروع</span>
                  </>
                )}
              </button>

              {isSupabaseActive && (
                <button
                  type="button"
                  onClick={handleSyncToSupabaseNow}
                  disabled={isSyncingToSupabase}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-2 disabled:opacity-50"
                >
                  {isSyncingToSupabase ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>جارِ الرفع إلى Supabase...</span>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="w-3.5 h-3.5 text-emerald-400" />
                      <span>مزامنة ورفع البيانات إلى Supabase</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={handleRunDeduplication}
                disabled={isDeduplicating}
                className="px-3.5 py-2 text-xs font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                title="فحص وإزالة أي أسماء سيارات أو سائقين مكررة محلياً وفي Supabase"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-amber-700 ${isDeduplicating ? 'animate-spin' : ''}`} />
                <span>{isDeduplicating ? 'جارِ تنظيف التكرارات...' : 'تنظيف وحذف التكرارات المزدوجة'}</span>
              </button>

              <button
                type="button"
                onClick={handleClearCustomSupabase}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-rose-700 bg-slate-100 hover:bg-rose-50 rounded-xl transition cursor-pointer"
              >
                قطع الاتصال ومسح الرابط
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowIndexesSql(!showIndexesSql)}
                className="px-3.5 py-2 text-xs font-bold text-emerald-800 hover:text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
                title="فهارس تسريع الاستعلامات والبحث بدون التأثير على أي بيانات موجودة"
              >
                <FileCode2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>{showIndexesSql ? 'إخفاء كود فهارس التسريع' : '⚡ تسريع قاعدة البيانات وفهارس الأداء (SQL Indexes)'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSqlSchema(!showSqlSchema)}
                className="px-3.5 py-2 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition cursor-pointer flex items-center gap-1.5"
              >
                <FileCode2 className="w-3.5 h-3.5 text-slate-500" />
                <span>{showSqlSchema ? 'إخفاء كود الـ SQL للمشروع' : 'عرض كود تهيئة الجداول في Supabase (SQL Script)'}</span>
              </button>
            </div>
          </div>

          {/* Performance Indexes Drawer */}
          {showIndexesSql && (
            <div className="mt-4 p-4 rounded-xl bg-slate-900 text-slate-100 border border-emerald-900/60 font-mono text-xs animate-in fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-800">
                <div>
                  <span className="text-emerald-400 font-bold block">⚡ فهارس تسريع قاعدة البيانات والاستعلامات (Non-destructive Indexes):</span>
                  <span className="text-[11px] text-slate-400">انسخ هذا الكود وشغله في Supabase SQL Editor لتسريع فتح الجداول وحسابات السائقين دون المساس بأي بيانات.</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyIndexesSql}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition flex items-center gap-1.5 shrink-0 self-start sm:self-center"
                >
                  {indexesCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{indexesCopied ? 'تم نسخ كود الفهارس!' : 'نسخ كود فهارس التسريع'}</span>
                </button>
              </div>
              <pre className="max-h-60 overflow-y-auto p-3 text-[11px] leading-relaxed text-emerald-300 bg-slate-950/80 rounded-lg">
                {SUPABASE_PERFORMANCE_INDEXES_SQL}
              </pre>
            </div>
          )}

          {dedupFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 animate-in fade-in ${
                dedupFeedback.success
                  ? 'bg-amber-50 border-amber-300 text-amber-950 font-bold'
                  : 'bg-rose-50 border-rose-200 text-rose-900 font-bold'
              }`}
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{dedupFeedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setDedupFeedback(null)}
                className="p-1 rounded cursor-pointer opacity-70 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {supabaseSyncMessage && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 animate-in fade-in ${
                supabaseSyncMessage.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {supabaseSyncMessage.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span className="font-bold">{supabaseSyncMessage.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setSupabaseSyncMessage(null)}
                className="p-1 rounded cursor-pointer opacity-70 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </form>

        {/* Collapsible SQL Script Drawer */}
        {showSqlSchema && (
          <div className="mt-4 p-4 rounded-xl bg-slate-900 text-slate-100 border border-slate-800 font-mono text-xs animate-in fade-in">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
              <span className="text-slate-400 text-xs">كود إنشاء الجداول (انسخه وشغله في Supabase SQL Editor للمشروع الجديد):</span>
              <button
                type="button"
                onClick={handleCopySqlSchema}
                className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-400 text-2xs font-bold cursor-pointer transition flex items-center gap-1"
              >
                {sqlCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{sqlCopied ? 'تم نسخ كود الـ SQL!' : 'نسخ كود الـ SQL'}</span>
              </button>
            </div>
            <pre className="max-h-60 overflow-y-auto p-2 text-[11px] leading-relaxed text-emerald-300 bg-slate-950/80 rounded-lg">
              {SUPABASE_SQL_SCHEMA}
            </pre>
          </div>
        )}
      </div>

      {/* SECTION: GOOGLE DRIVE MONTHLY ARCHIVING */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 relative">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                الأرشفة الشهرية في Google Drive
                <span className="text-2xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                  Google Drive Backup
                </span>
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              حفظ مجلد منظم لكل شهر يحتوي على ملفات أرشيف كافة الجداول (المحفظة، الرحلات، الصيانة، الفنادق، المصاريف) مباشرة في حسابك على Google Drive
            </p>
          </div>

          {/* Connection status badge / sign-in button */}
          <div className="flex items-center gap-2 shrink-0">
            {currentUser ? (
              <div className="flex items-center gap-3 bg-slate-50 border border-slate-200/90 rounded-xl px-3 py-1.5 text-xs">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-2xs">
                    {currentUser.email ? currentUser.email[0].toUpperCase() : 'G'}
                  </div>
                  <div className="flex flex-col text-right">
                    <span className="font-bold text-slate-800 text-[11px] truncate max-w-[160px]">
                      {currentUser.displayName || currentUser.email}
                    </span>
                    <span className="text-[10px] text-emerald-600 font-medium">متصل بـ Google Drive</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleGoogleLogout}
                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                  title="تسجيل الخروج"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={isLoggingInToGoogle}
                className="flex items-center gap-2.5 px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 shadow-2xs transition cursor-pointer hover:border-slate-400 disabled:opacity-50"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3h3.88c2.27-2.09 3.665-5.17 3.665-9.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.27v3.09C3.26 21.3 7.34 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.32c-.25-.72-.38-1.49-.38-2.32s.13-1.6.38-2.32V6.59H1.27C.46 8.2.005 10.05.005 12s.455 3.8 1.265 5.41l4.01-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.7 1.27 6.59l4.01 3.09c.95-2.83 3.6-4.93 6.72-4.93z"
                  />
                </svg>
                <span>{isLoggingInToGoogle ? 'جارِ الاتصال...' : 'ربط حساب Google Drive'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Info & Account notice */}
        <div className="mt-4 p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start sm:items-center gap-2.5 text-blue-950">
            <span className="font-semibold">حساب المزامنة المعتمد:</span>
            <span className="font-mono font-bold text-blue-700 bg-white px-2 py-0.5 rounded border border-blue-200">
              marseilletravel.a@gmail.com
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-blue-800">
            <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>يتم إنشاء مجلد باسم الشهر تلقائياً داخل مجلد Marsilia_Travel_Archives</span>
          </div>
        </div>

        {loginError && (
          <div className="mt-3 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-in fade-in">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <div>
                <span className="font-bold block">{loginError}</span>
                <span className="text-[11px] text-rose-700 block mt-0.5">
                  💡 تأكد من السماح بالنوافذ المنبثقة (Popups) في المتصفح، أو يمكنك تنزيل ملف المزامنة فوراً بضغطة زر.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => downloadLocalBackupJson()}
              className="px-3 py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-2xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs shrink-0 self-start sm:self-center"
            >
              <Download className="w-3 h-3" />
              <span>تنزيل نسخة اليوم يدوياً (JSON)</span>
            </button>
          </div>
        )}

        {/* Advanced Google OAuth Client ID toggle */}
        <div className="mt-2.5 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setShowAdvancedGoogleConfig(!showAdvancedGoogleConfig)}
            className="text-[11px] font-semibold text-slate-500 hover:text-blue-600 flex items-center gap-1 cursor-pointer w-fit"
          >
            <span>{showAdvancedGoogleConfig ? 'إخفاء إعدادات الربط المتقدمة (Google Client ID)' : '⚙️ إعدادات ربط Google Client ID المتقدمة (اختياري)'}</span>
          </button>

          {showAdvancedGoogleConfig && (
            <div className="p-3 bg-slate-50/80 border border-slate-200 rounded-xl space-y-2 text-xs animate-in fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  type="text"
                  dir="ltr"
                  placeholder="Client ID (مثال: xxxxx.apps.googleusercontent.com)"
                  value={customClientId}
                  onChange={(e) => setCustomClientId(e.target.value)}
                  className="flex-1 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={handleSaveCustomClientId}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs transition cursor-pointer shrink-0"
                >
                  {clientIdSavedToast ? 'تم الحفظ!' : 'حفظ المعرّف'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                إذا كان لديك مشروع خاص على Google Cloud وترغب في ربطه، يمكنك إدخال معرّف العميل هنا مع التأكد من إضافة رابط هذا الموقع إلى <strong>Authorized JavaScript Origins</strong> في كونسول جوجل.
              </p>
            </div>
          )}
        </div>

        {/* Daily 24-hour Auto-Sync & End of Day Sync Banner */}
        <div className="mt-4 p-4 rounded-xl bg-gradient-to-l from-blue-50/90 via-slate-50 to-emerald-50/60 border border-blue-200/90 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900">
                المزامنة اليومية التلقائية (كل 24 ساعة بدون تكرار)
              </span>
              <span className="text-2xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold border border-emerald-200">
                تحديث مباشر للملفات
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              يقوم النظام بتحديث مجلد الشهر الحالي في Google Drive يومياً وتحديث بيانات كافة الجداول دون تكرار أي ملف أو سجل. يمكنك أيضاً الضغط في نهاية يومك للمزامنة الفورية.
            </p>
            <div className="flex items-center gap-3 pt-1 text-2xs text-slate-500 font-medium">
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3 text-slate-400" />
                <span>حالة مزامنة اليوم:</span>
              </span>
              {dailySyncInfo.syncedToday ? (
                <span className="font-bold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded flex items-center gap-1">
                  <Check className="w-3 h-3 text-emerald-600" />
                  <span>تم التحديث اليوم الساعة {dailySyncInfo.lastTime || 'مسبقاً'}</span>
                </span>
              ) : (
                <span className="font-bold text-amber-700 bg-amber-100/70 px-2 py-0.5 rounded flex items-center gap-1">
                  <span>لم تتم مزامنة اليوم بعد (اضغط الزر للمزامنة الآن)</span>
                </span>
              )}
            </div>
          </div>

          <div className="shrink-0 self-start md:self-center">
            <button
              type="button"
              onClick={handleManualDailySync}
              disabled={isDailySyncing}
              className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer hover:shadow disabled:opacity-50"
            >
              {isDailySyncing ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>جارِ مزامنة نهاية اليوم...</span>
                </>
              ) : (
                <span>مزامنة نهاية اليوم في Drive</span>
              )}
            </button>
          </div>
        </div>

        {dailySyncFeedback && (
          <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center justify-between gap-2 animate-in fade-in">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-medium">{dailySyncFeedback}</span>
            </div>
            <button
              type="button"
              onClick={() => setDailySyncFeedback(null)}
              className="text-emerald-700 hover:text-emerald-900 p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Action Controls for Google Drive Archiving */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Card 1: Archive specific month */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <span>أرشفة وحفظ شهر محدد في Google Drive:</span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="month"
                value={driveSelectedMonth}
                onChange={(e) => setDriveSelectedMonth(e.target.value)}
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white text-slate-800 font-mono outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => handleArchiveMonthToDrive(driveSelectedMonth)}
                disabled={isArchivingToDrive}
                className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-lg text-xs font-bold transition cursor-pointer shadow-2xs disabled:opacity-50 shrink-0"
              >
                {isArchivingToDrive ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>جارِ الرفع والأرشفة...</span>
                  </>
                ) : (
                  <span>حفظ فولدر الشهر في Drive</span>
                )}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              سيقوم النظام بإنشاء مجلد باسم <strong className="font-mono text-slate-700">أرشيف_{driveSelectedMonth}</strong> ورفع 7 ملفات تشمل كل عمليات الشهر.
            </p>
          </div>

          {/* Card 2: Auto-archive Settings & Quick Month Archive */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">
                  الأرشفة التلقائية الدورية:
                </span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoDriveArchiveEnabled}
                    onChange={(e) => handleToggleAutoArchive(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>
              <p className="text-[11px] text-slate-500 mt-2">
                تفعيل حفظ وأرشفة الشهر المنتهي تلقائياً في مجلد مستقل على Google Drive مع نهاية كل شهر دون تدخل يدوي.
              </p>
            </div>

            <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-2xs text-slate-600">
              <span>حفظ لحظي (Auto-save):</span>
              <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                مفعل في السحابة لحظياً
              </span>
            </div>
          </div>
        </div>

        {/* Success Feedback for Google Drive Archive */}
        {driveArchiveResult && (
          <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in duration-200">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <span className="font-bold block">
                  تم حفظ وأرشفة الشهر في Google Drive بنجاح!
                </span>
                <span className="text-emerald-700 text-[11px]">
                  تم إنشاء مجلد ({driveArchiveResult.folderName}) ورفع {driveArchiveResult.filesCount} ملفات بيانات (إجمالي {driveArchiveResult.totalRecords} سجل).
                </span>
              </div>
            </div>
            {driveArchiveResult.folderUrl && (
              <a
                href={driveArchiveResult.folderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-2xs font-bold transition shadow-2xs shrink-0 self-start sm:self-center"
              >
                <span>فتح المجلد في Google Drive</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}

        {driveArchiveError && (
          <div className="mt-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-in fade-in">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <div>
                <span className="font-bold block">{driveArchiveError}</span>
                <span className="text-[11px] text-rose-700 block mt-0.5">
                  💡 يمكنك تنزيل ملف الشهر/اليوم يدوياً كنسخة احتياطية (JSON) ورفعه مباشرة على Google Drive بدون أي عائق.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
              <button
                type="button"
                onClick={() => downloadLocalBackupJson()}
                className="px-3 py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-2xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Download className="w-3 h-3" />
                <span>تنزيل نسخة احتياطية مباشرة</span>
              </button>
              <button
                type="button"
                onClick={() => setDriveArchiveError(null)}
                className="text-rose-600 hover:text-rose-900 p-1"
                aria-label="إغلاق التنبيه"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* List of previously archived folders on Google Drive */}
        {driveArchivedFolders.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-800">
                مجلدات الشهور المؤرشفة في Google Drive:
              </span>
              <button
                type="button"
                onClick={() => gDriveToken && loadDriveFolders(gDriveToken)}
                className="text-[11px] text-slate-500 hover:text-blue-600 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${isLoadingFolders ? 'animate-spin' : ''}`} />
                <span>تحديث المجلدات</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {driveArchivedFolders.map((f) => (
                <a
                  key={f.id}
                  href={f.webViewLink || `https://drive.google.com/drive/folders/${f.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 rounded-xl border border-slate-200 hover:border-blue-300 bg-slate-50 hover:bg-blue-50/40 flex items-center justify-between transition group"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                    <span className="text-xs font-bold text-slate-800 truncate group-hover:text-blue-700">
                      {f.name}
                    </span>
                  </div>
                  <ExternalLink className="w-3 h-3 text-slate-400 group-hover:text-blue-600 shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* SECTION 1: EXPORT BACKUP */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 relative">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              النسخ الاحتياطي وتصدير البيانات
              <span className="text-2xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                JSON Backup
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              تنزيل نسخة احتياطية من سجلات النظام مع إمكانية تحديد شهر معين أو فترة مخصصة
            </p>
          </div>

          {/* Action Buttons for Export (JSON preview & download, copy JSON removed) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleTogglePreview}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition cursor-pointer"
            >
              <span>{showJsonPreview ? 'إخفاء المعاينة' : 'معاينة JSON'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              disabled={isExporting}
              className="flex items-center gap-2 px-4 sm:px-5 py-2 text-xs sm:text-sm font-bold text-white bg-slate-800 hover:bg-slate-900 active:bg-slate-950 rounded-xl transition cursor-pointer shadow-xs disabled:opacity-50"
            >
              <span>
                {isExporting
                  ? 'جارِ التحميل...'
                  : selectedExportSection === 'all'
                  ? 'تحميل نسخة (كامل المنظومة)'
                  : `تحميل نسخة (${SYSTEM_SECTIONS.find((s) => s.id === selectedExportSection)?.name})`}
              </span>
            </button>
          </div>
        </div>

        {/* Date / Month Filter Bar */}
        <div className="mt-4 p-3.5 sm:p-4 rounded-xl bg-slate-50/80 border border-slate-200/70 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-500" />
              <span>فترة السجلات المراد تصديرها:</span>
            </span>

            <span className="text-2xs font-semibold px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">
              السجلات المحددة: <strong className="text-slate-900 font-mono">{activeBackupData.totalRecords}</strong> سجل
            </span>
          </div>

          {/* Filter Mode Selector Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'كل البيانات' },
              { id: 'current_month', label: 'الشهر الحالي' },
              { id: 'last_month', label: 'الشهر السابق' },
              { id: 'month', label: 'اختيار شهر محدد' },
              { id: 'custom', label: 'فترة مخصصة' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setExportFilterMode(tab.id as any)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer border ${
                  exportFilterMode === tab.id
                    ? 'bg-slate-800 text-white border-slate-800 shadow-2xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Specific Month Selector */}
          {exportFilterMode === 'month' && (
            <div className="pt-2 border-t border-slate-200/60 flex items-center gap-3">
              <label className="text-xs text-slate-600 font-medium">الشهر المطلوب:</label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white text-slate-800 font-mono outline-none focus:border-slate-500"
              />
            </div>
          )}

          {/* Custom Date Range Selector */}
          {exportFilterMode === 'custom' && (
            <div className="pt-2 border-t border-slate-200/60 flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-medium">من تاريخ:</span>
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white text-slate-800 font-mono outline-none focus:border-slate-500"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-medium">إلى تاريخ:</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white text-slate-800 font-mono outline-none focus:border-slate-500"
                />
              </div>
            </div>
          )}
        </div>

        {/* Success Export Feedback Toast/Alert */}
        {exportSuccess && (
          <div className="mt-4 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs text-emerald-900 animate-in fade-in duration-200">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <div>
                <span className="font-bold">تم تصدير النسخة الاحتياطية بنجاح! </span>
                <span className="text-emerald-700 font-mono font-bold block sm:inline">({exportSuccess.filename})</span>
                <span className="text-emerald-600 font-medium mr-1">
                  — يحتوي الملف على {exportSuccess.totalRecords} سجلاً.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setExportSuccess(null)}
              className="p-1 text-emerald-700 hover:text-emerald-900 rounded-md hover:bg-emerald-100 transition cursor-pointer"
              title="إغلاق"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Section Selection Cards Grid */}
        <div className="mt-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-2.5">
            <div>
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-slate-500" />
                <span>اختر السكشن المراد تنزيله (تنزيل سكشن فردي باسمه، أو كامل المنظومة):</span>
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                اضغط على أي قسم لتحديده، وسينزل ملف JSON باسم هذا القسم وتاريخ الفترة مباشرة.
              </p>
            </div>
            <span className="text-2xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 shrink-0 self-start sm:self-auto">
              المحدد حالياً: <strong className="text-slate-900">{selectedExportSection === 'all' ? 'كامل المنظومة' : SYSTEM_SECTIONS.find((s) => s.id === selectedExportSection)?.name}</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {/* Card: All System */}
            <div
              onClick={() => setSelectedExportSection('all')}
              className={`p-3 rounded-xl border text-right transition cursor-pointer flex flex-col justify-between ${
                selectedExportSection === 'all'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm ring-2 ring-slate-900/10'
                  : 'bg-slate-50/70 hover:bg-slate-100/80 text-slate-800 border-slate-200/80'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs block">كامل المنظومة (الكل)</span>
                {selectedExportSection === 'all' && (
                  <span className="text-2xs px-1.5 py-0.2 rounded bg-white/20 text-white font-bold">✓ محدد</span>
                )}
              </div>
              <div className="flex items-center justify-between mt-2 pt-1 border-t border-current/10">
                <span className={`text-[10px] ${selectedExportSection === 'all' ? 'text-slate-300' : 'text-slate-500'}`}>
                  كافة الجداول
                </span>
                <span className="font-mono font-bold text-xs">
                  {activeBackupData.totalRecords} سجل
                </span>
              </div>
            </div>

            {/* Individual System Sections */}
            {SYSTEM_SECTIONS.map((sec) => {
              let secCount = 0;
              switch (sec.id) {
                case 'operations':
                  secCount = activeBackupData.counts.operations;
                  break;
                case 'driver_expenses':
                  secCount = activeBackupData.counts.driverExpenses;
                  break;
                case 'maintenance':
                  secCount = activeBackupData.counts.maintenance;
                  break;
                case 'drivers':
                  secCount = activeBackupData.counts.drivers + activeBackupData.counts.driverPayments;
                  break;
                case 'vehicles':
                  secCount = activeBackupData.counts.vehicles;
                  break;
                case 'hotels':
                  secCount =
                    activeBackupData.counts.hotelWork +
                    activeBackupData.counts.hotelFuel +
                    activeBackupData.counts.hotelVehicleExpenses;
                  break;
                case 'fuel_station':
                  secCount =
                    (activeBackupData.counts.fuelStationPayments || 0) +
                    (activeBackupData.counts.fuelStationOil || 0);
                  break;
                case 'wallet':
                  secCount = activeBackupData.counts.walletTransactions;
                  break;
                case 'invoices':
                  secCount = activeBackupData.counts.invoices;
                  break;
                case 'universities':
                  secCount = activeBackupData.counts.universities;
                  break;
              }

              const isSelected = selectedExportSection === sec.id;
              return (
                <div
                  key={sec.id}
                  onClick={() => setSelectedExportSection(sec.id)}
                  className={`p-3 rounded-xl border text-right transition cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm ring-2 ring-slate-900/10'
                      : 'bg-slate-50/70 hover:bg-slate-100/80 text-slate-800 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs block truncate">{sec.name}</span>
                    {isSelected && (
                      <span className="text-2xs px-1.5 py-0.2 rounded bg-white/20 text-white font-bold">✓ محدد</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between mt-2 pt-1 border-t border-current/10">
                    <span className={`text-[10px] truncate max-w-[120px] ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}>
                      {sec.description}
                    </span>
                    <span className="font-mono font-bold text-xs shrink-0 mr-1">
                      {secCount} سجل
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* JSON Preview drawer */}
        {showJsonPreview && (
          <div className="mt-4 p-4 rounded-xl bg-slate-900 text-slate-100 border border-slate-800 font-mono text-xs">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
              <div className="flex items-center gap-2 text-slate-400">
                <span>معاينة كود النسخة الاحتياطية (JSON)</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-amber-300 transition cursor-pointer"
                >
                  {copiedToast ? 'تم النسخ!' : 'نسخ الكود'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowJsonPreview(false)}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
                  title="إغلاق"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <pre className="max-h-72 overflow-y-auto overflow-x-auto p-2 text-[11px] leading-relaxed text-emerald-400 bg-slate-950/60 rounded-lg">
              {jsonPreviewText || 'جارِ تجهيز المعاينة...'}
            </pre>
          </div>
        )}
      </div>

      {/* SECTION 2: IMPORT & RESTORE BACKUP */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
        <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              استرجاع نسخة احتياطية JSON
            </h2>
          </div>
        </div>

        {/* Upload drop/select area */}
        <div className="mt-5">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <label className="flex-1 border-2 border-dashed border-slate-200 hover:border-amber-400 rounded-xl p-4 text-center cursor-pointer transition bg-slate-50/50 hover:bg-amber-50/20 group">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="flex items-center justify-center gap-2.5 text-xs sm:text-sm font-bold text-slate-600 group-hover:text-amber-700">
                <span>
                  {importFile ? `الملف المختار: ${importFile.name}` : ' رفع ملف النسخة الاحتياطية (JSON)'}
                </span>
              </div>
            </label>

            {importFile && (
              <button
                type="button"
                onClick={() => {
                  setImportFile(null);
                  setImportPreview(null);
                  setImportError(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                className="px-3 py-2 text-xs font-bold text-slate-500 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 rounded-xl transition cursor-pointer"
              >
                إلغاء الملف
              </button>
            )}
          </div>

          {importError && (
            <div className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <span>{importError}</span>
            </div>
          )}

          {importResult && (
            <div
              className={`mt-3 p-3 rounded-xl border text-xs flex items-center justify-between ${
                importResult.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="font-bold">{importResult.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setImportResult(null)}
                className="p-1 rounded cursor-pointer opacity-70 hover:opacity-100 transition"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Import Preview summary & Options */}
          {importPreview && (
            <div className="mt-4 p-4 rounded-xl bg-blue-50/60 border border-blue-200/80 space-y-4 animate-in fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-black text-blue-950">تفاصيل النسخة المرفوعة: </span>
                  <span className="text-blue-800">تاريخ التصدير ({importPreview.date}) — إجمالي {importPreview.counts.total} سجل</span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-slate-700">
                    <input
                      type="radio"
                      name="importMode"
                      value="replace"
                      checked={importMode === 'replace'}
                      onChange={() => setImportMode('replace')}
                      className="text-amber-600 focus:ring-amber-500"
                    />
                    <span>استبدال البيانات بالكامل</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-slate-700">
                    <input
                      type="radio"
                      name="importMode"
                      value="merge"
                      checked={importMode === 'merge'}
                      onChange={() => setImportMode('merge')}
                      className="text-amber-600 focus:ring-amber-500"
                    />
                    <span>دمج مع البيانات الحالية</span>
                  </label>
                </div>
              </div>

              {/* Counts inside file */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-[11px]">
                <div className="bg-white p-2 rounded-lg border border-blue-100">
                  <span className="text-slate-400 block">الجامعة</span>
                  <span className="font-bold font-mono text-slate-800">{importPreview.counts.universities}</span>
                </div>
                <div className="bg-white p-2 rounded-lg border border-blue-100">
                  <span className="text-slate-400 block">السائقين</span>
                  <span className="font-bold font-mono text-slate-800">{importPreview.counts.drivers}</span>
                </div>
                <div className="bg-white p-2 rounded-lg border border-blue-100">
                  <span className="text-slate-400 block">السيارات</span>
                  <span className="font-bold font-mono text-slate-800">{importPreview.counts.vehicles}</span>
                </div>
                <div className="bg-white p-2 rounded-lg border border-blue-100">
                  <span className="text-slate-400 block">المشاوير</span>
                  <span className="font-bold font-mono text-slate-800">{importPreview.counts.operations}</span>
                </div>
                <div className="bg-white p-2 rounded-lg border border-blue-100">
                  <span className="text-slate-400 block">المصاريف</span>
                  <span className="font-bold font-mono text-slate-800">{importPreview.counts.driverExpenses}</span>
                </div>
                <div className="bg-white p-2 rounded-lg border border-blue-100">
                  <span className="text-slate-400 block">الفنادق والجاز</span>
                  <span className="font-bold font-mono text-slate-800">
                    {importPreview.counts.hotelWork + importPreview.counts.hotelFuel}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowConfirmRestoreModal(true)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 transition cursor-pointer shadow-xs"
                >
                  تأكيد واسترجاع البيانات الآن
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SECTION 3: SYSTEM PREFERENCES & FUEL SETTINGS */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
        <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-black text-slate-900">إعدادات التشغيل العامة</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              تحديد القيم الافتراضية لحسابات السولار والتشغيل اليومي.
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Fuel Price Setting */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
            <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
              <span>سعر لتر السولار الافتراضي (جنيه)</span>
            </label>
            <p className="text-[11px] text-slate-500 mb-3">
              يُستخدم في حساب تكلفة السولار في خط الجامعة والمشاوير الخارجية وشغل الفنادق.
            </p>
            <div className="flex items-center gap-2 max-w-xs">
              <input
                type="number"
                step="0.5"
                min="0"
                value={fuelPrice}
                onChange={(e) => handleSaveFuelPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 outline-hidden font-bold"
              />
              <span className="text-xs font-bold text-slate-600 shrink-0">ج.م / لتر</span>
              {fuelSavedFeedback && (
                <span className="text-xs font-bold text-emerald-600 shrink-0 animate-in fade-in">
                  تم الحفظ ✓
                </span>
              )}
            </div>
          </div>

          {/* Storage & Privacy Note */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-bold text-slate-800">أمان وخصوصية البيانات</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              جميع النسخ الاحتياطية المصدرة بصيغة JSON تُحفظ مباشرة على جهازك دون إرسالها لأي خادم خارجي غير مصرح به. يمكنك تخزين الملف على فلاشة أو Google Drive للرجوع إليه عند الحاجة.
            </p>
          </div>
        </div>
      </div>

      {/* SECTION 4: DANGER ZONE (RESET & WIPE ALL DATA) */}
      <div className="bg-rose-50/60 rounded-2xl border border-rose-200/90 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-rose-200/60">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-rose-950 flex items-center gap-2">
                مسح وتصفير البيانات القديمة بالكامل
                <span className="text-2xs px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-bold border border-rose-200">
                  إعادة ضبط المصنع
                </span>
              </h2>
              <p className="text-xs text-rose-700 mt-1 leading-relaxed">
                مسح كل السجلات القديمة المخزنة على هذا الموقع (المشاوير، السائقين، السيارات، المحفظة، الصيانة، الفنادق، البنزينة) للبدء بمشروعك الجديد على بياض تماماً.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowClearModal(true);
              setClearFeedback(null);
            }}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 active:bg-rose-800 transition cursor-pointer shadow-xs shrink-0 self-start sm:self-center flex items-center gap-2"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>مسح وتصفير البيانات القديمة</span>
          </button>
        </div>

        {/* Informative Explanation Box */}
        <div className="p-3.5 rounded-xl bg-white/80 border border-rose-200/70 text-xs text-slate-700 space-y-2">
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-rose-600" />
            <span>أين تُخزن بيانات المنظومة وكيف تعمل عملية المسح؟</span>
          </div>
          <ul className="list-disc list-inside text-[11px] text-slate-600 space-y-1 pr-1 leading-relaxed">
            <li>
              <strong>ذاكرة المتصفح المحلية (LocalStorage):</strong> يُخزن الموقع نسخة سريعة على جهازك لتعمل الشاشات فورياً وبدون انقطاع.
            </li>
            <li>
              <strong>قاعدة بيانات Supabase السحابية:</strong> عند ربط المشروع، تُحفظ السجلات في الجداول السحابية (Universities, Drivers, Vehicles, Operations, etc.).
            </li>
            <li>
              عند الضغط على <strong>مسح البيانات</strong>، يمكنك اختيار تفريغ الذاكرة المحلية فقط أو مسح الجداول السحابية أيضاً لتصفير كل شيء والبدء من الصفر.
            </li>
          </ul>
        </div>

        {clearFeedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 animate-in fade-in ${
              clearFeedback.success
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-100 border-rose-300 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-bold">{clearFeedback.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setClearFeedback(null)}
              className="p-1 rounded cursor-pointer opacity-70 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Confirm Restore Modal */}
      <ConfirmModal
        isOpen={showConfirmRestoreModal}
        title="تأكيد استرجاع النسخة الاحتياطية"
        message={
          importMode === 'replace'
            ? 'سيتم استبدال البيانات المحلية الحالية بالكامل بالبيانات الموجودة في ملف النسخة الاحتياطية المختار. هل أنت متأكد من المتابعة؟'
            : 'سيتم دمج السجلات الموجودة في الملف مع البيانات الحالية دون حذف أي سجل موجود. هل تريد المتابعة؟'
        }
        confirmText={isImporting ? 'جارِ الاسترجاع...' : 'نعم، استرجاع البيانات'}
        cancelText="إلغاء"
        isDeleting={false}
        onConfirm={handleExecuteRestore}
        onCancel={() => setShowConfirmRestoreModal(false)}
      />

      {/* Confirm device cache clear */}
      <ConfirmModal
        isOpen={showClearCacheModal}
        title="تفريغ كاش الجهاز"
        message={
          (cacheReport?.blockedReason
            ? cacheReport.blockedReason + '. '
            : '') +
          `هيتم مسح النسخة المحلية من ${
            cacheReport ? cacheReport.mirrored.filter((m) => m.clearable && m.localRows > 0).length : 0
          } جدول بعد التأكد إن السحابة فيها نفس البيانات أو أكثر، وتوفير حوالي ${
            cacheReport ? (cacheReport.clearableBytes / 1024).toFixed(1) : '0'
          } KB. مفيش أي حاجة هتتمسح من Supabase، والأسعار وتشغيل الطلاب وحجز الرحلات والعلامة المائية هتفضل زي ما هي، وطابور الإرسال (${
            cacheReport?.pendingWrites ?? 0
          } عملية) مش هيتمسح. تحب نكمل؟`
        }
        confirmText={isClearingCache ? 'جارِ التفريغ…' : 'نعم، فرّغ الكاش المحلي'}
        cancelText="إلغاء"
        isDeleting={isClearingCache}
        onConfirm={handleConfirmClearCache}
        onCancel={() => setShowClearCacheModal(false)}
      />

      {/* Custom Wipe & Clear Data Modal */}
      {showClearModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200 select-none"
          dir="rtl"
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-rose-150 transform transition-all animate-in zoom-in-95 duration-200 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-150">
              <div className="flex items-center gap-2 text-rose-600">
                <Trash2 className="w-5 h-5" />
                <h3 className="text-lg font-black text-slate-900">تأكيد مسح البيانات القديمة</h3>
              </div>
              <button
                type="button"
                onClick={() => !isClearing && setShowClearModal(false)}
                disabled={isClearing}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <p className="leading-relaxed font-medium">
                اختر نوع المسح المطلوب لتنظيف المنظومة وتجهيزها للبيانات الجديدة:
              </p>

              <div className="space-y-2.5 pt-1">
                {/* Option 1: Section specific wipe */}
                <label className="flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition bg-slate-50/50 hover:bg-slate-100 border-slate-200 has-checked:border-slate-800 has-checked:bg-slate-100/90">
                  <input
                    type="radio"
                    name="wipeMode"
                    value="section"
                    checked={wipeMode === 'section'}
                    onChange={() => setWipeMode('section')}
                    className="mt-0.5 text-slate-800 focus:ring-slate-700"
                  />
                  <div className="flex-1">
                    <span className="font-black text-slate-900 block text-xs">
                      مسح بيانات سكشن معين فقط (الموصى به — دون مساس بباقي الموقع)
                    </span>
                    <span className="text-[11px] text-slate-500 mt-0.5 block leading-relaxed">
                      يمسح بيانات قسم محدد فقط تختاره من القائمة (مثل الرحلات أو الصيانة أو الفنادق أو مصاريف السائقين) ويترك باقي المنظومة سليمة كما هي دون تغيير.
                    </span>

                    {wipeMode === 'section' && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200 space-y-2.5 animate-in fade-in">
                        <label className="block text-2xs font-bold text-slate-700">
                          اختر السكشن المراد تفريغ ومسح بياناته:
                        </label>
                        <select
                          value={selectedWipeSection}
                          onChange={(e) => setSelectedWipeSection(e.target.value)}
                          className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-slate-600"
                        >
                          {SYSTEM_SECTIONS.map((sec) => (
                            <option key={sec.id} value={sec.id}>
                              {sec.name} — ({sec.description})
                            </option>
                          ))}
                        </select>

                        <label className="flex items-center gap-2 pt-1 text-[11px] text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={wipeIncludeRemote}
                            onChange={(e) => setWipeIncludeRemote(e.target.checked)}
                            className="rounded text-slate-800 focus:ring-slate-700"
                          />
                          <span>تضمين الحذف من سحابة Supabase إذا كانت متصلة</span>
                        </label>
                      </div>
                    )}
                  </div>
                </label>

                {/* Option 2: Full Wipe */}
                <label className="flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition bg-slate-50/50 hover:bg-rose-50/30 border-rose-200 has-checked:border-rose-600 has-checked:bg-rose-50/40">
                  <input
                    type="radio"
                    name="wipeMode"
                    value="all"
                    checked={wipeMode === 'all'}
                    onChange={() => setWipeMode('all')}
                    className="mt-0.5 text-rose-600 focus:ring-rose-500"
                  />
                  <div>
                    <span className="font-black text-slate-900 block text-xs">
                      مسح شامل وكامل للموقع كله (الذاكرة المحلية + قاعدة بيانات Supabase السحابية)
                    </span>
                    <span className="text-[11px] text-slate-500 mt-0.5 block leading-relaxed">
                      يُوصى به عند إنشاء بروجكت جديد لتفريغ كل السجلات من الجهاز ومسح الجداول في Supabase للبدء على بياض تام.
                    </span>
                  </div>
                </label>

                {/* Option 3: Local Storage Wipe */}
                <label className="flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition bg-slate-50/50 hover:bg-slate-100 border-slate-200 has-checked:border-slate-700 has-checked:bg-slate-100">
                  <input
                    type="radio"
                    name="wipeMode"
                    value="local"
                    checked={wipeMode === 'local'}
                    onChange={() => setWipeMode('local')}
                    className="mt-0.5 text-slate-700 focus:ring-slate-500"
                  />
                  <div>
                    <span className="font-black text-slate-900 block text-xs">
                      مسح الذاكرة المحلية فقط لهذا الجهاز
                    </span>
                  </div>
                </label>
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-medium leading-relaxed space-y-1.5">
                {pendingWritesCount > 0 ? (
                  <p className="font-bold">
                    تنبيه: في {pendingWritesCount} عملية لسه ما وصلتش للسحابة (طابور الإرسال). المسح هنا
                    هيمسحها، وهي مش محفوظة في مكان تاني.
                  </p>
                ) : (
                  <p>طابور الإرسال فاضي، يعني كل اللي على الجهاز وصل للسحابة بالفعل.</p>
                )}
                <p>
                  لو عايز تفريغ النسخة المحلية بس من غير أي مساس بالبيانات نفسها، استخدم «مراجعة وتفريغ
                  الكاش» في قسم كاش الجهاز فوق: بيمسح النسخ اللي السحابة فيها نفس البيانات بس، وبيسيب
                  طابور الإرسال زي ما هو.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowClearModal(false)}
                disabled={isClearing}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer disabled:opacity-50"
              >
                إلغاء
              </button>

              <button
                type="button"
                onClick={handleExecuteWipe}
                disabled={isClearing}
                className="px-5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 active:bg-rose-800 rounded-xl transition cursor-pointer shadow-xs flex items-center gap-2 disabled:opacity-50"
              >
                {isClearing ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>جارِ مسح السجلات...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>نعم، تأكيد ومسح البيانات</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
