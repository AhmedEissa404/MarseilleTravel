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
import AutoBackupCard from './AutoBackupCard';
import { getSystemPricing, saveSystemPricing } from '../services/systemPricing';
import {
  isSupabaseConfigured,
  getWriteQueueSnapshot,
  getEffectiveSupabaseConfig,
  saveCustomSupabaseConfig,
  clearCustomSupabaseConfig,
  testSupabaseConnection,
  SUPABASE_SCHEMA_FILE,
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
import TeamAccessCard from './TeamAccessCard';
import { arabicUserError } from '../services/notify';
import { validateBackupJsonFile } from '../utils/fileGuards';
import { useAccess } from '../context/AccessContext';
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
  const access = useAccess();
  // Sensitive settings (database connection, backup/restore, Drive
  // archiving, SQL, cloud wipe/sync) are admin-only even when an employee
  // was granted the general Settings section. A non-admin only ever sees
  // the general operating settings tab.
  const isAdmin = access.isAdmin;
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
  const [settingsTab, setSettingsTab] = useState<'accounts' | 'data' | 'backup' | 'ops' | 'danger'>(isAdmin ? 'data' : 'ops');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Supabase connection state
  const effectiveSupabase = isAdmin
    ? getEffectiveSupabaseConfig()
    : { url: '', anonKey: '', isCustom: false, isPlaceholder: true };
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
    return String(getSystemPricing().fuelPricePerLiter);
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
    if (!isAdmin) return;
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
    if (!isAdmin) return;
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
    if (!isAdmin) return;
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
    if (!isAdmin) return;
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
  }, [isAdmin]);

  const handleGoogleLogin = async () => {
    if (!isAdmin) return;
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
      setLoginError(arabicUserError(err, 'فشل تسجيل الدخول بحساب Google. حاول تاني.'));
    } finally {
      setIsLoggingInToGoogle(false);
    }
  };

  const handleGoogleLogout = async () => {
    if (!isAdmin) return;
    await googleLogout();
    setCurrentUser(null);
    setGDriveToken(null);
    setDriveArchivedFolders([]);
  };

  const handleToggleAutoArchive = (enabled: boolean) => {
    if (!isAdmin) return;
    setAutoDriveArchiveEnabled(enabled);
    localStorage.setItem('marsilia_gdrive_auto_archive', enabled ? 'true' : 'false');
  };

  const handleManualDailySync = async () => {
    if (!isAdmin) return;
    let token = gDriveToken;
    if (!token) {
      try {
        const loginRes = await googleSignIn();
        if (!loginRes) return;
        token = loginRes.accessToken;
        setCurrentUser(loginRes.user);
        setGDriveToken(token);
      } catch (err: any) {
        setDriveArchiveError(arabicUserError(err, 'يرجى تسجيل الدخول بحساب Google أولاً.'));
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
        setDriveArchiveError(arabicUserError(err, 'حدث خطأ أثناء المزامنة اليومية. حاول تاني.'));
      }
    } finally {
      setIsDailySyncing(false);
    }
  };

  const handleArchiveMonthToDrive = async (targetMonth: string) => {
    if (!isAdmin) return;
    let token = gDriveToken;
    if (!token) {
      try {
        const loginRes = await googleSignIn();
        if (!loginRes) return;
        token = loginRes.accessToken;
        setCurrentUser(loginRes.user);
        setGDriveToken(token);
      } catch (err: any) {
        setDriveArchiveError(arabicUserError(err, 'يرجى تسجيل الدخول بحساب Google أولاً.'));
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
        setDriveArchiveError(arabicUserError(err, 'حدث خطأ أثناء الرفع إلى Google Drive. حاول تاني.'));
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
    if (!isAdmin) return;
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
    if (!isAdmin) return;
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
    if (!isAdmin) {
      return {
        totalRecords: 0,
        counts: {
          universities: 0, drivers: 0, vehicles: 0, operations: 0,
          driverExpenses: 0, maintenance: 0,
          walletTransactions: 0, driverPayments: 0, hotelWork: 0,
          hotelFuel: 0, hotelVehicleExpenses: 0,
          fuelStationPayments: 0, fuelStationOil: 0,
        },
      } as ReturnType<typeof getFullLocalBackup>;
    }
    return getFullLocalBackup(currentBackupFilter);
  }, [currentBackupFilter, counts, isAdmin]);

  // Handle Export to JSON
  const handleExportJson = () => {
    if (!isAdmin) return;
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
    if (!isAdmin) return;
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
    if (!isAdmin) return;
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
    if (!isAdmin) return;
    const file = e.target.files?.[0];
    setImportError(null);
    setImportResult(null);
    if (!file) {
      setImportFile(null);
      setImportPreview(null);
      return;
    }

    const refusal = validateBackupJsonFile(file);
    if (refusal) {
      setImportError(refusal);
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
        setImportError('الملف المحدد غير صالح أو ليس بتنسيق JSON صحيح. اختار ملف نسخة احتياطية سليم.');
        setImportPreview(null);
      }
    };
    reader.onerror = () => {
      setImportError('حدث خطأ أثناء قراءة الملف من جهازك.');
    };
    reader.readAsText(file);
  };

  const handleExecuteRestore = async () => {
    if (!isAdmin) return;
    if (!importPreview?.rawContent) return;
    setIsImporting(true);
    try {
      const res = await restoreBackupFromJson(importPreview.rawContent, importMode);
      setImportResult(res);
      refreshCounts();
      setShowConfirmRestoreModal(false);
      setImportFile(null);
      setImportPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err: any) {
      setImportResult({
        success: false,
        message: arabicUserError(err, 'فشلت عملية الاسترجاع. اتأكد من الملف وحاول تاني.'),
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleSaveFuelPrice = (val: string) => {
    setFuelPrice(val);
    const numeric = Number(val);
    // A blank field is not a price: keep the saved one instead of writing zero.
    if (val.trim() !== '' && Number.isFinite(numeric)) {
      void saveSystemPricing({ fuelPricePerLiter: numeric });
    }
    setFuelSavedFeedback(true);
    setTimeout(() => setFuelSavedFeedback(false), 2000);
  };

  const handleSaveAndTestSupabase = async (e?: React.FormEvent) => {
    if (!isAdmin) return;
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
    if (!isAdmin) return;
    clearCustomSupabaseConfig();
    const config = getEffectiveSupabaseConfig();
    setSupabaseUrlInput(config.url);
    setSupabaseAnonKeyInput(config.anonKey);
    setSupabaseFeedback({ success: true, message: 'تم مسح إعدادات الربط المخصصة بنجاح.' });
    setSupabaseSyncMessage(null);
    refreshCounts();
  };

  const handleSyncToSupabaseNow = async () => {
    if (!isAdmin) return;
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
    if (!isAdmin) return;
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
    if (!isAdmin) return;
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_FILE);
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 3000);
    } catch {
      // fallback
    }
  };

  const handleCopyIndexesSql = async () => {
    if (!isAdmin) return;
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_FILE);
      setIndexesCopied(true);
      setTimeout(() => setIndexesCopied(false), 3000);
    } catch {
      // fallback
    }
  };

  const handleExecuteWipe = async () => {
    if (!isAdmin) return;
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
    { label: 'الجامعة', count: counts.universities, color: 'text-slate-700 bg-amber-50 border-amber-200' },
    { label: 'السائقين', count: counts.drivers, color: 'text-slate-700 bg-slate-50 border-slate-200' },
    { label: 'السيارات', count: counts.vehicles, color: 'text-slate-700 bg-amber-50 border-amber-200' },
    { label: 'المشاوير والتشغيل', count: counts.operations, color: 'text-slate-600 bg-slate-50 border-slate-200' },
    { label: 'شغل الفنادق', count: counts.hotelWork, color: 'text-slate-600 bg-slate-50 border-slate-200' },
    { label: 'تفويل الجاز', count: counts.hotelFuel, color: 'text-slate-600 bg-slate-50 border-slate-200' },
    { label: 'مصاريف السائقين', count: counts.driverExpenses, color: 'text-slate-600 bg-slate-50 border-slate-200' },
    { label: 'الصيانة', count: counts.maintenance, color: 'text-slate-600 bg-slate-50 border-slate-200' },
    { label: 'المحفظة', count: counts.walletTransactions, color: 'text-slate-600 bg-slate-50 border-slate-200' },
  ];

  return (
    <div className="space-y-6 pb-12 select-none" dir="rtl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            الإعدادات والنسخ الاحتياطي
          </h1>
        </div>

      </div>

      {/* Settings groups: one page, five tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl w-full sm:w-fit no-print">
        {([
          ...(isAdmin
            ? ([
                ['accounts', 'الحسابات والصلاحيات'],
                ['data', 'قاعدة البيانات والكاش'],
                ['backup', 'النسخ والأرشفة'],
              ] as const)
            : []),
          ['ops', 'التشغيل العام'],
          ...(isAdmin ? ([['danger', 'إعادة الضبط']] as const) : []),
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSettingsTab(id)}
            className={`px-3 py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
              settingsTab === id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Who may sign in, and which screens each email opens */}
      {settingsTab === 'accounts' && isAdmin && <TeamAccessCard />}

        {/* Quick Storage Status Strip */}
      {settingsTab === 'data' && isAdmin && (<>
        <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/60">
            <span className="text-slate-400 block mb-0.5 font-medium">إجمالي السجلات المحلية</span>
            <span className="text-base font-black text-slate-800">{counts.total} سجل</span>
          </div>

          <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/60">
            <span className="text-slate-400 block mb-0.5 font-medium">حجم التخزين التقريبي</span>
            <span className="text-base font-black text-slate-800">{storageMetrics.totalKb} KB</span>
          </div>

          <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/60">
            <span className="text-slate-400 block mb-0.5 font-medium">آخر تصدير احتياطي</span>
            <span className="text-xs font-bold text-slate-700 block truncate mt-1">
              {lastBackupDate ? lastBackupDate : 'لم يتم التصدير مؤخراً'}
            </span>
          </div>
        </div>
      </>)}

      <AutoBackupCard />

      {/* SECTION: DEVICE CACHE (نسخة الجهاز من السحابة) */}
      {settingsTab === 'data' && isAdmin && (<>
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">كاش الجهاز (النسخة المحلية)</h2>
            </div>
                      </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenClearCache}
              disabled={isCacheLoading}
              className="px-3.5 py-2 text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCacheLoading ? 'animate-spin' : ''}`} />
              <span>{isCacheLoading ? 'بنراجع الكاش…' : 'مراجعة وتفريغ الكاش'}</span>
            </button>
          </div>
        </div>

        {cacheResult && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-emerald-900 font-semibold leading-relaxed">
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
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800 flex items-start gap-1.5">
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
                            <span className="text-slate-800 font-bold">
                              {m.localRows > 0 ? 'يتمسح (السحابة فيها نسخة)' : 'فاضي'}
                            </span>
                          ) : (
                            <span className="text-slate-700 font-semibold">{m.reason}</span>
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
      </>)}

      {/* SECTION: SUPABASE DATABASE CONFIGURATION */}
      {settingsTab === 'data' && isAdmin && (<>
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 relative">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                ربط وإعداد قاعدة بيانات Supabase السحابية
              </h2>
            </div>
                      </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50">
              {isSupabaseActive ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-500 animate-pulse" />
                  <span className="text-slate-800">متصل بـ Supabase</span>
                </>
              ) : (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-900" />
                  <span className="text-slate-700">وضع التخزين المحلي فقط</span>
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
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono bg-white text-slate-900 outline-none focus:border-slate-200 focus:ring-2 focus:ring-emerald-500/20 transition"
              />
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
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono bg-white text-slate-900 outline-none focus:border-slate-200 focus:ring-2 focus:ring-emerald-500/20 transition"
              />
                          </div>
          </div>

          {supabaseFeedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 animate-in fade-in ${
                supabaseFeedback.success
                  ? 'bg-slate-50 border-slate-200 text-emerald-900'
                  : 'bg-slate-50 border-slate-200 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {supabaseFeedback.success ? (
                  <CheckCircle2 className="w-4 h-4 text-slate-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-slate-600 shrink-0" />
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
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-2 disabled:opacity-50"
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
                      <UploadCloud className="w-3.5 h-3.5 text-slate-400" />
                      <span>مزامنة ورفع البيانات إلى Supabase</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={handleRunDeduplication}
                disabled={isDeduplicating}
                className="px-3.5 py-2 text-xs font-bold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                title="فحص وإزالة أي أسماء سيارات أو سائقين مكررة محلياً وفي Supabase"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-slate-700 ${isDeduplicating ? 'animate-spin' : ''}`} />
                <span>{isDeduplicating ? 'جارِ تنظيف التكرارات...' : 'تنظيف وحذف التكرارات المزدوجة'}</span>
              </button>

              <button
                type="button"
                onClick={handleClearCustomSupabase}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              >
                قطع الاتصال ومسح الرابط
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowIndexesSql(!showIndexesSql)}
                className="px-3.5 py-2 text-xs font-bold text-slate-800 hover:text-emerald-950 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
                title="فهارس تسريع الاستعلامات والبحث بدون التأثير على أي بيانات موجودة"
              >
                <FileCode2 className="w-3.5 h-3.5 text-slate-600" />
                <span>{showIndexesSql ? 'إخفاء تعليمات السكيما' : '⚡ فهارس الأداء ضمن ملف السكيما'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSqlSchema(!showSqlSchema)}
                className="px-3.5 py-2 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition cursor-pointer flex items-center gap-1.5"
              >
                <FileCode2 className="w-3.5 h-3.5 text-slate-500" />
                <span>{showSqlSchema ? 'إخفاء تعليمات السكيما' : 'تعليمات تهيئة الجداول (ملف السكيما)'}</span>
              </button>
            </div>
          </div>

          {/* Performance Indexes Drawer */}
          {showIndexesSql && (
            <div className="mt-4 p-4 rounded-xl bg-slate-900 text-slate-100 border border-slate-200/60 font-mono text-xs animate-in fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-800">
                <div>
                                                    </div>
                <button
                  type="button"
                  onClick={handleCopyIndexesSql}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer transition flex items-center gap-1.5 shrink-0 self-start sm:self-center"
                >
                  {indexesCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{indexesCopied ? 'تم نسخ اسم الملف!' : 'نسخ اسم ملف السكيما'}</span>
                </button>
              </div>
              <div className="p-3 text-[11px] leading-relaxed text-slate-200 bg-slate-950/80 rounded-xl">
                فهارس الأداء بقت جزء من ملف <span className="font-mono" dir="ltr">{SUPABASE_SCHEMA_FILE}</span> في مستودع المشروع، وبتتطبق معاه مرة واحدة في Supabase SQL Editor. مفيش كود SQL منفصل يتنسخ من هنا.
              </div>
            </div>
          )}

          {dedupFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 animate-in fade-in ${
                dedupFeedback.success
                  ? 'bg-amber-50 border-slate-300 text-amber-950 font-bold'
                  : 'bg-slate-50 border-slate-200 text-rose-900 font-bold'
              }`}
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-slate-700 shrink-0" />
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
                  ? 'bg-slate-50 border-slate-200 text-emerald-900'
                  : 'bg-slate-50 border-slate-200 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {supabaseSyncMessage.success ? (
                  <CheckCircle2 className="w-4 h-4 text-slate-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-slate-600 shrink-0" />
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
                            <button
                type="button"
                onClick={handleCopySqlSchema}
                className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 text-2xs font-bold cursor-pointer transition flex items-center gap-1"
              >
                {sqlCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{sqlCopied ? 'تم نسخ اسم الملف!' : 'نسخ اسم ملف السكيما'}</span>
              </button>
            </div>
            <div className="p-3 text-[11px] leading-relaxed text-slate-200 bg-slate-950/80 rounded-xl">
              السكيما كلها في ملف واحد: <span className="font-mono" dir="ltr">{SUPABASE_SCHEMA_FILE}</span> في مستودع المشروع. افتحه وانسخ محتواه في Supabase SQL Editor وشغّله مرة واحدة؛ آمن لإعادة التشغيل. مفيش نسخة SQL جوه التطبيق عشان ما تتفتحش القاعدة بالغلط.
            </div>
          </div>
        )}
      </div>
      </>)}

      {/* SECTION: GOOGLE DRIVE MONTHLY ARCHIVING */}
      {settingsTab === 'backup' && isAdmin && (<>
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 relative">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                الأرشفة الشهرية في Google Drive
                <span className="text-2xs px-2 py-0.5 rounded-md bg-slate-50 text-slate-500 font-semibold border border-slate-200">
                  Google Drive Backup
                </span>
              </h2>
            </div>
                      </div>

          {/* Connection status badge / sign-in button */}
          <div className="flex items-center gap-2 shrink-0">
            {currentUser ? (
              <div className="flex items-center gap-3 bg-slate-50 border border-slate-200/90 rounded-xl px-3 py-1.5 text-xs">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-slate-100 text-slate-800 flex items-center justify-center font-bold text-2xs">
                    {currentUser.email ? currentUser.email[0].toUpperCase() : 'G'}
                  </div>
                  <div className="flex flex-col text-right">
                    <span className="font-bold text-slate-800 text-[11px] truncate max-w-[160px]">
                      {currentUser.displayName || currentUser.email}
                    </span>
                    <span className="text-[11px] text-slate-600 font-medium">متصل بـ Google Drive</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleGoogleLogout}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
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
        <div className="mt-4 p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start sm:items-center gap-2.5 text-slate-900">
            <span className="font-semibold">حساب المزامنة المعتمد:</span>
            <span className="font-mono font-bold text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-200">
              marseilletravel.a@gmail.com
            </span>
          </div>
                  </div>

        {loginError && (
          <div className="mt-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-rose-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-in fade-in">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 text-slate-600" />
              <div>
                <span className="font-bold block">{loginError}</span>
                              </div>
            </div>
            <button
              type="button"
              onClick={() => { if (isAdmin) downloadLocalBackupJson(); }}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-900 text-white rounded-xl text-2xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs shrink-0 self-start sm:self-center"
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
            className="text-[11px] font-semibold text-slate-500 hover:text-slate-700 flex items-center gap-1 cursor-pointer w-fit"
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
                  className="flex-1 px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-mono text-slate-800 outline-none focus:border-slate-300"
                />
                <button
                  type="button"
                  onClick={handleSaveCustomClientId}
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl text-xs transition cursor-pointer shrink-0"
                >
                  {clientIdSavedToast ? 'تم الحفظ!' : 'حفظ المعرّف'}
                </button>
              </div>
                          </div>
          )}
        </div>

        {/* Daily 24-hour Auto-Sync & End of Day Sync Banner */}
        <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900">
                المزامنة اليومية التلقائية (كل 24 ساعة بدون تكرار)
              </span>
              <span className="text-2xs px-2 py-0.5 rounded-full bg-slate-50 text-slate-500 font-bold border border-slate-200">
                تحديث مباشر للملفات
              </span>
            </div>
                        <div className="flex items-center gap-3 pt-1 text-2xs text-slate-500 font-medium">
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3 text-slate-400" />
                <span>حالة مزامنة اليوم:</span>
              </span>
              {dailySyncInfo.syncedToday ? (
                <span className="font-bold text-slate-800 bg-slate-100/70 px-2 py-0.5 rounded flex items-center gap-1">
                  <Check className="w-3 h-3 text-slate-600" />
                  <span>تم التحديث اليوم الساعة {dailySyncInfo.lastTime || 'مسبقاً'}</span>
                </span>
              ) : (
                <span className="font-bold text-slate-700 bg-slate-100/70 px-2 py-0.5 rounded flex items-center gap-1">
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
              className="flex items-center gap-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-900 active:bg-slate-900 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer hover:shadow disabled:opacity-50"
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
          <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-emerald-900 text-xs flex items-center justify-between gap-2 animate-in fade-in">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-slate-600 shrink-0" />
              <span className="font-medium">{dailySyncFeedback}</span>
            </div>
            <button
              type="button"
              onClick={() => setDailySyncFeedback(null)}
              className="text-slate-800 hover:text-emerald-900 p-0.5 cursor-pointer"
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
                className="flex-1 px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white text-slate-800 font-mono outline-none focus:border-slate-300"
              />
              <button
                type="button"
                onClick={() => handleArchiveMonthToDrive(driveSelectedMonth)}
                disabled={isArchivingToDrive}
                className="flex items-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-900 active:bg-slate-900 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-2xs disabled:opacity-50 shrink-0"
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
                  <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-slate-800"></div>
                </label>
              </div>
                          </div>

                      </div>
        </div>

        {/* Success Feedback for Google Drive Archive */}
        {driveArchiveResult && (
          <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in duration-200">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-slate-600 shrink-0" />
              <div>
                <span className="font-bold block">
                  تم حفظ وأرشفة الشهر في Google Drive بنجاح!
                </span>
                <span className="text-slate-800 text-[11px]">
                  تم إنشاء مجلد ({driveArchiveResult.folderName}) ورفع {driveArchiveResult.filesCount} ملفات بيانات (إجمالي {driveArchiveResult.totalRecords} سجل).
                </span>
              </div>
            </div>
            {driveArchiveResult.folderUrl && (
              <a
                href={driveArchiveResult.folderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-900 text-white rounded-xl text-2xs font-bold transition shadow-2xs shrink-0 self-start sm:self-center"
              >
                <span>فتح المجلد في Google Drive</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}

        {driveArchiveError && (
          <div className="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-rose-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-in fade-in">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-slate-600 shrink-0" />
              <div>
                <span className="font-bold block">{driveArchiveError}</span>
                              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
              <button
                type="button"
                onClick={() => { if (isAdmin) downloadLocalBackupJson(); }}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-900 text-white rounded-xl text-2xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Download className="w-3 h-3" />
                <span>تنزيل نسخة احتياطية مباشرة</span>
              </button>
              <button
                type="button"
                onClick={() => setDriveArchiveError(null)}
                className="text-slate-600 hover:text-rose-900 p-1"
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
                className="text-[11px] text-slate-500 hover:text-slate-700 flex items-center gap-1 cursor-pointer"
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
                  className="p-2.5 rounded-xl border border-slate-200 hover:border-slate-300 bg-slate-50 hover:bg-slate-50/40 flex items-center justify-between transition group"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                    <span className="text-xs font-bold text-slate-800 truncate group-hover:text-slate-800">
                      {f.name}
                    </span>
                  </div>
                  <ExternalLink className="w-3 h-3 text-slate-400 group-hover:text-slate-700 shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
      </>)}

      {/* SECTION 1: EXPORT BACKUP */}
      {settingsTab === 'backup' && isAdmin && (<>
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 relative">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              النسخ الاحتياطي وتصدير البيانات
              <span className="text-2xs px-2 py-0.5 rounded-md bg-slate-50 text-slate-500 font-semibold border border-slate-200">
                JSON Backup
              </span>
            </h2>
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
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition cursor-pointer border ${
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
                className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white text-slate-800 font-mono outline-none focus:border-slate-500"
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
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white text-slate-800 font-mono outline-none focus:border-slate-500"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-medium">إلى تاريخ:</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white text-slate-800 font-mono outline-none focus:border-slate-500"
                />
              </div>
            </div>
          )}
        </div>

        {/* Success Export Feedback Toast/Alert */}
        {exportSuccess && (
          <div className="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs text-emerald-900 animate-in fade-in duration-200">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-slate-600 shrink-0" />
              <div>
                <span className="font-bold">تم تصدير النسخة الاحتياطية بنجاح! </span>
                <span className="text-slate-800 font-mono font-bold block sm:inline">({exportSuccess.filename})</span>
                <span className="text-slate-600 font-medium mr-1">
                  — يحتوي الملف على {exportSuccess.totalRecords} سجلاً.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setExportSuccess(null)}
              className="p-1 text-slate-800 hover:text-emerald-900 rounded-md hover:bg-slate-100 transition cursor-pointer"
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
                <span className={`text-[11px] ${selectedExportSection === 'all' ? 'text-slate-300' : 'text-slate-500'}`}>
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
                    <span className={`text-[11px] truncate max-w-[120px] ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}>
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
                            <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-700 transition cursor-pointer"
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
            <pre className="max-h-72 overflow-y-auto overflow-x-auto p-2 text-[11px] leading-relaxed text-slate-400 bg-slate-950/60 rounded-xl">
              {jsonPreviewText || 'جارِ تجهيز المعاينة...'}
            </pre>
          </div>
        )}
      </div>
      </>)}

      {/* SECTION 2: IMPORT & RESTORE BACKUP */}
      {settingsTab === 'backup' && isAdmin && (<>
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
        <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              استرجاع نسخة احتياطية JSON
            </h2>
          </div>
        </div>

        {/* Upload drop/select area */}
        <div className="mt-5">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <label className="flex-1 border-2 border-dashed border-slate-200 hover:border-slate-300 rounded-xl p-4 text-center cursor-pointer transition bg-slate-50/50 hover:bg-slate-50/20 group">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="flex items-center justify-center gap-2.5 text-xs sm:text-sm font-bold text-slate-600 group-hover:text-slate-700">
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
                className="px-3 py-2 text-xs font-bold text-slate-500 hover:text-slate-600 bg-slate-100 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              >
                إلغاء الملف
              </button>
            )}
          </div>

          {importError && (
            <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-xs flex items-center gap-2">
              <span>{importError}</span>
            </div>
          )}

          {importResult && (
            <div
              className={`mt-3 p-3 rounded-xl border text-xs flex items-center justify-between ${
                importResult.success
                  ? 'bg-slate-50 border-slate-200 text-emerald-900'
                  : 'bg-slate-50 border-slate-200 text-rose-900'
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
            <div className="mt-4 p-4 rounded-xl bg-slate-50/60 border border-slate-200/80 space-y-4 animate-in fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-black text-slate-900">تفاصيل النسخة المرفوعة: </span>
                  <span className="text-slate-900">تاريخ التصدير ({importPreview.date}) — إجمالي {importPreview.counts.total} سجل</span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-slate-700">
                    <input
                      type="radio"
                      name="importMode"
                      value="replace"
                      checked={importMode === 'replace'}
                      onChange={() => setImportMode('replace')}
                      className="text-slate-700 focus:border-slate-300"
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
                      className="text-slate-700 focus:border-slate-300"
                    />
                    <span>دمج مع البيانات الحالية</span>
                  </label>
                </div>
              </div>

              {/* Counts inside file */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-[11px]">
                <div className="bg-white p-2 rounded-xl border border-slate-200">
                  <span className="text-slate-400 block">الجامعة</span>
                  <span className="font-bold font-mono text-slate-800">{importPreview.counts.universities}</span>
                </div>
                <div className="bg-white p-2 rounded-xl border border-slate-200">
                  <span className="text-slate-400 block">السائقين</span>
                  <span className="font-bold font-mono text-slate-800">{importPreview.counts.drivers}</span>
                </div>
                <div className="bg-white p-2 rounded-xl border border-slate-200">
                  <span className="text-slate-400 block">السيارات</span>
                  <span className="font-bold font-mono text-slate-800">{importPreview.counts.vehicles}</span>
                </div>
                <div className="bg-white p-2 rounded-xl border border-slate-200">
                  <span className="text-slate-400 block">المشاوير</span>
                  <span className="font-bold font-mono text-slate-800">{importPreview.counts.operations}</span>
                </div>
                <div className="bg-white p-2 rounded-xl border border-slate-200">
                  <span className="text-slate-400 block">المصاريف</span>
                  <span className="font-bold font-mono text-slate-800">{importPreview.counts.driverExpenses}</span>
                </div>
                <div className="bg-white p-2 rounded-xl border border-slate-200">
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
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-slate-800 hover:bg-slate-900 transition cursor-pointer shadow-xs"
                >
                  تأكيد واسترجاع البيانات الآن
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      </>)}

      {/* SECTION 3: SYSTEM PREFERENCES & FUEL SETTINGS */}
      {settingsTab === 'ops' && (<>
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
        <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">إعدادات التشغيل العامة</h2>
                      </div>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Fuel Price Setting */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
            <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
              <span>سعر لتر السولار الافتراضي (جنيه)</span>
            </label>
                        <div className="flex items-center gap-2 max-w-xs">
              <input
                type="number"
                step="0.5"
                min="0"
                value={fuelPrice}
                onChange={(e) => handleSaveFuelPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:ring-2 focus:border-slate-300/30 focus:border-slate-300 outline-hidden font-bold"
              />
              <span className="text-xs font-bold text-slate-600 shrink-0">ج.م / لتر</span>
              {fuelSavedFeedback && (
                <span className="text-xs font-bold text-slate-600 shrink-0 animate-in fade-in">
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
                      </div>
        </div>
      </div>
      </>)}

      {/* SECTION 4: DANGER ZONE (RESET & WIPE ALL DATA) */}
      {settingsTab === 'danger' && isAdmin && (<>
      <div className="bg-slate-50/60 rounded-2xl border border-slate-200/90 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/60">
          <div className="flex items-start gap-3">
            <div>
              <h2 className="text-base font-black text-rose-950 flex items-center gap-2">
                مسح وتصفير البيانات القديمة بالكامل
                <span className="text-2xs px-2 py-0.5 rounded-md bg-slate-50 text-slate-500 font-bold border border-slate-200">
                  إعادة ضبط المصنع
                </span>
              </h2>
              <p className="text-xs text-slate-800 mt-1 leading-relaxed">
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
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-slate-900 active:bg-slate-900 transition cursor-pointer shadow-xs shrink-0 self-start sm:self-center flex items-center gap-2"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>مسح وتصفير البيانات القديمة</span>
          </button>
        </div>


        {clearFeedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 animate-in fade-in ${
              clearFeedback.success
                ? 'bg-slate-50 border-slate-200 text-emerald-900'
                : 'bg-slate-100 border-slate-300 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-slate-600 shrink-0" />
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
      </>)}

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
            className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-sm border border-slate-200 transform transition-all animate-in zoom-in-95 duration-200 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-150">
              <div className="flex items-center gap-2 text-slate-600">
                <Trash2 className="w-5 h-5" />
                <h3 className="text-base font-bold text-slate-900">تأكيد مسح البيانات القديمة</h3>
              </div>
              <button
                type="button"
                onClick={() => !isClearing && setShowClearModal(false)}
                disabled={isClearing}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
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
                    
                    {wipeMode === 'section' && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200 space-y-2.5 animate-in fade-in">
                        <label className="block text-2xs font-bold text-slate-700">
                          اختر السكشن المراد تفريغ ومسح بياناته:
                        </label>
                        <select
                          value={selectedWipeSection}
                          onChange={(e) => setSelectedWipeSection(e.target.value)}
                          className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-slate-600"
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
                <label className="flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition bg-slate-50/50 hover:bg-slate-100/30 border-slate-200 has-checked:border-slate-200 has-checked:bg-slate-50/40">
                  <input
                    type="radio"
                    name="wipeMode"
                    value="all"
                    checked={wipeMode === 'all'}
                    onChange={() => setWipeMode('all')}
                    className="mt-0.5 text-slate-600 focus:ring-rose-500"
                  />
                  <div>
                    <span className="font-black text-slate-900 block text-xs">
                      مسح شامل وكامل للموقع كله (الذاكرة المحلية + قاعدة بيانات Supabase السحابية)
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
                className="px-5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-900 active:bg-slate-900 rounded-xl transition cursor-pointer shadow-xs flex items-center gap-2 disabled:opacity-50"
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
