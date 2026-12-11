import { BackupDateFilter, getFullLocalBackup } from './database';
import { supabase, isSupabaseConfigured } from './supabase';

export interface DriveFolderItem {
  id: string;
  name: string;
  webViewLink?: string;
  createdTime?: string;
}

export interface ArchiveResult {
  success: boolean;
  folderId: string;
  folderName: string;
  folderUrl?: string;
  filesCount: number;
  totalRecords: number;
  error?: string;
}

const ROOT_FOLDER_NAME = 'Marsilia_Travel_Archives';

/**
 * Searches or creates a folder in Google Drive.
 */
export async function getOrCreateFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<string> {
  const queryParts = [
    `name = '${folderName}'`,
    `mimeType = 'application/vnd.google-apps.folder'`,
    `trashed = false`,
  ];
  if (parentId) {
    queryParts.push(`'${parentId}' in parents`);
  }

  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    queryParts.join(' and ')
  )}&fields=files(id, name, webViewLink)&spaces=drive`;

  const searchRes = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!searchRes.ok) {
    console.error('[Drive] request failed:', searchRes.status);
    throw new Error('فشل البحث في Google Drive. اتأكد من تسجيل دخول Google وحاول تاني.');
  }

  const searchData = await searchRes.json();
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  // Create new folder
  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      parents: parentId ? [parentId] : undefined,
    }),
  });

  if (!createRes.ok) {
    console.error('[Drive] request failed:', createRes.status);
    throw new Error('فشل إنشاء المجلد في Google Drive. اتأكد من تسجيل دخول Google وحاول تاني.');
  }

  const newFolder = await createRes.json();
  return newFolder.id;
}

/**
 * Uploads a JSON file to a specific folder in Google Drive.
 */
export async function uploadJsonFileToFolder(
  accessToken: string,
  fileName: string,
  data: any,
  parentFolderId: string
): Promise<{ id: string; name: string }> {
  // Check if file already exists in folder to update or replace
  const checkUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    `name = '${fileName}' and '${parentFolderId}' in parents and trashed = false`
  )}&fields=files(id, name)&spaces=drive`;

  const checkRes = await fetch(checkUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  let existingFileId: string | null = null;
  if (checkRes.ok) {
    const checkData = await checkRes.json();
    if (checkData.files && checkData.files.length > 0) {
      existingFileId = checkData.files[0].id;
    }
  }

  const jsonContent = JSON.stringify(data, null, 2);
  const boundary = '-------314159265358979323846';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    parents: existingFileId ? undefined : [parentFolderId],
  };

  const multipartRequestBody =
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    delimiter +
    'Content-Type: application/json\r\n\r\n' +
    jsonContent +
    closeDelimiter;

  const endpoint = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`;

  const uploadRes = await fetch(endpoint, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartRequestBody,
  });

  if (!uploadRes.ok) {
    console.error('[Drive] request failed:', uploadRes.status);
    throw new Error('فشل رفع الملف. اتأكد من تسجيل دخول Google وحاول تاني.');
  }

  const result = await uploadRes.json();
  return { id: result.id, name: fileName };
}

/**
 * Creates or updates a full monthly archive folder on Google Drive
 * with all system tables categorized.
 */
export async function archiveMonthToGoogleDrive(
  accessToken: string,
  monthStr: string // Format: 'YYYY-MM'
): Promise<ArchiveResult> {
  const parts = monthStr.split('-');
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);

  // Month date range
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  const filter: BackupDateFilter = {
    startDate,
    endDate,
    periodLabel: monthStr,
  };

  // 1. Get filtered backup data
  const backup = getFullLocalBackup(filter);

  // 2. Ensure root folder "Marsilia_Travel_Archives"
  const rootId = await getOrCreateFolder(accessToken, ROOT_FOLDER_NAME);

  // 3. Ensure month folder e.g. "أرشيف_شهر_2026-09"
  const monthFolderName = `أرشيف_${monthStr}`;
  const monthFolderId = await getOrCreateFolder(accessToken, monthFolderName, rootId);

  // 4. Upload individual structured files for clean folder organization
  const filesToUpload = [
    {
      name: `marsilia_full_backup_${monthStr}.json`,
      content: backup,
    },
    {
      name: `عمليات_المحفظة_${monthStr}.json`,
      content: {
        month: monthStr,
        count: backup.counts.walletTransactions,
        transactions: backup.data.walletTransactions,
      },
    },
    {
      name: `الرحلات_والمشاوير_${monthStr}.json`,
      content: {
        month: monthStr,
        count: backup.counts.operations,
        operations: backup.data.operations,
      },
    },
    {
      name: `مصاريف_السائقين_${monthStr}.json`,
      content: {
        month: monthStr,
        count: backup.counts.driverExpenses,
        expenses: backup.data.driverExpenses,
      },
    },
    {
      name: `سجلات_الصيانة_${monthStr}.json`,
      content: {
        month: monthStr,
        count: backup.counts.maintenance,
        records: backup.data.maintenance,
      },
    },
    {
      name: `الفنادق_وتفويل_الجاز_${monthStr}.json`,
      content: {
        month: monthStr,
        hotelWorkCount: backup.counts.hotelWork,
        hotelFuelCount: backup.counts.hotelFuel,
        hotelVehicleExpensesCount: backup.counts.hotelVehicleExpenses,
        hotelWork: backup.data.hotelWork,
        hotelFuel: backup.data.hotelFuel,
        hotelVehicleExpenses: backup.data.hotelVehicleExpenses,
      },
    },
    {
      name: `مصاريف_وطلبات_سيارات_الفنادق_${monthStr}.json`,
      content: {
        month: monthStr,
        count: backup.counts.hotelVehicleExpenses,
        expenses: backup.data.hotelVehicleExpenses,
      },
    },
    {
      name: `حساب_البنزينة_والمدفوعات_${monthStr}.json`,
      content: {
        month: monthStr,
        settings: backup.settings,
        paymentsCount: backup.counts.fuelStationPayments || 0,
        oilEntriesCount: backup.counts.fuelStationOil || 0,
        payments: backup.data.fuelStationPayments || [],
        oilEntries: backup.data.fuelStationOil || [],
      },
    },
    {
      name: `ملخص_تشغيل_السيارات_والشراكة_${monthStr}.json`,
      content: {
        appName: 'Marseille Travel',
        period: monthStr,
        archivedAt: new Date().toISOString(),
        settings: backup.settings,
        vehicles: backup.data.vehicles,
        totalOperations: backup.counts.operations,
        totalMaintenance: backup.counts.maintenance,
      },
    },
    {
      name: `ملخص_إحصائيات_الشهر_${monthStr}.json`,
      content: {
        appName: 'Marseille Travel',
        period: monthStr,
        archivedAt: new Date().toISOString(),
        totalRecords: backup.totalRecords,
        counts: backup.counts,
      },
    },
  ];

  for (const item of filesToUpload) {
    await uploadJsonFileToFolder(accessToken, item.name, item.content, monthFolderId);
  }

  // Get webViewLink for the folder
  let folderUrl = `https://drive.google.com/drive/folders/${monthFolderId}`;
  try {
    const metaRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${monthFolderId}?fields=webViewLink`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (metaRes.ok) {
      const meta = await metaRes.json();
      if (meta.webViewLink) folderUrl = meta.webViewLink;
    }
  } catch {
    // ignore
  }

  // Record this archived month in localStorage
  try {
    const key = 'marsilia_gdrive_archived_months';
    const archived: string[] = JSON.parse(localStorage.getItem(key) || '[]');
    if (!archived.includes(monthStr)) {
      archived.push(monthStr);
      localStorage.setItem(key, JSON.stringify(archived));
    }
  } catch {
    // ignore
  }

  return {
    success: true,
    folderId: monthFolderId,
    folderName: monthFolderName,
    folderUrl,
    filesCount: filesToUpload.length,
    totalRecords: backup.totalRecords,
  };
}

/**
 * Lists archived monthly folders inside Marsilia_Travel_Archives on Google Drive.
 */
export async function listGoogleDriveMonthlyFolders(
  accessToken: string
): Promise<DriveFolderItem[]> {
  try {
    // Find root folder first
    const rootSearchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      `name = '${ROOT_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    )}&fields=files(id)&spaces=drive`;

    const rootRes = await fetch(rootSearchUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!rootRes.ok) return [];

    const rootData = await rootRes.json();
    if (!rootData.files || rootData.files.length === 0) return [];

    const rootId = rootData.files[0].id;

    // Search children folders
    const childrenUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      `'${rootId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    )}&fields=files(id, name, webViewLink, createdTime)&orderBy=name desc&spaces=drive`;

    const childrenRes = await fetch(childrenUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!childrenRes.ok) return [];

    const childrenData = await childrenRes.json();
    return childrenData.files || [];
  } catch (err) {
    console.error('Failed to list Google Drive folders:', err);
    return [];
  }
}

/**
 * Performs daily sync for the current month to Google Drive.
 * Overwrites files in place without duplication, and logs to Supabase if configured.
 */
export async function syncCurrentMonthDailyToGoogleDrive(
  accessToken: string
): Promise<ArchiveResult> {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const currentMonthStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  const result = await archiveMonthToGoogleDrive(accessToken, currentMonthStr);

  if (result.success) {
    const timeStr = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    localStorage.setItem('marsilia_gdrive_last_daily_sync_date', todayStr);
    localStorage.setItem('marsilia_gdrive_last_daily_sync_time', timeStr);
    localStorage.setItem('marsilia_gdrive_last_daily_sync_ts', String(now.getTime()));

    // Log to Supabase sync_logs table if configured
    if (isSupabaseConfigured() && supabase) {
      try {
        await supabase.from('sync_logs').insert([
          {
            id: `sync_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            sync_type: 'google_drive_daily',
            target_folder: result.folderName,
            month: currentMonthStr,
            total_records: result.totalRecords,
            status: 'success',
            details: {
              filesCount: result.filesCount,
              folderId: result.folderId,
              syncedAt: now.toISOString(),
            },
          },
        ]);
      } catch (logErr) {
        console.warn('Could not record sync log in Supabase:', logErr);
      }
    }
  }

  return result;
}

/**
 * Checks if daily sync is needed (e.g. today has not synced yet or > 24 hours passed).
 */
export function isDailySyncDue(): boolean {
  try {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const lastDate = localStorage.getItem('marsilia_gdrive_last_daily_sync_date');
    if (!lastDate || lastDate !== todayStr) {
      return true;
    }
    const lastTs = Number(localStorage.getItem('marsilia_gdrive_last_daily_sync_ts') || '0');
    if (Date.now() - lastTs >= 24 * 60 * 60 * 1000) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Returns human-readable info about the last daily sync.
 */
export function getLastDailySyncInfo(): {
  syncedToday: boolean;
  lastDate: string | null;
  lastTime: string | null;
} {
  try {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const lastDate = localStorage.getItem('marsilia_gdrive_last_daily_sync_date');
    const lastTime = localStorage.getItem('marsilia_gdrive_last_daily_sync_time');
    return {
      syncedToday: lastDate === todayStr,
      lastDate,
      lastTime,
    };
  } catch {
    return { syncedToday: false, lastDate: null, lastTime: null };
  }
}

