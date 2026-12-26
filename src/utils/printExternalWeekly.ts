import {
  ExternalWeeklyData,
  ExternalOwnerSummary,
  DayDefinition,
  DynamicCar,
  DynamicExternalWeeklyData,
  ConsolidatedWeeklySummary,
  ConsolidatedContractorSummary,
} from '../types/externalWeeklySettlement';
import { printOfficialReport, buildOfficialPrintHtml, SummaryCard, TableConfig } from './printReport';
import { toArabicDigits, formatDateArabic, getTodayString, formatCurrency } from '../utils/arabic';
import {
  getMarsiliaCarsFromData,
  calculateMarsiliaMatrixSummary,
  INITIAL_MARSEILLE_FLEET_CARS,
} from '../services/dynamicExternalWeeklyService';
import { toNumber } from './numbers';
import { escapeHtml } from './html';

/**
 * Builds the detailed table configuration for an individual contractor
 */
export function buildContractorTableConfig(
  owner: ExternalOwnerSummary,
  data: ExternalWeeklyData
): TableConfig {
  const dailyRows: any[] = [];
  data.days.forEach((d) => {
    const count = owner.dailyCounts[d.key] || 0;
    const cost = owner.dailyAmounts[d.key] || 0;
    if (count > 0 || cost > 0) {
      const bd = data.dailyBreakdowns.find((b) => b.dayKey === d.key);
      const dayCars = bd ? bd.cars.filter((c) => c.ownerName === owner.ownerName) : [];
      const linesStr = Array.from(new Set(dayCars.map((c) => c.lineName))).join('، ');
      const carsStr = Array.from(new Set(dayCars.map((c) => c.carName))).join('، ');

      dailyRows.push({
        fullDate: d.fullDate || `${d.dayName} ${d.dateLabel}`,
        lines: linesStr || owner.lines.join('، ') || 'تشغيل عام',
        cars: carsStr || (owner.vehicles.length > 0 ? owner.vehicles.join('، ') : 'سيارة صاحب العربية'),
        count,
        rate: owner.ratePerDay,
        cost,
      });
    }
  });

  return {
    title: `كشف حساب اسبوعي لـ: ${owner.ownerName}  |  عدد السيارات: ${toArabicDigits(owner.totalCars)} سيارة  |  سعر اليوم: ${toArabicDigits(owner.ratePerDay.toLocaleString('ar-EG'))} ج.م  |  الإجمالي: ${toArabicDigits(owner.totalAmount.toLocaleString('ar-EG'))} ج.م`,
    preserveOrder: true,
    columns: [
      { header: 'م', width: '32px', align: 'center' as const, render: (_: any, i: number) => toArabicDigits(i + 1) },
      { header: 'اليوم / التاريخ', width: '120px', align: 'right' as const, render: (r: any) => `<strong>${escapeHtml(r.fullDate)}</strong>` },
      { header: 'الخط', align: 'right' as const, render: (r: any) => r.lines },
      { header: 'اسم السيارة', align: 'right' as const, render: (r: any) => r.cars },
      { header: 'عدد السيارات', width: '75px', align: 'center' as const, render: (r: any) => `<strong>${toArabicDigits(r.count)}</strong>` },
      { header: 'سعر اليوم', width: '85px', align: 'center' as const, render: (r: any) => `${toArabicDigits(r.rate.toLocaleString('ar-EG'))} ج.م` },
      {
        header: 'الإجمالي',
        width: '105px',
        align: 'center' as const,
        render: (r: any) => `<strong style="color: #000000; font-size: 11px; font-weight: 800;">${toArabicDigits(r.cost.toLocaleString('ar-EG'))} ج.م</strong>`,
      },
    ],
    rows: dailyRows,
    footerCells: [
      { colSpan: 4, content: `إجمالي حساب (${escapeHtml(owner.ownerName)})`, align: 'right' as const },
      { content: `${toArabicDigits(owner.totalCars)} سيارة`, align: 'center' as const },
      { content: '-', align: 'center' as const },
      { content: `${toArabicDigits(owner.totalAmount.toLocaleString('ar-EG'))} ج.م`, align: 'center' as const },
    ],
  };
}

/**
 * Renders individual cards directly below the external cars table showing how much each contractor is owed.
 * Redesigned to match the dashboard cards before print (3 across grid, unified Arabic digits, borders and clean rows).
 */
export function renderContractorCardsHtml(owners: ExternalOwnerSummary[]): string {
  if (!owners || owners.length === 0) return '';
  // Ensure Marseille cars are never included in contractor individual cards
  const validOwners = owners.filter(
    (o) => !o.isMarsilia && !(o.ownerName || '').includes('مارسيليا') && !(o.ownerName || '').includes('مرسيليا')
  );
  if (validOwners.length === 0) return '';

  return `
    <div class="contractors-cards-wrapper" style="margin-top: 10px; margin-bottom: 8px; page-break-inside: auto !important; break-inside: auto !important;">
      <div style="font-size: 11px; font-weight: 800; color: #0f172a; margin-bottom: 7px; padding-right: 6px; border-right: 3px solid #0f172a;">
       إجمالي حساب كل شخص (${toArabicDigits(validOwners.length)})
      </div>
      <div class="contractors-cards-grid" style="display: flex; flex-wrap: wrap; gap: 6px; align-items: stretch; width: 100%;">
        ${validOwners
          .map((o) => {
            const daysCount =
              (o.totalDays ??
                Object.values(o.dailyCounts || {}).reduce((sum, c) => sum + (c > 0 ? 1 : 0), 0)) ||
              1;
            return `
          <div class="contractor-card-item" style="flex: 0 0 calc(33.333% - 4.5px); width: calc(33.333% - 4.5px); max-width: calc(33.333% - 4.5px); box-sizing: border-box; background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 6px 8px; text-align: right; display: flex; flex-direction: column; justify-content: space-between; page-break-inside: avoid !important; break-inside: avoid !important; break-inside: avoid-page !important;">
            <div>
              <div style="font-weight: 800; font-size: 10.5px; color: #0f172a; border-bottom: 1px solid #e2e8f0; padding-bottom: 3px; margin-bottom: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${escapeHtml(o.ownerName)}
              </div>
              <div style="display: flex; flex-direction: column; gap: 2px; font-size: 9px; color: #475569;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                  <span>السيارات:</span>
                  <strong style="color: #0f172a; font-weight: 800;">${toArabicDigits(o.totalCars)} سيارة</strong>
                </div>
                <div style="display: flex; justify-content: space-between; align-items: center;">
                  <span>الأيام:</span>
                  <strong style="color: #0f172a; font-weight: 800;">${toArabicDigits(daysCount)} أيام</strong>
                </div>
                <div style="display: flex; justify-content: space-between; align-items: center;">
                  <span>سعر اليوم:</span>
                  <strong style="color: #0f172a; font-weight: 800;">${toArabicDigits(o.ratePerDay.toLocaleString('ar-EG'))} ج.م</strong>
                </div>
              </div>
            </div>
            <div style="border-top: 1.5px solid #0f172a; padding-top: 3px; margin-top: 5px; display: flex; justify-content: space-between; align-items: center;">
              <span style="font-size: 9.5px; font-weight: 800; color: #475569;">الإجمالي:</span>
              <strong style="color: #0f172a; font-size: 11.5px; font-weight: 900;">${toArabicDigits(o.totalAmount.toLocaleString('ar-EG'))} ج.م</strong>
            </div>
          </div>
        `;
          })
          .join('')}
      </div>
    </div>
  `;
}

/**
 * Renders all individual contractor tables as stacked horizontal rectangular cards
 * flowing naturally over pages with page-break-inside: avoid.
 * Unifies all numbers to Arabic digits and shows total per contractor.
 */
export function renderAllContractors2x2Html(data: ExternalWeeklyData): string {
  const owners = data.externalOwners;

  return `
    <div class="contractors-stacked-container" style="display: flex; flex-direction: column; gap: 10px; width: 100%;">
      ${owners
        .map((owner, idx) => {
          const overallIdx = idx + 1;
          const dailyRows: string[] = [];
          let rowCounter = 1;

          data.days.forEach((d) => {
            const count = owner.dailyCounts[d.key] || 0;
            const cost = owner.dailyAmounts[d.key] || 0;
            if (count > 0 || cost > 0) {
              const bd = data.dailyBreakdowns.find((b) => b.dayKey === d.key);
              const dayCars = bd ? bd.cars.filter((c) => c.ownerName === owner.ownerName) : [];
              const carsStr =
                Array.from(new Set(dayCars.map((c) => c.carName))).join('، ') ||
                (owner.vehicles.length > 0 ? owner.vehicles.join('، ') : 'سيارة صاحب العربية');

              dailyRows.push(`
                <tr style="border-bottom: 1px solid #cbd5e1;">
                  <td style="border: 1px solid #cbd5e1; padding: 3.5px 5px; text-align: center; color: #000000; font-weight: 700; font-size: 9.5px;">${toArabicDigits(rowCounter++)}</td>
                  <td style="border: 1px solid #cbd5e1; padding: 3.5px 8px; text-align: right; font-weight: 800; color: #000000; font-size: 10px;">${escapeHtml(d.fullDate || `${d.dayName} ${d.dateLabel}`)}</td>
                  <td style="border: 1px solid #cbd5e1; padding: 3.5px 8px; text-align: right; color: #000000; font-weight: 600; font-size: 9.5px;">${escapeHtml(carsStr)}</td>
                  <td style="border: 1px solid #cbd5e1; padding: 3.5px 6px; text-align: center; font-weight: 800; color: #000000; font-size: 10px;">${toArabicDigits(count)}</td>
                  <td style="border: 1px solid #cbd5e1; padding: 3.5px 6px; text-align: center; font-weight: 800; color: #000000; font-size: 10px;">${toArabicDigits(owner.ratePerDay.toLocaleString('ar-EG'))} ج.م</td>
                  <td style="border: 1px solid #cbd5e1; padding: 3.5px 8px; text-align: center; font-weight: 900; color: #000000; font-size: 10.5px;">${toArabicDigits(cost.toLocaleString('ar-EG'))} ج.م</td>
                </tr>
              `);
            }
          });

          return `
            <div class="contractor-stacked-card" style="width: 100%; border: 1.5px solid #0f172a; border-radius: 6px; padding: 8px 10px; background: #ffffff; margin-bottom: 10px; page-break-inside: avoid !important; break-inside: avoid !important; box-sizing: border-box;">
              <!-- Header Bar of the Horizontal Rectangle Card -->
              <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 5px; padding: 5px 8px; margin-bottom: 6px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span style="font-weight: 800; font-size: 11px; color: #000000;">${toArabicDigits(overallIdx)}.</span>
                  <strong style="font-size: 12px; color: #000000; font-weight: 800;">كشف حساب: ${escapeHtml(owner.ownerName)}</strong>
                  ${owner.lines && owner.lines.length > 0 ? `<span style="font-size: 9.5px; color: #000000; font-weight: 600; background: #ffffff; border: 1px solid #cbd5e1; padding: 1px 6px; border-radius: 4px;">الخط: ${escapeHtml(owner.lines.join('، '))}</span>` : ''}
                </div>
                <div style="display: flex; align-items: center; gap: 12px; font-size: 10px; color: #000000;">
                  <span><strong>عدد السيارات:</strong> <span style="font-weight: 800; color: #000000;">${toArabicDigits(owner.totalCars)}</span> سيارة</span>
                  <span><strong>سعر اليوم:</strong> <span style="font-weight: 800; color: #000000;">${toArabicDigits(owner.ratePerDay.toLocaleString('ar-EG'))}</span> ج.م</span>
                  <span style="font-size: 11px; font-weight: 900; color: #000000; background: #f1f5f9; border: 1.5px solid #0f172a; padding: 2px 8px; border-radius: 4px;">
                    الإجمالي: ${toArabicDigits(owner.totalAmount.toLocaleString('ar-EG'))} ج.م
                  </span>
                </div>
              </div>

              <!-- Table Inside the Card -->
              <table style="width: 100%; border-collapse: collapse; font-size: 9.5px; border: 1px solid #cbd5e1;">
                <thead>
                  <tr style="background: #f1f5f9; color: #000000; font-weight: 800;">
                    <th style="border: 1px solid #cbd5e1; padding: 4px 5px; width: 28px; text-align: center;">م</th>
                    <th style="border: 1px solid #cbd5e1; padding: 4px 8px; width: 130px; text-align: right;">اليوم / التاريخ</th>
                    <th style="border: 1px solid #cbd5e1; padding: 4px 8px; text-align: right;">السيارة</th>
                    <th style="border: 1px solid #cbd5e1; padding: 4px 6px; width: 75px; text-align: center;">عدد السيارات</th>
                    <th style="border: 1px solid #cbd5e1; padding: 4px 6px; width: 85px; text-align: center;">سعر اليوم</th>
                    <th style="border: 1px solid #cbd5e1; padding: 4px 8px; width: 100px; text-align: center;">المبلغ</th>
                  </tr>
                </thead>
                <tbody>
                  ${dailyRows.join('')}
                </tbody>
                <tfoot>
                  <tr style="background: #f8fafc; font-weight: 800; border-top: 1.5px solid #0f172a; color: #000000;">
                    <td colspan="3" style="border: 1px solid #cbd5e1; padding: 4px 8px; text-align: right; font-size: 9.5px;">إجمالي حساب (${escapeHtml(owner.ownerName)})</td>
                    <td style="border: 1px solid #cbd5e1; padding: 4px; text-align: center; font-size: 10px; font-weight: 800;">${toArabicDigits(owner.totalCars)}</td>
                    <td style="border: 1px solid #cbd5e1; padding: 4px; text-align: center; font-size: 9.5px;">-</td>
                    <td style="border: 1px solid #cbd5e1; padding: 4px; text-align: center; font-size: 10.5px; color: #000000; font-weight: 900;">${toArabicDigits(owner.totalAmount.toLocaleString('ar-EG'))} ج.م</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

/**
 * Prints the Master External Contractors Settlement Report
 * Layout:
 * 1. External Cars Settlement Table
 * 2. Contractor Cards directly underneath External Cars Table
 * 3. Marseille Cars Table alone (day-by-day simple table with car names and daily rates)
 * 4. Operating Expenses Table alone (with date and day name)
 * 5. Meetings Table alone (with date and day name)
 * Pure monochrome, no icons, no repeating footer totals across page breaks.
 */

/**
 * Top meta bar period (Ahmed, 2026-12-21): «الميعاد : الأسبوع من .. إلى ..»,
 * built from the week's own days when available.
 */
export function formatExternalWeekPeriod(
  period?: string,
  days?: { dayName: string; dateLabel?: string }[]
): string {
  if (days && days.length > 0 && days[0].dateLabel && days[days.length - 1].dateLabel) {
    const first = days[0];
    const last = days[days.length - 1];
    return `الأسبوع من ${first.dayName} ${toArabicDigits(first.dateLabel || '')} إلى ${last.dayName} ${toArabicDigits(last.dateLabel || '')}`;
  }
  const clean = (period || '')
    .replace(/^الميعاد\s*:\s*/, '')
    .replace(/^المعاد\s*:\s*/, '')
    .replace(/^الأسبوع\s*:\s*/, '')
    .replace(/^الاسبوع\s*:\s*/, '')
    .replace(/\s+الي\s+/g, ' إلى ')
    .trim();
  if (!clean) return 'الأسبوع الحالي';
  if (clean.startsWith('الأسبوع من')) return clean;
  if (clean.startsWith('من ')) return `الأسبوع ${clean}`;
  const parts = clean.split(/\s+(?:إلى|-|–)\s+/);
  if (parts.length === 2) return `الأسبوع من ${parts[0].trim()} إلى ${parts[1].trim()}`;
  return `الأسبوع من ${clean}`;
}

/**
 * Centered line under «الحساب الأسبوعي للسيارات الخارجية» (Ahmed, 2026-12-24):
 * «من السبت .. إلى الخميس ..» — no «الميعاد» label, not in the meta bar.
 */
export function formatExternalWeekSubtitle(
  period?: string,
  days?: { dayName: string; dateLabel?: string }[]
): string {
  const full = formatExternalWeekPeriod(period, days);
  if (full.startsWith('الأسبوع من ')) return full.replace(/^الأسبوع /, '');
  const first = days?.[0]?.dayName || 'السبت';
  const last = days?.[days.length - 1]?.dayName || 'الخميس';
  return `من ${first} إلى ${last}`;
}

export async function printExternalMasterReport(data: ExternalWeeklyData): Promise<void> {
  const { stats, days } = data;

  // The row's explicit type wins. The text check only covers rows saved before the
  // type was stored, so renaming a row cannot move it to the other table.
  const isMeetingRow = (row: { description?: string; isMeeting?: boolean }) =>
    row.isMeeting !== undefined ? row.isMeeting : /مقابل/.test(row.description || '');

  const grandTotalExternalWithExpenses = (stats.totalExternalAmount || 0) + (stats.totalExpenses || 0);

  const displayPeriod = formatExternalWeekSubtitle(data.period, days);

  const summaryCards: SummaryCard[] = [
    {
      label: 'حساب السيارات الخارجية',
      value: `${toArabicDigits(stats.totalExternalAmount.toLocaleString('ar-EG'))} ج.م`,
      highlight: true,
    },
    {
      label: 'إجمالي عدد السيارات',
      value: `${toArabicDigits(stats.totalExternalCars)} سيارة`,
    },
    {
      label: 'مصاريف ومقابلات',
      value: `${toArabicDigits(stats.totalExpenses.toLocaleString('ar-EG'))} ج.م`,
    },
    {
      label: 'الإجمالي العام',
      value: `${toArabicDigits(grandTotalExternalWithExpenses.toLocaleString('ar-EG'))} ج.م`,
      highlight: true,
    },
  ];

  // Helper for compact formatted day + date label in headers
  const formatDayHeader = (d: DayDefinition) => {
    return `
      <div style="font-size: 8.5px; font-weight: 800; line-height: 1.1;">${escapeHtml(d.dayName)}</div>
      ${d.dateLabel ? `<div style="font-size: 7px; color: #64748b; font-weight: normal; margin-top: 1px; line-height: 1;">${escapeHtml(toArabicDigits(d.dateLabel))}</div>` : ''}
    `;
  };

  // =========================================================================
  // Table 1: كشف حساب وتصفية سيارات الخارج (مطابق تماماً لجدول التسجيل اليومي)
  // الترتيب: م | الاسم | سعر اليوم | عدد السيارات | أيام الأسبوع | الإجمالي (بدون عمود كشف الحساب)
  // =========================================================================
  const externalTableColumns = [
    {
      header: 'م',
      width: '24px',
      align: 'center' as const,
      render: (_: any, i: number) => `<span style="font-size: 9px; color: #475569; font-weight: 700;">${toArabicDigits(i + 1)}</span>`,
    },
    {
      header: 'الاسم',
      width: '135px',
      align: 'right' as const,
      render: (r: ExternalOwnerSummary) => {
        const carsText = (r.vehicles && r.vehicles.length > 0)
          ? r.vehicles.join(' ، ')
          : (r.lines && r.lines.length > 0 ? r.lines.join(' ، ') : '');
        return `
          <strong style="color: #000000; font-size: 10px; display: block; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(r.ownerName)}</strong>
          ${carsText ? `<span style="font-size: 8px; color: #64748b; font-weight: normal; display: block; line-height: 1.1; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(carsText)}</span>` : ''}
        `;
      },
    },
    {
      header: 'سعر اليوم',
      width: '65px',
      align: 'center' as const,
      render: (r: ExternalOwnerSummary) =>
        r.ratePerDay > 0
          ? `<span style="font-size: 9.5px; font-weight: 700; color: #000000;">${toArabicDigits(r.ratePerDay.toLocaleString('ar-EG'))} ج.م</span>`
          : '<span style="color: #cbd5e1;">-</span>',
    },
    {
      header: 'عدد السيارات',
      width: '55px',
      align: 'center' as const,
      render: (r: ExternalOwnerSummary) =>
        `<span style="font-weight: 800; font-size: 10px; color: #000000;">${toArabicDigits(r.totalCars)} <span style="font-size: 8px; font-weight: normal; color: #64748b;">سيارة</span></span>`,
    },
    ...days.map((d) => ({
      header: formatDayHeader(d),
      width: '32px',
      align: 'center' as const,
      render: (r: ExternalOwnerSummary) => {
        const count = r.dailyCounts[d.key] || 0;
        return count > 0
          ? `<span style="font-weight: 700; font-size: 9.5px; color: #000000;">${toArabicDigits(count)}</span>`
          : `<span style="color: #cbd5e1; font-size: 8.5px;">-</span>`;
      },
    })),
    {
      header: 'الإجمالي',
      width: '90px',
      align: 'center' as const,
      render: (r: ExternalOwnerSummary) =>
        r.totalAmount > 0
          ? `<strong style="color: #000000; font-size: 10.5px; font-weight: 900; white-space: nowrap;">${toArabicDigits(r.totalAmount.toLocaleString('ar-EG'))} ج.م</strong>`
          : '<span style="color: #64748b;">-</span>',
    },
  ];

  const externalTableFooters = [
    { colSpan: 2, content: 'إجمالي سيارات الخارج', align: 'right' as const },
    { content: '-', align: 'center' as const },
    { content: `${toArabicDigits(stats.totalExternalCars)} سيارة`, align: 'center' as const },
    ...days.map((d) => {
      const dayTotal = data.externalOwners.reduce((sum, o) => sum + toNumber(o.dailyCounts[d.key]), 0);
      return {
        content: dayTotal > 0 ? `${toArabicDigits(dayTotal)}` : '-',
        align: 'center' as const,
      };
    }),
    { content: `${toArabicDigits(stats.totalExternalAmount.toLocaleString('ar-EG'))} ج.م`, align: 'center' as const },
  ];

  // Table 1 Config with Cards directly underneath on the page (no redundant cars count or grand total)
  const table1Config: TableConfig = {
    title: 'حساب السيارات الخارجية',
    columns: externalTableColumns,
    rows: data.externalOwners,
    footerCells: externalTableFooters,
    // مربعات إجمالي حساب كل شخص متعلقة بطلب أحمد 2026-12-17 — الطباعة الجدول اللي فوق وبعده المصاريف والمقابلات بس
    // afterTableHtml: renderContractorCardsHtml(data.externalOwners),
  };

  // =========================================================================
  // Table 3: جدول مصاريف التشغيل الأسبوعية (يكمل بعد الجدول اللي فوق في نفس الصفحة)
  // تم تصغير عمود المصاريف وتكبير أعمدة الأيام لتكون مرنة ومريحة
  // =========================================================================
  const expenseOnlyRows = data.expenseRows.filter((r) => !isMeetingRow(r));
  const expenseOnlyTotal = expenseOnlyRows.reduce((sum, r) => sum + r.totalAmount, 0);

  const table3Config: TableConfig = {
    title: 'مصاريف التشغيل الأسبوعية',
    columns: [
      { header: 'م', width: '24px', align: 'center' as const, render: (_: any, i: number) => `<span style="font-size: 8.5px;">${toArabicDigits(i + 1)}</span>` },
      {
        header: 'المصاريف',
        width: '135px',
        align: 'right' as const,
        render: (r: any) => `<strong style="color: #000000; font-size: 9.5px; font-weight: 800;">${escapeHtml(r.description)}</strong>`,
      },
      ...days.map((d) => ({
        header: formatDayHeader(d),
        width: '68px',
        align: 'center' as const,
        render: (r: any) => {
          const val = r.dailyAmounts[d.key] || 0;
          return val > 0
            ? `<span style="font-weight: 800; font-size: 9.5px; color: #000000;">${toArabicDigits(val.toLocaleString('ar-EG'))}</span>`
            : `<span style="color: #cbd5e1; font-size: 8.5px;">-</span>`;
        },
      })),
      {
        header: 'الإجمالي',
        width: '85px',
        align: 'center' as const,
        render: (r: any) => `<strong style="color: #000000; font-size: 9.5px; font-weight: 800;">${toArabicDigits(r.totalAmount.toLocaleString('ar-EG'))} ج.م</strong>`,
      },
    ],
    rows: expenseOnlyRows,
    footerCells: [
      { colSpan: 2, content: 'إجمالي مصاريف التشغيل', align: 'right' as const },
      ...days.map((d) => {
        const daySum = expenseOnlyRows.reduce((s, r) => s + toNumber(r.dailyAmounts[d.key]), 0);
        return {
          content: daySum > 0 ? `${toArabicDigits(daySum.toLocaleString('ar-EG'))}` : '-',
          align: 'center' as const,
        };
      }),
      { content: `${toArabicDigits(expenseOnlyTotal.toLocaleString('ar-EG'))} ج.م`, align: 'center' as const },
    ],
  };

  // =========================================================================
  // Table 4: جدول المقابلات الأسبوعية (يكمل بعد المصاريف)
  // تم تصغير عمود المقابلات وتكبير أعمدة الأيام لتكون مرنة ومريحة
  // =========================================================================
  const meetingOnlyRows = data.expenseRows.filter((r) => isMeetingRow(r));
  const meetingOnlyTotal = meetingOnlyRows.reduce((sum, r) => sum + r.totalAmount, 0);

  const table4Config: TableConfig = {
    title: 'المقابلات',
    columns: [
      { header: 'م', width: '24px', align: 'center' as const, render: (_: any, i: number) => `<span style="font-size: 8.5px;">${toArabicDigits(i + 1)}</span>` },
      {
        header: 'المقابلات',
        width: '135px',
        align: 'right' as const,
        render: (r: any) => `<strong style="color: #000000; font-size: 9.5px; font-weight: 800;">${escapeHtml(r.description)}</strong>`,
      },
      ...days.map((d) => ({
        header: formatDayHeader(d),
        width: '68px',
        align: 'center' as const,
        render: (r: any) => {
          const val = r.dailyAmounts[d.key] || 0;
          return val > 0
            ? `<span style="font-weight: 800; font-size: 9.5px; color: #000000;">${toArabicDigits(val.toLocaleString('ar-EG'))}</span>`
            : `<span style="color: #cbd5e1; font-size: 8.5px;">-</span>`;
        },
      })),
      {
        header: 'الإجمالي',
        width: '85px',
        align: 'center' as const,
        render: (r: any) => `<strong style="color: #000000; font-size: 9.5px; font-weight: 800;">${toArabicDigits(r.totalAmount.toLocaleString('ar-EG'))} ج.م</strong>`,
      },
    ],
    rows: meetingOnlyRows,
    // Totals row for the final total column only (Ahmed, 2026-12-21): no
    // per-day totals under the meetings table.
    footerCells: [
      { colSpan: 2 + days.length, content: 'إجمالي المقابلات', align: 'right' as const },
      { content: `${toArabicDigits(meetingOnlyTotal.toLocaleString('ar-EG'))} ج.م`, align: 'center' as const },
    ],
  };

  // Compile final ordered list of tables: flow naturally, overflow to next page only if needed
  const tablesToPrint: TableConfig[] = [table1Config];
  if (expenseOnlyRows.length > 0) {
    tablesToPrint.push(table3Config);
  }
  if (meetingOnlyRows.length > 0) {
    tablesToPrint.push(table4Config);
  }

  // Top header metadata bar: Only period, date, external cars total, expenses, and meetings (NO grand total, NO contractors count, NO cars count)
  const metaItems = [
    { label: 'تشغيل مارسيليا', value: `${toArabicDigits((stats.totalMarsiliaAmount || 0).toLocaleString('ar-EG'))} ج.م` },
    { label: 'السيارات الخارجية', value: `${toArabicDigits(stats.totalExternalAmount.toLocaleString('ar-EG'))} ج.م` },
    { label: 'المصاريف', value: `${toArabicDigits(expenseOnlyTotal.toLocaleString('ar-EG'))} ج.م` },
    { label: 'المقابلات', value: `${toArabicDigits(meetingOnlyTotal.toLocaleString('ar-EG'))} ج.م` },
  ];

  await printOfficialReport({
    title: 'الحساب الأسبوعي للسيارات الخارجية',
    subtitle: displayPeriod,
    metaItems,
    summaryCards: [],
    tables: tablesToPrint,
    customBottomHtml: '',
    customCss: `
      @media print {
        @page {
          margin: 0;
        }
        .meta-bar {
          max-width: 100% !important;
          width: 100% !important;
          display: flex !important;
          justify-content: space-around !important;
          flex-wrap: wrap !important;
          gap: 12px !important;
          padding: 6px 14px !important;
          margin-top: 6px !important;
          margin-bottom: 10px !important;
          background-color: #f8fafc !important;
          border: 1.5px solid #0f172a !important;
          border-radius: 6px !important;
        }
        .meta-bar-item {
          font-size: 10.5px !important;
          font-weight: 700 !important;
          /* Three per row: التاريخ/تشغيل مارسيليا, then
             السيارات الخارجية/المصاريف/المقابلات side by side (Ahmed, 2026-12-21). */
          flex: 1 1 30% !important;
          text-align: center !important;
        }
        .meta-bar-label {
          color: #475569 !important;
          font-weight: 700 !important;
        }
        .meta-bar-value {
          color: #0f172a !important;
          font-weight: 900 !important;
        }
        .table-container {
          margin-bottom: 8px !important;
        }
        .table-section-title {
          font-size: 11px !important;
          margin-bottom: 4px !important;
          padding-right: 5px !important;
        }
        table.report-table {
          width: 100% !important;
          table-layout: fixed !important;
        }
        table.report-table th,
        table.report-table td {
          padding: 3.5px 3px !important;
          font-size: 8.5px !important;
          line-height: 1.15 !important;
        }
        table.report-table th {
          font-size: 8.5px !important;
          font-weight: 800 !important;
        }
        table.report-table tfoot td {
          padding: 3.5px 3px !important;
          font-size: 9px !important;
          font-weight: 900 !important;
        }
        table.report-table tfoot {
          display: table-row-group !important;
          page-break-inside: avoid !important;
          break-inside: avoid !important;
        }
        table.report-table tfoot tr {
          page-break-inside: avoid !important;
          break-inside: avoid !important;
        }
        .contractors-cards-wrapper {
          page-break-inside: auto !important;
          break-inside: auto !important;
          margin-top: 10px !important;
        }
        .contractors-cards-grid {
          display: flex !important;
          flex-wrap: wrap !important;
          gap: 6px !important;
          width: 100% !important;
        }
        .contractor-card-item {
          flex: 0 0 calc(33.333% - 4.5px) !important;
          width: calc(33.333% - 4.5px) !important;
          max-width: calc(33.333% - 4.5px) !important;
          page-break-inside: avoid !important;
          break-inside: avoid !important;
          break-inside: avoid-page !important;
          box-sizing: border-box !important;
        }
      }
    `,
  });
}


export const printPage1MasterWithCardsReport = printExternalMasterReport;

export const printPage2SideBySideContractorsReport = printAllContractorsStackedReport;

/**
 * Renders the dedicated Marseille Fleet Table Report matching the user's operational sheet
 */
/**
 * Renders the dedicated Marseille Fleet Table Report helper
 */
export function renderMarsiliaMatrixHtml(
  cars: DynamicCar[],
  days: DayDefinition[],
  period: string
): string {
  return '';
}

/**
 * Prints the dedicated Marseille Fleet Table Report matching the system's official reports
 * and the exact clean table layout inside the "حساب مارسيليا" tab.
 */
export async function printMarsiliaMatrixReport(
  source: DynamicExternalWeeklyData | ExternalWeeklyData | DynamicCar[],
  providedDays?: DayDefinition[],
  providedPeriod?: string
): Promise<void> {
  let cars: DynamicCar[] = [];
  let days: DayDefinition[] = providedDays || [];
  let period: string = providedPeriod || '';

  if (Array.isArray(source)) {
    cars = source;
  } else if ('owners' in source || 'marsiliaOwners' in source) {
    cars = getMarsiliaCarsFromData(source as DynamicExternalWeeklyData);
    if (!days || days.length === 0) days = (source as any).days || [];
    if (!period) period = (source as any).period || '';
  } else {
    // ExternalWeeklyData fallback
    const sourceData = source as ExternalWeeklyData;
    days = sourceData.days || [];
    period = sourceData.period || '';
    const vehicleDaysMap = new Map<string, Set<string>>();
    (sourceData.dailyBreakdowns || []).forEach((bd) => {
      (bd.cars || []).forEach((c) => {
        if (c.ownerName.includes('مارسيليا') || c.ownerName.includes('مرسيليا')) {
          const carName = c.carName || 'سيارة مارسيليا';
          if (!vehicleDaysMap.has(carName)) {
            vehicleDaysMap.set(carName, new Set());
          }
          vehicleDaysMap.get(carName)!.add(bd.dayKey);
        }
      });
    });

    if (vehicleDaysMap.size > 0) {
      vehicleDaysMap.forEach((activeSet, carName) => {
        cars.push({
          id: `mcar_${carName}`,
          name: carName,
          ratePerDay: sourceData.marsiliaOwner?.ratePerDay || 5500,
          activeDays: Array.from(activeSet),
        });
      });
    } else {
      cars = INITIAL_MARSEILLE_FLEET_CARS;
    }
  }

  if (cars.length === 0) {
    cars = INITIAL_MARSEILLE_FLEET_CARS;
  }

  const summary = calculateMarsiliaMatrixSummary(cars, days);
  const { dailyCounts, dailyAmounts, totalCarDays, grandTotalAmount } = summary;

  // Table 1: ملخص تشغيل أسطول مارسيليا (عدد العربيات + التشغيلة)
  const summaryTableConfig: TableConfig = {
    title: 'ايام التشغيل',
    preserveOrder: true,
    columns: [
      {
        header: '-',
        width: '95px',
        align: 'right' as const,
        render: (r: any) => `<strong>${escapeHtml(r.title)}</strong>`,
      },
      ...days.map((d) => ({
        header: `${escapeHtml(d.dayName)}${d.dateLabel ? `<br><small style="font-size: 8px; color: #64748b;">${escapeHtml(d.dateLabel)}</small>` : ''}`,
        align: 'center' as const,
        render: (r: any) => {
          const val = r[d.key];
          if (r.type === 'count') {
            return val > 0
              ? `<strong style="color: #0f172a; font-size: 11px;">${toArabicDigits(val)}</strong>`
              : '<span style="color: #cbd5e1;">-</span>';
          }
          return val > 0
            ? `<span style="font-weight: 700; color: #0f172a; font-size: 10px;">${Number(val).toLocaleString('ar-EG')}</span>`
            : '<span style="color: #cbd5e1;">-</span>';
        },
      })),
      {
        header: 'الإجمالي',
        width: '14%',
        align: 'center' as const,
        render: (r: any) => {
          if (r.type === 'count') {
            return `<strong style="color: #0f172a; font-size: 11px;">${toArabicDigits(r.total)} تشغيلة</strong>`;
          }
          return `<strong style="color: #047857; font-size: 11px;">${Number(r.total).toLocaleString('ar-EG')} ج.م</strong>`;
        },
      },
    ],
    rows: [
      {
        title: 'عدد العربيات',
        type: 'count',
        ...dailyCounts,
        total: totalCarDays,
      },
      {
        title: 'التشغيلة (ج.م)',
        type: 'amount',
        ...dailyAmounts,
        total: grandTotalAmount,
      },
    ],
  };

  // Table 2: حساب كل عربية في الأسبوع (بنفس لوجيك وأعمدة جدول التاب بنمط بورتريه)
  const carsTableConfig: TableConfig = {
    title: 'حساب كل عربية في الأسبوع',
    preserveOrder: true,
    columns: [
      {
        header: 'م',
        width: '24px',
        align: 'center' as const,
        render: (_: any, i: number) => String(i + 1),
      },
      {
        header: 'العربية',
        align: 'right' as const,
        render: (car: DynamicCar) => {
          const cleanName = car.name.replace(/\s*\(.+?\)\s*/, '').trim() || car.name;
          return `<strong style="font-size: 10px;">${escapeHtml(cleanName)}</strong>`;
        },
      },
      {
        header: 'السواق',
        width: '65px',
        align: 'center' as const,
        render: (car: DynamicCar) => {
          const driver = car.driverName || (car.name.match(/\((.+?)\)/)?.[1] || '-');
          return `<span style="color: #334155; font-weight: 600; font-size: 9.5px;">${escapeHtml(driver)}</span>`;
        },
      },
      {
        header: 'سعر اليوم',
        width: '58px',
        align: 'center' as const,
        render: (car: DynamicCar) => {
          const rate = Number(car.ratePerDay) || 0;
          return rate > 0 ? `<span style="font-weight: 600; font-size: 9.5px;">${rate.toLocaleString('ar-EG')}</span>` : 'أسطول';
        },
      },
      ...days.map((d) => ({
        header: `${escapeHtml(d.dayName)}${d.dateLabel ? `<br><small style="font-size: 7.5px; color: #64748b;">${escapeHtml(d.dateLabel)}</small>` : ''}`,
        width: '28px',
        align: 'center' as const,
        render: (car: DynamicCar) => {
          const note = car.dayNotes?.[d.key];
          if (note) {
            return `<span style="display: inline-block; background-color: #fef3c7; color: #92400e; border: 1px solid #fde68a; border-radius: 3px; padding: 1px 3px; font-weight: 800; font-size: 8px;">${escapeHtml(note)}</span>`;
          }
          if (car.activeDays?.includes(d.key)) {
            return `<span style="color: #15803d; font-weight: 900; font-size: 12px;">✓</span>`;
          }
          return `<span style="color: #cbd5e1; font-size: 9px;">-</span>`;
        },
      })),
      {
        header: 'الأيام',
        width: '38px',
        align: 'center' as const,
        render: (car: DynamicCar) => `<strong style="font-size: 10px; color: #0f172a;">${toArabicDigits(car.activeDays?.length || 0)}</strong>`,
      },
      {
        header: 'الإجمالي',
        width: '65px',
        align: 'left' as const,
        render: (car: DynamicCar) => {
          const totalAmt = (car.activeDays?.length || 0) * (car.ratePerDay || 0);
          return `<strong style="font-size: 9.5px; color: #0f172a;">${totalAmt.toLocaleString('ar-EG')}</strong>`;
        },
      },
    ],
    rows: cars,
    footerCells: [
      { colSpan: 4, content: 'الإجمالي', align: 'right' as const },
      ...days.map((d) => ({
        content: dailyCounts[d.key] > 0 ? toArabicDigits(dailyCounts[d.key]) : '-',
        align: 'center' as const,
      })),
      { content: `${toArabicDigits(totalCarDays)}`, align: 'center' as const },
      { content: `${grandTotalAmount.toLocaleString('ar-EG')} ج.م`, align: 'left' as const },
    ],
  };

  await printOfficialReport({
    title: 'تشغيل مارسيليا',
  
    period,
    metaItems: [
      // { label: 'الأسطول', value: 'أسطول سيارات مارسيليا' },
      { label: 'عدد العربيات ', value: `${toArabicDigits(cars.length)} عربيات` },
      { label: 'عدد التشغيلات', value: `${toArabicDigits(totalCarDays)} تشغيلة` },
      // { label: 'تاريخ الاستخراج', value: formatDateArabic(getTodayString()) },
    ],
    summaryCards: [
      {
        label: 'الإجمالي',
        value: `${grandTotalAmount.toLocaleString('ar-EG')} ج.م`,
        highlight: true,
        centered: true,
      },
      {
        label: 'إجمالي الشغيلات ',
        value: `${toArabicDigits(totalCarDays)} تشغيلة`,
     
        centered: true,
      },
      {
        label: 'عدد العربيات ',
        value: `${toArabicDigits(cars.length)} عربيات`,
     
        centered: true,
      },
    ],
    tables: [summaryTableConfig, carsTableConfig],
    pageOrientation: 'portrait',
    customCss: `
      @media print {
        .report-table th, .report-table td {
          padding: 3.5px 2.5px !important;
          font-size: 9.5px !important;
        }
        .report-table th {
          font-size: 9px !important;
          line-height: 1.2 !important;
        }
      }
    `,
  });
}

export const printMarsiliaFleetReport = printMarsiliaMatrixReport;


/**
 * Prints all individual contractor tables stacked as horizontal rectangular cards
 * with no forced 4-card grid splits, unified Arabic digits, and no duplicate summary boxes.
 */
export async function printAllContractorsStackedReport(data: ExternalWeeklyData): Promise<void> {
  const customContent = renderAllContractors2x2Html(data);

  // Redundant summary boxes removed as requested because they are already in the top metaItems header
  const summaryCards: SummaryCard[] = [];

  const metaItems = [
    { label: 'صحاب العربيات', value: `${toArabicDigits(data.stats.externalOwnersCount)}` },
    { label: 'إجمالي سيارات الخارج', value: `${toArabicDigits(data.stats.totalExternalCars)} سيارة` },
    { label: 'الإجمالي', value: `${toArabicDigits(data.stats.totalExternalAmount.toLocaleString('ar-EG'))} ج.م` },
  ];

  await printOfficialReport({
    title: ' حساب السيارات الخارجية',
    period: formatExternalWeekPeriod(data.period, data.days),
    metaItems,
    summaryCards,
    summaryPosition: 'top',
    tables: [],
    customContent,
    customCss: `
      @media print {
        .contractors-stacked-container {
          display: flex !important;
          flex-direction: column !important;
          gap: 10px !important;
          width: 100% !important;
        }
        .contractor-stacked-card {
          width: 100% !important;
          page-break-inside: avoid !important;
          break-inside: avoid !important;
          margin-bottom: 12px !important;
          display: block !important;
        }
      }
    `,
  });
}

/**
 * Prints an individual statement for a single contractor / external owner
 * so you can give them their dedicated account slip with clean totals!
 */
export async function printContractorIndividualStatement(
  owner: ExternalOwnerSummary,
  data: ExternalWeeklyData
): Promise<void> {
  const summaryCards: SummaryCard[] = [
    {
      label: 'الإجمالي',
      value: `${toArabicDigits(owner.totalAmount.toLocaleString('ar-EG'))} ج.م`,
      highlight: true,
    },
    {
      label: 'عدد السيارات',
      value: `${toArabicDigits(owner.totalCars)} سيارة`,
    },
    {
      label: 'سعر اليوم',
      value: `${toArabicDigits(owner.ratePerDay.toLocaleString('ar-EG'))} ج.م`,
    },
  ];

  const metaItems = [
    { label: 'الاسم', value: owner.ownerName },
    { label: 'عدد السيارات', value: `${toArabicDigits(owner.totalCars)} سيارة` },
    { label: 'سعر اليوم', value: `${toArabicDigits(owner.ratePerDay.toLocaleString('ar-EG'))} ج.م` },
    { label: 'السيارات', value: owner.vehicles && owner.vehicles.length > 0 ? owner.vehicles.join('، ') : 'متعددة' },
  ];

  const tableConfig = buildContractorTableConfig(owner, data);

  await printOfficialReport({
    title: ` حساب سيارة خارجية`,
    subtitle: `صاحب السيارة: ${owner.ownerName}`,
    period: formatExternalWeekPeriod(data.period, data.days),
    metaItems,
    summaryCards,
    summaryPosition: 'top',
    tables: [tableConfig],
  });
}

/**
 * Prints the Contractor Master Summary Table only
 */
export async function printExternalContractorsSummaryReport(data: ExternalWeeklyData): Promise<void> {
  const { stats, days } = data;

  const summaryCards: SummaryCard[] = [
    {
      label: 'إجمالي مستحقات سيارات الخارج',
      value: `${toArabicDigits(stats.totalExternalAmount.toLocaleString('ar-EG'))} ج.م`,
      highlight: true,
      subValue: 'مستحق السداد لأصحاب السيارات',
    },
    {
      label: 'سيارات الخارج (أصحاب السيارات)',
      value: `${toArabicDigits(stats.totalExternalCars)} سيارة`,
      subValue: 'إجمالي السيارات المشغلة',
    },
    {
      label: 'عدد أصحاب السيارات الخارجيين',
      value: `${toArabicDigits(stats.externalOwnersCount)} صاحب سيارة`,
      subValue: 'مسجلين بالكشف',
    },
  ];

  const metaItems = [
    { label: 'نوع الكشف', value: 'كشف حساب سيارات الخارج (أصحاب السيارات)' },
    { label: 'عدد أصحاب السيارات', value: `${toArabicDigits(stats.externalOwnersCount)} صاحب سيارة` },
    { label: 'إجمالي سيارات الخارج', value: `${toArabicDigits(stats.totalExternalCars)} سيارة` },
    { label: 'الإجمالي', value: `${toArabicDigits(stats.totalExternalAmount.toLocaleString('ar-EG'))} ج.م` },
  ];

  const displaySummaryPeriod = formatExternalWeekSubtitle(data.period, days);

  const externalTableColumns = [
    {
      header: 'م',
      width: '24px',
      align: 'center' as const,
      render: (_: any, i: number) => `<span style="font-size: 9px; color: #475569; font-weight: 700;">${toArabicDigits(i + 1)}</span>`,
    },
    {
      header: 'الاسم',
      width: '135px',
      align: 'right' as const,
      render: (r: ExternalOwnerSummary) => {
        const carsText = (r.vehicles && r.vehicles.length > 0)
          ? r.vehicles.join(' ، ')
          : (r.lines && r.lines.length > 0 ? r.lines.join(' ، ') : '');
        return `
          <strong style="color: #000000; font-size: 10px; display: block; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(r.ownerName)}</strong>
          ${carsText ? `<span style="font-size: 8px; color: #64748b; font-weight: normal; display: block; line-height: 1.1; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(carsText)}</span>` : ''}
        `;
      },
    },
    {
      header: 'سعر اليوم',
      width: '65px',
      align: 'center' as const,
      render: (r: ExternalOwnerSummary) =>
        r.ratePerDay > 0
          ? `<span style="font-size: 9.5px; font-weight: 700; color: #000000;">${toArabicDigits(r.ratePerDay.toLocaleString('ar-EG'))} ج.م</span>`
          : '<span style="color: #cbd5e1;">-</span>',
    },
    {
      header: 'عدد السيارات',
      width: '55px',
      align: 'center' as const,
      render: (r: ExternalOwnerSummary) =>
        `<span style="font-weight: 800; font-size: 10px; color: #000000;">${toArabicDigits(r.totalCars)} <span style="font-size: 8px; font-weight: normal; color: #64748b;">سيارة</span></span>`,
    },
    ...days.map((d) => ({
      header: `
        <div style="font-size: 8.5px; font-weight: 800; line-height: 1.1;">${escapeHtml(d.dayName)}</div>
        ${d.dateLabel ? `<div style="font-size: 7px; color: #64748b; font-weight: normal; margin-top: 1px; line-height: 1;">${escapeHtml(toArabicDigits(d.dateLabel))}</div>` : ''}
      `,
      width: '32px',
      align: 'center' as const,
      render: (r: ExternalOwnerSummary) => {
        const count = r.dailyCounts[d.key] || 0;
        return count > 0
          ? `<span style="font-weight: 700; font-size: 9.5px; color: #000000;">${toArabicDigits(count)}</span>`
          : `<span style="color: #cbd5e1; font-size: 8.5px;">-</span>`;
      },
    })),
    {
      header: 'الإجمالي',
      width: '90px',
      align: 'center' as const,
      render: (r: ExternalOwnerSummary) =>
        r.totalAmount > 0
          ? `<strong style="color: #000000; font-size: 10.5px; font-weight: 900; white-space: nowrap;">${toArabicDigits(r.totalAmount.toLocaleString('ar-EG'))} ج.م</strong>`
          : '<span style="color: #64748b;">-</span>',
    },
  ];

  const externalTableFooters = [
    { colSpan: 2, content: 'الإجمالي', align: 'right' as const },
    { content: '-', align: 'center' as const },
    { content: `${toArabicDigits(stats.totalExternalCars)} سيارة`, align: 'center' as const },
    ...days.map((d) => {
      const dayTotal = data.externalOwners.reduce((sum, o) => sum + toNumber(o.dailyCounts[d.key]), 0);
      return {
        content: dayTotal > 0 ? `${toArabicDigits(dayTotal)}` : '-',
        align: 'center' as const,
      };
    }),
    { content: `${toArabicDigits(stats.totalExternalAmount.toLocaleString('ar-EG'))} ج.م`, align: 'center' as const },
  ];

  const tableConfig: TableConfig = {
    title: 'حساب السيارات الخارجية',
    columns: externalTableColumns,
    rows: data.externalOwners,
    footerCells: externalTableFooters,
  };

  await printOfficialReport({
    title: 'الحساب الأسبوعي للسيارات الخارجية',
    subtitle: displaySummaryPeriod,
    metaItems,
    summaryCards,
    summaryPosition: 'top',
    tables: [tableConfig],
    // مربعات إجمالي حساب كل شخص متعلقة بطلب أحمد 2026-12-17
    // customBottomHtml: renderContractorCardsHtml(data.externalOwners),
  });
}

/**
 * Prints the Operating Expenses Report tab only
 */
export async function printExternalExpensesReport(data: ExternalWeeklyData): Promise<void> {
  const { stats, days } = data;

  const summaryCards: SummaryCard[] = [
    {
      label: 'إجمالي مصاريف التشغيل',
      value: `${stats.totalExpenses.toLocaleString('ar-EG')} ج.م`,
      highlight: true,
      subValue: 'كارتات، مشال، وبنود تشغيل يومية',
    },
    {
      label: 'عدد بنود المصاريف',
      value: `${data.expenseRows.length} بند`,
      subValue: 'طوال أيام الأسبوع',
    },
  ];

  const metaItems = [
    { label: 'نوع التقرير', value: 'كشف مصاريف التشغيل الأسبوعية' },
    { label: 'عدد البنود', value: `${data.expenseRows.length} بند` },
    { label: 'إجمالي المصاريف', value: `${stats.totalExpenses.toLocaleString('ar-EG')} ج.م` },
  ];

  const tableConfig: TableConfig = {
    title: 'بيان مصاريف التشغيل والمقابلات الأسبوعية (المقابلات باللون الأحمر)',
    columns: [
      { header: 'م', width: '30px', align: 'center' as const, render: (_: any, i: number) => toArabicDigits(i + 1) },
      {
        header: 'البند / مصاريف / مقابلات',
        width: '17%',
        align: 'right' as const,
        render: (r: any) => {
          const isMeeting = /مقابل/.test(r.description || '');
          if (isMeeting) {
            return `<strong style="color: #dc2626; font-size: 10px;">${escapeHtml(r.description)}</strong>`;
          }
          return `<strong style="color: #1e293b; font-size: 10px;">${escapeHtml(r.description)}</strong>`;
        },
      },
      ...days.map((d) => ({
        header: `${escapeHtml(d.dayName)} ${escapeHtml(d.dateLabel)}`,
        width: '68px',
        align: 'center' as const,
        render: (r: any) => {
          const val = r.dailyAmounts[d.key] || 0;
          const isMeeting = /مقابل/.test(r.description || '');
          return val > 0
            ? `<span style="${isMeeting ? 'color: #dc2626; font-weight: 700;' : ''}">${val.toLocaleString('ar-EG')}</span>`
            : '-';
        },
      })),
      {
        header: 'إجمالي البند',
        align: 'center' as const,
        render: (r: any) => {
          const isMeeting = /مقابل/.test(r.description || '');
          return `<strong style="color: ${isMeeting ? '#dc2626' : '#0f172a'};">${r.totalAmount.toLocaleString('ar-EG')} ج.م</strong>`;
        },
      },
    ],
    rows: data.expenseRows,
    footerCells: [
      {
        colSpan: 2,
        content: `الفاصل والتصفية: مصاريف (${(stats.totalExpensesOnly || 0).toLocaleString('ar-EG')} ج.م) + <span style="color: #dc2626; font-weight: 800;">مقابلات (${(stats.totalMeetingsOnly || 0).toLocaleString('ar-EG')} ج.م)</span>`,
        align: 'right' as const,
      },
      ...days.map((d) => ({
        content: `${(data.expenseTotals.dailyAmounts[d.key] || 0).toLocaleString('ar-EG')} ج.م`,
        align: 'center' as const,
      })),
      { content: `${stats.totalExpenses.toLocaleString('ar-EG')} ج.م`, align: 'center' as const },
    ],
  };

  await printOfficialReport({
    title: 'كشف مصاريف التشغيل الأسبوعية',
    subtitle: 'بيان تفصيلي ببنود المصاريف والكارتات والمشال الموزعة على أيام الأسبوع',
    period: formatExternalWeekPeriod(data.period, data.days),
    metaItems,
    summaryCards,
    summaryPosition: 'top',
    tables: [tableConfig],
    notes: 'تم حصر ومراجعة مصاريف التشغيل الموثقة في شيت التشغيل الأسبوعي لدى شركة مارسيليا تراڤيل.',
  });
}

/**
 * Prints the Lines Distribution Report tab only
 */
export async function printExternalLinesReport(data: ExternalWeeklyData): Promise<void> {
  const { stats, days } = data;

  const summaryCards: SummaryCard[] = [
    {
      label: 'إجمالي أسطول التشغيل',
      value: `${stats.totalAllCars} سيارة`,
      highlight: true,
      subValue: 'طوال فترة الأسبوع على كافة الخطوط',
    },
    {
      label: 'عدد خطوط السير',
      value: `${data.lineCountRows.length} خط سير`,
      subValue: 'خطوط تشغيل معتمدة',
    },
  ];

  const metaItems = [
    { label: 'نوع التقرير', value: 'كشف توزيع السيارات على الخطوط' },
    { label: 'عدد الخطوط', value: `${data.lineCountRows.length} خط` },
    { label: 'إجمالي سيارات التشغيل', value: `${stats.totalAllCars} سيارة` },
  ];

  const tableConfig: TableConfig = {
    title: 'توزيع إجمالي أسطول السيارات على الخطوط (خارجي + داخلي)',
    columns: [
      { header: 'الخط', align: 'right' as const, render: (r) => `<strong>${escapeHtml(r.lineName)}</strong>` },
      ...days.map((d) => ({
        header: `${escapeHtml(d.dayName)} ${escapeHtml(d.dateLabel)}`,
        align: 'center' as const,
        render: (r: any) => {
          const val = r.counts[d.key] || 0;
          return val > 0 ? `<span>${val.toLocaleString('ar-EG')}</span>` : '-';
        },
      })),
      {
        header: 'إجمالي سيارات الخط',
        align: 'center' as const,
        render: (r: any) => `<strong>${r.total.toLocaleString('ar-EG')} سيارة</strong>`,
      },
    ],
    rows: data.lineCountRows,
    footerCells: [
      { content: 'إجمالي سيارات الأسطول باليوم', align: 'right' as const },
      ...days.map((d) => ({
        content: `${(data.lineCountTotals.counts[d.key] || 0).toLocaleString('ar-EG')} سيارة`,
        align: 'center' as const,
      })),
      { content: `${stats.totalAllCars} سيارة`, align: 'center' as const },
    ],
  };

  await printOfficialReport({
    title: 'كشف توزيع السيارات على الخطوط',
    subtitle: 'بيان تشغيلي بتوزيع سيارات الأسطول على خطوط السير المعتمدة خلال أيام الأسبوع',
    period: formatExternalWeekPeriod(data.period, data.days),
    metaItems,
    summaryCards,
    summaryPosition: 'top',
    tables: [tableConfig],
    
  });
}

/**
 * Prints Consolidated Multi-Week / Monthly Report for External Cars, Expenses, and Meetings
 */
export function buildConsolidatedMonthlyReportHtml(
  consolidated: ConsolidatedWeeklySummary
): string {
  const { stats, contractors, expenses, weeksList, periodTitle } = consolidated;

  const expenseOnlyRows = expenses.filter((r) => !r.isMeeting);
  const expenseOnlyTotal = expenseOnlyRows.reduce((sum, r) => sum + r.totalAmount, 0);
  const meetingOnlyRows = expenses.filter((r) => r.isMeeting);
  const meetingOnlyTotal = meetingOnlyRows.reduce((sum, r) => sum + r.totalAmount, 0);

  // Table 1: Consolidated Contractors Table
  const contractorCols = [
    {
      header: 'م',
      width: '3%',
      align: 'center' as const,
      render: (_: any, i: number) => `<span style="font-size: 9px; font-weight: 700; color: #475569;">${toArabicDigits(i + 1)}</span>`,
    },
    {
      header: 'الاسم',
      width: '17%',
      align: 'right' as const,
      render: (r: ConsolidatedContractorSummary) => `
        <strong style="color: #000000; font-size: 10.5px; font-weight: 800; display: block;">${escapeHtml(r.ownerName)}</strong>
        ${r.vehicles && r.vehicles.length > 0 ? `<span style="font-size: 8.5px; color: #64748b;">${escapeHtml(r.vehicles.join(' ، '))}</span>` : ''}
      `,
    },
    {
      header: 'سعر اليوم',
      width: '9%',
      align: 'center' as const,
      render: (r: ConsolidatedContractorSummary) =>
        r.ratePerDay > 0
          ? `<span style="font-size: 9.5px; font-weight: 700;">${toArabicDigits(r.ratePerDay.toLocaleString('ar-EG'))} ج.م</span>`
          : '-',
    },
    {
      header: 'إجمالي السيارات',
      width: '9%',
      align: 'center' as const,
      render: (r: ConsolidatedContractorSummary) =>
        `<strong style="font-size: 10px; color: #000000;">${toArabicDigits(r.totalCars)} سيارة</strong>`,
    },
    ...weeksList.map((w, wIdx) => ({
      header: `<div style="font-size: 8.5px; font-weight: 800; line-height: 1.1;">أسبوع ${toArabicDigits(wIdx + 1)}</div><div style="font-size: 7px; color: #cbd5e1;">${escapeHtml(w.period || '')}</div>`,
      width: `${Math.max(7, 49 / Math.max(1, weeksList.length))}%`,
      align: 'center' as const,
      render: (r: ConsolidatedContractorSummary) => {
        const item = r.weeklyBreakdown.find((b) => b.weekId === w.id);
        if (!item || item.carsCount === 0) return '<span style="color: #cbd5e1;">-</span>';
        return `<span style="font-size: 9px; font-weight: 700; color: #000000;">${toArabicDigits(item.carsCount)} س (${toArabicDigits(item.amount.toLocaleString('ar-EG'))})</span>`;
      },
    })),
    {
      header: 'إجمالي المقاول',
      width: '13%',
      align: 'center' as const,
      render: (r: ConsolidatedContractorSummary) =>
        `<strong style="color: #000000; font-size: 11px; font-weight: 900;">${toArabicDigits(r.totalAmount.toLocaleString('ar-EG'))} ج.م</strong>`,
    },
  ];

  const contractorFooters = [
    { colSpan: 2, content: `إجمالي المقاولين (${toArabicDigits(contractors.length)})`, align: 'right' as const },
    { content: '-', align: 'center' as const },
    { content: `${toArabicDigits(stats.totalExternalCars)} سيارة`, align: 'center' as const },
    ...weeksList.map((w) => {
      const weekCars = contractors.reduce((sum, c) => {
        const item = c.weeklyBreakdown.find((b) => b.weekId === w.id);
        return sum + (item ? item.carsCount : 0);
      }, 0);
      return {
        content: weekCars > 0 ? `${toArabicDigits(weekCars)} سيارة` : '-',
        align: 'center' as const,
      };
    }),
    { content: `${toArabicDigits(stats.totalExternalAmount.toLocaleString('ar-EG'))} ج.م`, align: 'center' as const },
  ];

  // مربعات إجمالي مستحقات كل شخص متعلقة بطلب أحمد 2026-12-17 — الطباعة الجدول اللي فوق وبعده المصاريف والمقابلات بس
  /*
  // Cards underneath
  const cardsHtml = `
    <div class="contractors-cards-wrapper" style="margin-top: 10px; margin-bottom: 8px;">
      <div style="font-size: 11px; font-weight: 800; color: #0f172a; margin-bottom: 7px; padding-right: 6px; border-right: 3px solid #0f172a;">
        إجمالي مستحقات كل شخص عن كامل الفترة (${toArabicDigits(contractors.length)})
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 6px; width: 100%;">
        ${contractors
          .map((o) => `
          <div style="flex: 0 0 calc(33.333% - 4.5px); width: calc(33.333% - 4.5px); max-width: calc(33.333% - 4.5px); box-sizing: border-box; background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 6px 8px; text-align: right; display: flex; flex-direction: column; justify-content: space-between; page-break-inside: avoid !important;">
            <div>
              <div style="font-weight: 800; font-size: 10.5px; color: #0f172a; border-bottom: 1px solid #e2e8f0; padding-bottom: 3px; margin-bottom: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${escapeHtml(o.ownerName)}
              </div>
              <div style="display: flex; flex-direction: column; gap: 2px; font-size: 9px; color: #475569;">
                <div style="display: flex; justify-content: space-between;">
                  <span>إجمالي السيارات:</span>
                  <strong style="color: #0f172a; font-weight: 800;">${toArabicDigits(o.totalCars)} سيارة</strong>
                </div>
                <div style="display: flex; justify-content: space-between;">
                  <span>سعر اليوم:</span>
                  <strong style="color: #0f172a; font-weight: 800;">${toArabicDigits(o.ratePerDay.toLocaleString('ar-EG'))} ج.م</strong>
                </div>
              </div>
            </div>
            <div style="border-top: 1.5px solid #0f172a; padding-top: 3px; margin-top: 5px; display: flex; justify-content: space-between; align-items: center;">
              <span style="font-size: 9.5px; font-weight: 800; color: #475569;">الإجمالي:</span>
              <strong style="color: #0f172a; font-size: 11.5px; font-weight: 900;">${toArabicDigits(o.totalAmount.toLocaleString('ar-EG'))} ج.م</strong>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
  */

  const table1: TableConfig = {
    title: 'كشف حساب سيارات الخارج المجمع',
    columns: contractorCols,
    rows: contractors,
    footerCells: contractorFooters,
    // afterTableHtml: cardsHtml,
  };

  // Table 2: Consolidated Expenses Table
  const tablesToPrint: TableConfig[] = [table1];

  if (expenseOnlyRows.length > 0) {
    const expCols = [
      { header: 'م', width: '4%', align: 'center' as const, render: (_: any, i: number) => `<span style="font-size: 8.5px;">${toArabicDigits(i + 1)}</span>` },
      { header: 'المصروف', width: '24%', align: 'right' as const, render: (r: any) => `<strong style="font-size: 9.5px; color: #000000;">${escapeHtml(r.description)}</strong>` },
      ...weeksList.map((w, wIdx) => ({
        header: `<div style="font-size: 8.5px; font-weight: 800;">أسبوع ${toArabicDigits(wIdx + 1)}</div>`,
        width: '9%',
        align: 'center' as const,
        render: (r: any) => {
          const amt = r.weeklyAmounts?.[w.id] || 0;
          return amt > 0 ? `<span style="font-weight: 700; font-size: 9.5px;">${toArabicDigits(amt.toLocaleString('ar-EG'))}</span>` : '-';
        },
      })),
      {
        header: 'الإجمالي',
        width: '14%',
        align: 'center' as const,
        render: (r: any) => `<strong style="font-size: 10px; font-weight: 800;">${toArabicDigits(r.totalAmount.toLocaleString('ar-EG'))} ج.م</strong>`,
      },
    ];

    const expFooters = [
      { colSpan: 2, content: 'إجمالي مصاريف التشغيل', align: 'right' as const },
      ...weeksList.map((w) => {
        const sum = expenseOnlyRows.reduce((acc, r) => acc + toNumber(r.weeklyAmounts?.[w.id]), 0);
        return { content: sum > 0 ? `${toArabicDigits(sum.toLocaleString('ar-EG'))}` : '-', align: 'center' as const };
      }),
      { content: `${toArabicDigits(expenseOnlyTotal.toLocaleString('ar-EG'))} ج.م`, align: 'center' as const },
    ];

    tablesToPrint.push({
      title: 'مصاريف التشغيل المجمعة للفترة',
      columns: expCols,
      rows: expenseOnlyRows,
      footerCells: expFooters,
    });
  }

  // Table 3: Consolidated Meetings Table
  if (meetingOnlyRows.length > 0) {
    const meetCols = [
      { header: 'م', width: '4%', align: 'center' as const, render: (_: any, i: number) => `<span style="font-size: 8.5px;">${toArabicDigits(i + 1)}</span>` },
      { header: 'المقابلة', width: '24%', align: 'right' as const, render: (r: any) => `<strong style="font-size: 9.5px; color: #000000;">${escapeHtml(r.description)}</strong>` },
      ...weeksList.map((w, wIdx) => ({
        header: `<div style="font-size: 8.5px; font-weight: 800;">أسبوع ${toArabicDigits(wIdx + 1)}</div>`,
        width: '9%',
        align: 'center' as const,
        render: (r: any) => {
          const amt = r.weeklyAmounts?.[w.id] || 0;
          return amt > 0 ? `<span style="font-weight: 700; font-size: 9.5px;">${toArabicDigits(amt.toLocaleString('ar-EG'))}</span>` : '-';
        },
      })),
      {
        header: 'الإجمالي',
        width: '14%',
        align: 'center' as const,
        render: (r: any) => `<strong style="font-size: 10px; font-weight: 800;">${toArabicDigits(r.totalAmount.toLocaleString('ar-EG'))} ج.م</strong>`,
      },
    ];

    tablesToPrint.push({
      title: 'المقابلات المجمعة للفترة',
      columns: meetCols,
      rows: meetingOnlyRows,
      // Totals row for the final total column only (Ahmed, 2026-12-21).
      footerCells: [
        { colSpan: 2 + weeksList.length, content: 'إجمالي المقابلات', align: 'right' as const },
        { content: `${toArabicDigits(meetingOnlyTotal.toLocaleString('ar-EG'))} ج.م`, align: 'center' as const },
      ],
    });
  }

  const metaItems = [
    { label: 'تشغيل مارسيليا', value: `${toArabicDigits((stats.totalMarsiliaAmount || 0).toLocaleString('ar-EG'))} ج.م` },
    { label: 'السيارات الخارجية', value: `${toArabicDigits(stats.totalExternalAmount.toLocaleString('ar-EG'))} ج.م` },
    { label: 'المصاريف', value: `${toArabicDigits(expenseOnlyTotal.toLocaleString('ar-EG'))} ج.م` },
    { label: 'المقابلات', value: `${toArabicDigits(meetingOnlyTotal.toLocaleString('ar-EG'))} ج.م` },
    { label: 'عدد الأسابيع المجمعة', value: `${toArabicDigits(weeksList.length)} أسابيع` },
  ];

  return buildOfficialPrintHtml({
    title: 'كشف حساب وتشغيل سيارات الخارج المجمع',
    period: periodTitle,
    metaItems,
    summaryCards: [],
    tables: tablesToPrint,
    customBottomHtml: '',
    pageOrientation: 'landscape',
    customCss: `
      @page { size: A4 landscape; margin: 0; }
      @media print { body { padding: 8mm 10mm 10mm 10mm !important; } }
      table.report-table { width: 100% !important; max-width: 100% !important; table-layout: fixed !important; }
      table.report-table th { background-color: #0f2a4a !important; color: #ffffff !important; white-space: normal !important; word-break: break-word; overflow-wrap: anywhere; }
      table.report-table th * { color: #ffffff !important; }
      table.report-table td { white-space: normal !important; word-break: break-word; overflow-wrap: anywhere; }
      table.report-table thead { display: table-header-group !important; }
      table.report-table tr { page-break-inside: avoid !important; break-inside: avoid !important; }
      .table-container { page-break-inside: auto !important; break-inside: auto !important; page-break-before: auto !important; break-before: auto !important; }
      .contractors-cards-wrapper { page-break-inside: auto !important; }
    `,
  });
}

export async function printConsolidatedMonthlyReport(
  consolidated: ConsolidatedWeeklySummary
): Promise<void> {
  const { printHtmlViaIframe } = await import('./printReport');
  await printHtmlViaIframe(buildConsolidatedMonthlyReportHtml(consolidated));
}


