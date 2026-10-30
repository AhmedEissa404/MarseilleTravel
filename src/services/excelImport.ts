import * as XLSX from 'xlsx';
import {
  createOperation,
  createDriver,
  createVehicle,
  createUniversity,
  createInvoice,
  getDrivers,
  getVehicles,
  getUniversities,
} from './database';
import { getTodayString } from '../utils/arabic';

export interface ImportSummary {
  successCount: number;
  errorCount: number;
  errors: string[];
}

/**
 * Downloads a pre-formatted Excel template for easy bulk entry
 */
export function downloadExcelTemplate(type: 'operations' | 'drivers' | 'invoices') {
  let headers: string[] = [];
  let sampleData: Record<string, string | number>[] = [];
  let fileName = '';

  if (type === 'operations') {
    fileName = 'نموذج_استيراد_التشغيل_Marsilia.xlsx';
    headers = [
      'التاريخ',
      'نوع التشغيل',
      'اسم السائق',
      'رقم السيارة أو اسمها',
      'اسم الجامعة أو العميل',
      'البيان والتفاصيل',
      'سعر التشغيلة',
      'قبض السائق',
      'الكارتة',
      'ملاحظات',
    ];
    sampleData = [
      {
        'التاريخ': getTodayString(),
        'نوع التشغيل': 'جامعة',
        'اسم السائق': 'محمد علي',
        'رقم السيارة أو اسمها': 'س ر ب 1234',
        'اسم الجامعة أو العميل': 'جامعة المستقبل',
        'البيان والتفاصيل': 'خط تجمع أول - صباحي ومسائي',
        'سعر التشغيلة': 2500,
        'قبض السائق': 600,
        'الكارتة': 50,
        'ملاحظات': 'انتظام تام',
      },
      {
        'التاريخ': getTodayString(),
        'نوع التشغيل': 'رحلة',
        'اسم السائق': 'محمد علي',
        'رقم السيارة أو اسمها': 'س ر ب 1234',
        'اسم الجامعة أو العميل': 'رحلة خاصة العين السخنة',
        'البيان والتفاصيل': 'تحرك 7 صباحاً من مدينة نصر',
        'سعر التشغيلة': 4000,
        'قبض السائق': 900,
        'الكارتة': 100,
        'ملاحظات': 'تم استلام المبلغ نقداً',
      },
    ];
  } else if (type === 'drivers') {
    fileName = 'نموذج_استيراد_السائقين_Marsilia.xlsx';
    sampleData = [
      {
        'اسم السائق': 'أحمد إبراهيم',
        'رقم الهاتف': '01012345678',
        'ملاحظات': 'رخصة درجة ثانية سارية',
      },
      {
        'اسم السائق': 'محمود فؤاد',
        'رقم الهاتف': '01123456789',
        'ملاحظات': 'سائق ميني باص',
      },
    ];
  } else if (type === 'invoices') {
    fileName = 'نموذج_استيراد_الفواتير_Marsilia.xlsx';
    sampleData = [
      {
        'رقم الفاتورة': 'INV-2026-001',
        'التاريخ': getTodayString(),
        'اسم الجهة': 'جامعة المستقبل',
        'نوع الجهة': 'جامعة',
        'البيان': 'مستحقات خط التجمع لشهر أكتوبر',
        'المبلغ الإجمالي': 45000,
        'المبلغ المحصل': 20000,
        'الحالة': 'جزئية',
        'ملاحظات': 'المتبقي يستحق أول الشهر القادم',
      },
    ];
  }

  const worksheet = XLSX.utils.json_to_sheet(sampleData, { header: headers });
  // Right-to-left worksheet direction
  worksheet['!views'] = [{ rightToLeft: true }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'البيانات');
  XLSX.writeFile(workbook, fileName);
}

/**
 * Parses and bulk imports rows from an Excel or CSV file
 */
export async function importExcelFile(
  file: File,
  targetType: 'operations' | 'drivers' | 'invoices'
): Promise<ImportSummary> {
  const data = await file.arrayBuffer();
  const workbook = XLSX.read(data, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  const rows: any[] = XLSX.utils.sheet_to_json(worksheet);

  const summary: ImportSummary = {
    successCount: 0,
    errorCount: 0,
    errors: [],
  };

  if (!rows || rows.length === 0) {
    summary.errors.push('الملف فارغ أو لا يحتوي على بيانات مقروءة.');
    return summary;
  }

  const existingDrivers = await getDrivers();
  const existingVehicles = await getVehicles();
  const existingUniversities = await getUniversities();

  if (targetType === 'operations') {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNum = i + 2; // excel line number (accounting for 1-based header)
      try {
        const dateStr = String(row['التاريخ'] || row['date'] || getTodayString()).trim();
        const typeRaw = String(row['نوع التشغيل'] || row['نوع'] || 'جامعة').trim();
        const opType: 'university' | 'trip' =
          typeRaw.includes('رحل') || typeRaw.toLowerCase() === 'trip' ? 'trip' : 'university';

        const driverName = String(row['اسم السائق'] || row['driver'] || '').trim();
        const vehiclePlateOrName = String(row['رقم السيارة أو اسمها'] || row['vehicle'] || '').trim();
        const uniOrClient = String(row['اسم الجامعة أو العميل'] || row['client'] || '').trim();
        const desc = String(row['البيان والتفاصيل'] || row['البيان'] || row['description'] || 'تشغيل مستورد').trim();

        const opAmount = Number(row['سعر التشغيلة'] || row['المبلغ'] || row['operation_amount'] || 0);
        const drvAmount = Number(row['قبض السائق'] || row['قبض'] || row['driver_amount'] || 0);
        const toll = Number(row['الكارتة'] || row['كارتة'] || row['toll_amount'] || 0);
        const notes = String(row['ملاحظات'] || row['notes'] || '').trim();

        // Match or resolve driver
        let driverId = '';
        if (driverName) {
          const matchedDriver = existingDrivers.find(
            (d) => d.name.trim().toLowerCase() === driverName.toLowerCase()
          );
          if (matchedDriver) {
            driverId = matchedDriver.id;
          } else {
            const newDriver = await createDriver({ name: driverName, phone: '' });
            existingDrivers.push(newDriver);
            driverId = newDriver.id;
          }
        }

        // Match or resolve vehicle
        let vehicleId = '';
        if (vehiclePlateOrName) {
          const matchedVehicle = existingVehicles.find(
            (v) =>
              v.name.trim().toLowerCase() === vehiclePlateOrName.toLowerCase() ||
              v.plate_number.trim().toLowerCase() === vehiclePlateOrName.toLowerCase()
          );
          if (matchedVehicle) {
            vehicleId = matchedVehicle.id;
          } else {
            const newVehicle = await createVehicle({
              name: vehiclePlateOrName,
              plate_number: vehiclePlateOrName,
              driver_id: driverId,
            });
            existingVehicles.push(newVehicle);
            vehicleId = newVehicle.id;
          }
        }

        // Match or resolve university (if applicable)
        let universityId: string | undefined = undefined;
        if (opType === 'university' && uniOrClient) {
          const matchedUni = existingUniversities.find(
            (u) => u.name.trim().toLowerCase() === uniOrClient.toLowerCase()
          );
          if (matchedUni) {
            universityId = matchedUni.id;
          } else {
            const newUni = await createUniversity({ name: uniOrClient });
            existingUniversities.push(newUni);
            universityId = newUni.id;
          }
        }

        await createOperation({
          date: dateStr,
          driver_id: driverId,
          vehicle_id: vehicleId,
          university_id: universityId,
          operation_type: opType,
          description: desc || (opType === 'university' ? uniOrClient : `رحلة ${uniOrClient}`),
          operation_amount: opAmount,
          driver_amount: drvAmount,
          toll_amount: toll,
          notes: notes,
        });

        summary.successCount++;
      } catch (err: any) {
        summary.errorCount++;
        summary.errors.push(`خطأ في السطر ${rowNum}: ${err.message || 'بيانات غير صالحة'}`);
      }
    }
  } else if (targetType === 'drivers') {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNum = i + 2;
      try {
        const name = String(row['اسم السائق'] || row['الاسم'] || row['name'] || '').trim();
        const phone = String(row['رقم الهاتف'] || row['الهاتف'] || row['phone'] || '').trim();
        const notes = String(row['ملاحظات'] || row['notes'] || '').trim();

        if (!name) {
          summary.errorCount++;
          summary.errors.push(`السطر ${rowNum}: اسم السائق مطلوب`);
          continue;
        }

        await createDriver({ name, phone, notes });
        summary.successCount++;
      } catch (err: any) {
        summary.errorCount++;
        summary.errors.push(`خطأ في السطر ${rowNum}: ${err.message || 'خطأ غير معروف'}`);
      }
    }
  } else if (targetType === 'invoices') {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNum = i + 2;
      try {
        const invNum = String(row['رقم الفاتورة'] || row['invoice_number'] || '').trim();
        const dateStr = String(row['التاريخ'] || row['date'] || getTodayString()).trim();
        const clientName = String(row['اسم الجهة'] || row['client_name'] || '').trim();
        const clientTypeRaw = String(row['نوع الجهة'] || row['client_type'] || 'جامعة').trim();
        const desc = String(row['البيان'] || row['description'] || 'فاتورة مستوردة').trim();
        const total = Number(row['المبلغ الإجمالي'] || row['المبلغ'] || row['total_amount'] || 0);
        const paid = Number(row['المبلغ المحصل'] || row['paid_amount'] || 0);
        const statusRaw = String(row['الحالة'] || row['status'] || 'غير مدفوعة').trim();
        const notes = String(row['ملاحظات'] || row['notes'] || '').trim();

        const clientType: 'university' | 'trip' | 'other' = clientTypeRaw.includes('رحل')
          ? 'trip'
          : clientTypeRaw.includes('جامع')
          ? 'university'
          : 'other';

        let status: 'غير مدفوعة' | 'مدفوعة' | 'paid' | 'partial' | 'unpaid' = 'unpaid';
        if (statusRaw.includes('مدفوع') || statusRaw === 'paid') {
          status = 'paid';
        } else if (statusRaw.includes('جزئي') || statusRaw === 'partial') {
          status = 'partial';
        }

        await createInvoice({
          invoice_number: invNum,
          date: dateStr,
          client_name: clientName,
          client_type: clientType,
          description: desc,
          amount: total,
          total_amount: total,
          paid_amount: paid,
          remaining_amount: total - paid,
          status: status,
          notes: notes,
        });

        summary.successCount++;
      } catch (err: any) {
        summary.errorCount++;
        summary.errors.push(`خطأ في السطر ${rowNum}: ${err.message || 'خطأ غير معروف'}`);
      }
    }
  }

  return summary;
}
