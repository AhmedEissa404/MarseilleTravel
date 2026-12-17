import {
  formatDateArabic,
  getTodayString,
  formatCurrency,
  formatNumber,
  getArabicDayName,
  isMaintenanceDay,
  isFuelOnlyDay,
  isActualOperation,
  toArabicDigits,
} from './arabic';
import { SIGNATURE_AHMED_SVG_HTML } from '../components/icons/SignatureAhmed';
import { escapeHtml, sanitizeHtmlFragment } from './html';

/**
 * ============================================================================
 * إعدادات خط الطباعة لجميع التقارير (Report Typography Settings)
 * ============================================================================
 * لتغيير نوع خط التقارير المطبوعة في أي وقت، قم بتعديل هذا المتغير فقط:
 * أمثلة لخطوط عربية جاهزة ومحملة في النظام:
 *  - "'Almarai', system-ui, sans-serif"          (خط المراعي - رسمي ومريح للعين)
 *  - "'Cairo', system-ui, sans-serif"            (خط كايرو الشهير)
 *  - "'Tajawal', system-ui, sans-serif"          (خط تجوال العصري)
 *  - "'Alexandria', system-ui, sans-serif"       (خط الإسكندرية)
 *  - "'IBM Plex Sans Arabic', sans-serif"        (خط آي بي إم بليكس)
 *  - "'Amiri', serif"                            (خط أميري كلاسيكي)
 * ============================================================================
 */
export const REPORT_FONT_FAMILY = "'Cairo', system-ui, -apple-system, sans-serif";

export interface SummaryCard {
  label: string;
  value: string | number;
  highlight?: boolean;
  subValue?: string;
  subTitle?: string;
  operatorAfter?: string;
  fullWidth?: boolean;
  centered?: boolean;
  netValueBadge?: string;
  explanationText?: string;
  split?: {
    label1: string;
    value1: string | number;
    /** Small muted line under value1 (e.g. quantity). */
    sub1?: string;
    label2: string;
    value2: string | number;
    /** Small muted line under value2 (e.g. quantity). */
    sub2?: string;
  };
  breakdown?: {
    label: string;
    value: string | number;
  }[];
}

export interface TableColumn {
  header: string;
  key?: string;
  align?: 'right' | 'center' | 'left';
  width?: string;
  render?: (row: any, index: number) => string;
}

export interface TableConfig {
  title?: string;
  columns: TableColumn[];
  rows: any[];
  footerCells?: { colSpan?: number; content: string; align?: 'right' | 'center' | 'left'; negative?: boolean }[];
  emptyMessage?: string;
  preserveOrder?: boolean;
  /** Bold column headers with normal (400) body and totals text. */
  normalBodyWeight?: boolean;
  /** Match the on-screen table: Cairo, calm colors, row dividers only. */
  screenStyle?: boolean;
  afterTableHtml?: string;
  pageBreakBefore?: boolean;
}

export interface PrintReportOptions {
  title: string;
  subtitle?: string;
  period?: string;
  hideMetaBar?: boolean;
  metaItems?: { label: string; value: string }[];
  summaryCards?: SummaryCard[];
  summaryPosition?: 'top' | 'bottom';
  tables: TableConfig[];
  notes?: string;
  /** Official sheet without the إعداد/الإدارة signature block at the bottom. */
  hideSignatures?: boolean;
  pageOrientation?: 'portrait' | 'landscape';
  customCss?: string;
  customContent?: string;
  customBottomHtml?: string;
  additionalSections?: {
    title?: string;
    metaItems?: { label: string; value: string }[];
    tables: TableConfig[];
    summaryCards?: SummaryCard[];
    summaryPosition?: 'top' | 'bottom';
  }[];
}

/**
 * Builds the official clean printable HTML with:
 * - Circular Marsilia Travel Logo at the center top
 * - Arabic Company Name underneath: شركة مارسيليا تراڤيل للرحلات والنقل السياحي
 * - Statement Title underneath
 * - Metadata (Period, Date of Issue, Vehicle/Driver/Hotel)
 * - Summary Boxes (if provided)
 * - Professional Tables with high contrast & crisp borders
 * - Official Signatures section (Prepared by / Audited by / Management)
 */
export function buildOfficialPrintHtml(options: PrintReportOptions): string {
  const {
    title,
    subtitle,
    period,
    hideMetaBar = false,
    metaItems = [],
    summaryCards = [],
    summaryPosition = 'top',
    tables = [],
    notes,
    hideSignatures = false,
    additionalSections = [],
    pageOrientation = 'portrait',
    customCss = '',
    customContent = '',
    customBottomHtml = '',
  } = options;

  const todayArabic = formatDateArabic(getTodayString(), true);

  // Helper to build Summary Cards HTML
  function renderSummaryCardsHtml(cards: SummaryCard[]): string {
    if (!cards || cards.length === 0) return '';
    const rowCards = cards.filter((c) => !c.fullWidth);
    const bannerCards = cards.filter((c) => c.fullWidth);

    let rowHtml = '';
    if (rowCards.length > 0) {
      rowHtml = `
        <div class="summary-grid">
          ${rowCards
          .map((c) => {
            let cardHtml = '';
            if (c.split) {
              cardHtml = `
                <div class="summary-card ${c.highlight ? 'summary-card-highlight' : ''}">
                  ${c.value ? `
                  <div class="summary-split-total">
                    <div class="summary-label">${escapeHtml(c.label)}</div>
                    <div class="summary-value">${escapeHtml(c.value)}</div>
                  </div>` : ''}
                  <div class="summary-split-container${c.value ? ' summary-split-container-with-total' : ''}">
                    <div class="summary-split-col">
                      <div class="summary-label">${escapeHtml(c.split.label1)}</div>
                      <div class="summary-value">${escapeHtml(c.split.value1)}</div>
                      ${c.split.sub1 ? `<div class="summary-split-sub">${escapeHtml(c.split.sub1)}</div>` : ''}
                    </div>
                    <div class="summary-split-line"></div>
                    <div class="summary-split-col">
                      <div class="summary-label">${escapeHtml(c.split.label2)}</div>
                      <div class="summary-value">${escapeHtml(c.split.value2)}</div>
                      ${c.split.sub2 ? `<div class="summary-split-sub">${escapeHtml(c.split.sub2)}</div>` : ''}
                    </div>
                  </div>
                  ${c.subValue ? `<div class="summary-subvalue">${escapeHtml(c.subValue)}</div>` : ''}
                </div>
              `;
            } else if (c.breakdown && c.breakdown.length > 0) {
              cardHtml = `
                <div class="summary-card ${c.highlight ? 'summary-card-highlight' : ''}">
                  <div class="summary-label">${escapeHtml(c.label)}</div>
                  <div class="summary-value">${escapeHtml(c.value)}</div>
                  <div class="summary-breakdown">
                    ${c.breakdown
                      .map(
                        (b) => `
                      <div class="summary-breakdown-row">
                        <span class="breakdown-label">${escapeHtml(b.label)}:</span>
                        <span class="breakdown-value">${escapeHtml(b.value)}</span>
                      </div>
                    `
                      )
                      .join('')}
                  </div>
                </div>
              `;
            } else {
              const isNegative =
                typeof c.value === 'string' &&
                (c.value.trim().startsWith('-') || c.value.includes('عليه') || c.value.includes('#dc2626') || c.value.includes('negative'));
              const isCentered = c.centered !== false;
              cardHtml = `
                <div class="summary-card ${c.highlight ? 'summary-card-highlight' : ''} ${isCentered ? 'summary-card-centered' : ''}">
                  <div class="summary-card-centered-body">
                    <div class="summary-label">${escapeHtml(c.label)}</div>
                    <div class="summary-value ${isNegative ? 'summary-value-negative' : ''}" ${isNegative ? 'style="color: #dc2626 !important; font-weight: 900;"' : ''}>${escapeHtml(c.value)}</div>
                    ${c.subTitle ? `<div class="summary-subtext">${escapeHtml(c.subTitle)}</div>` : ''}
                  </div>
                  ${c.subValue ? `<div class="summary-subvalue">${escapeHtml(c.subValue)}</div>` : ''}
                </div>
              `;
            }

            const opHtml = c.operatorAfter
              ? `<div class="summary-operator-badge">${escapeHtml(c.operatorAfter)}</div>`
              : '';

            return `${cardHtml}${opHtml}`;
          })
          .join('')}
        </div>
      `;
    }

    let bannerHtml = '';
    if (bannerCards.length > 0) {
      bannerHtml = bannerCards
        .map((c) => {
          let splitBadgeHtml = '';
          if (c.subValue) {
            if (c.subValue.includes('÷ ٢') || c.subValue.includes('÷ 2') || c.subValue.includes('÷ ٣') || c.subValue.includes('÷ 3')) {
              const splitParts = c.subValue.split('=');
              const splitLabel = splitParts[0]?.trim() || '÷ ٢';
              const splitVal = splitParts[1]?.trim() || '';
              splitBadgeHtml = `
                <div class="summary-banner-split-badge">
                  <span class="badge-label">${escapeHtml(splitLabel)} =</span>
                  <span class="badge-val">${escapeHtml(splitVal)}</span>
                </div>
              `;
            } else {
              splitBadgeHtml = `
                <div class="summary-banner-split-badge">
                  <span class="badge-val">${escapeHtml(c.subValue)}</span>
                </div>
              `;
            }
          }

          let netBadgeHtml = '';
          if (c.netValueBadge) {
            netBadgeHtml = `<span class="summary-banner-net-badge">${escapeHtml(c.netValueBadge)}</span>`;
          } else if (c.subTitle && (c.subTitle.includes('الداخل:') || c.subTitle.includes('الداخل :'))) {
            netBadgeHtml = `<span class="summary-banner-net-badge">${escapeHtml(c.subTitle)}</span>`;
          }

          let explanationHtml = '';
          if (c.explanationText) {
            explanationHtml = `<div class="summary-banner-explanation">${escapeHtml(c.explanationText)}</div>`;
          } else if (c.subTitle && !c.subTitle.includes('الداخل:')) {
            explanationHtml = `<div class="summary-banner-explanation">${escapeHtml(c.subTitle)}</div>`;
          }

          const isNegative =
            typeof c.value === 'string' &&
            (c.value.trim().startsWith('-') || c.value.includes('عليه') || c.value.includes('#dc2626') || c.value.includes('negative'));

          return `
            <div class="summary-banner ${c.highlight ? 'summary-banner-highlight' : ''}">
              <div class="summary-banner-right">
                <span class="summary-banner-operator">=</span>
                <div class="summary-banner-text-group">
                  <div class="summary-banner-title-row">
                    <span class="summary-banner-label">${escapeHtml(c.label)}</span>
                    ${netBadgeHtml}
                  </div>
                  ${explanationHtml}
                </div>
              </div>
              <div class="summary-banner-values">
                <div class="summary-banner-main-value ${isNegative ? 'summary-value-negative' : ''}" ${isNegative ? 'style="color: #dc2626 !important; font-weight: 900;"' : ''}>${escapeHtml(c.value)}</div>
                ${splitBadgeHtml}
              </div>
            </div>
          `;
        })
        .join('');
    }

    return `${rowHtml}${bannerHtml}`;
  }

  // Helper to build Tables HTML
  function renderTablesHtml(tbls: TableConfig[]): string {
    let html = '';
    tbls.forEach((tbl) => {
      const tableTitle = tbl.title ? `<div class="table-section-title">${escapeHtml(tbl.title)}</div>` : '';
      const thead = `
        <thead>
          <tr>
            ${tbl.columns
          .map(
            (col) => `
              <th style="${col.width && /^[0-9.]+(px|%|mm|cm|em|rem)$/.test(col.width) ? `width: ${col.width};` : ''} text-align: ${['right','center','left'].includes(col.align || '') ? col.align : 'right'};">
                ${sanitizeHtmlFragment(col.header)}
              </th>
            `
          )
          .join('')}
          </tr>
        </thead>
      `;

      let tbody = '';
      const sortedRows = tbl.preserveOrder
        ? [...tbl.rows]
        : [...tbl.rows].sort((a, b) => {
            const dateA = a?.date || a?.start_date;
            const dateB = b?.date || b?.start_date;
            if (typeof dateA === 'string' && typeof dateB === 'string') {
              const cmp = dateA.localeCompare(dateB);
              if (cmp !== 0) return cmp;
            }
            const createdA = a?.created_at || '';
            const createdB = b?.created_at || '';
            if (createdA && createdB && createdA !== createdB) {
              return createdA.localeCompare(createdB);
            }
            return 0;
          });

      let footerRowHtml = '';
      if (tbl.footerCells && tbl.footerCells.length > 0) {
        footerRowHtml = `
          <tr class="table-total-row" style="background-color: #f1f5f9; font-weight: ${tbl.normalBodyWeight ? 400 : 900}; border-top: 2px solid #94a3b8; page-break-inside: avoid; break-inside: avoid;">
            ${tbl.footerCells
          .map(
            (cell) => `
              <td ${cell.colSpan ? `colspan="${Number(cell.colSpan) || 1}"` : ''} style="text-align: ${['right','center','left'].includes(cell.align || '') ? cell.align : 'right'}; font-weight: ${tbl.normalBodyWeight ? 400 : 900}; padding: 6px 6px; border: 1px solid #94a3b8; font-size: 10.5px; color: ${cell.negative ? '#dc2626' : '#000000'};">
                ${escapeHtml(cell.content)}
              </td>
            `
          )
          .join('')}
          </tr>
        `;
      }

      if (sortedRows.length === 0) {
        tbody = `
          <tbody>
            <tr>
              <td colspan="${tbl.columns.length}" style="text-align: center; padding: 18px; color: #64748b;">
                ${escapeHtml(tbl.emptyMessage || 'لا توجد بيانات مسجلة في هذه الفترة')}
              </td>
            </tr>
            ${footerRowHtml}
          </tbody>
        `;
      } else {
        tbody = `
          <tbody>
            ${sortedRows
            .map((row, rIdx) => {
              const isMaintRow = isMaintenanceDay(row);
              const cells = tbl.columns
                .map((col) => {
                  let cellContent = '';
                  if (col.render) {
                    // Render callbacks mostly return plain text (names,
                    // notes) and occasionally a formatting span. The
                    // allowlist sanitizer keeps the span and neutralizes
                    // any markup that came from the data itself.
                    cellContent = sanitizeHtmlFragment(col.render(row, rIdx));
                  } else if (col.key && row[col.key] !== undefined) {
                    cellContent = escapeHtml(row[col.key]);
                  }
                  if (isMaintRow && typeof cellContent === 'string' && cellContent.includes('صيانة')) {
                    cellContent = `<span class="maint-text-red">${cellContent}</span>`;
                  }
                  return `
                      <td style="text-align: ${['right','center','left'].includes(col.align || '') ? col.align : 'right'};">
                        ${cellContent}
                      </td>
                    `;
                })
                .join('');
              return `<tr class="${isMaintRow ? 'row-maintenance-crossed' : ''}">${cells}</tr>`;
            })
            .join('')}
            ${footerRowHtml}
          </tbody>
        `;
      }

      html += `
        <div class="table-container" ${tbl.pageBreakBefore ? 'style="page-break-before: always; break-before: page;"' : ''}>
          ${tableTitle}
          <table class="report-table${tbl.normalBodyWeight ? ' report-table-normal-body' : ''}${tbl.screenStyle ? ' report-table-screen' : ''}">
            ${thead}
            ${tbody}
          </table>
          ${tbl.afterTableHtml ? `<div class="after-table-content">${sanitizeHtmlFragment(tbl.afterTableHtml)}</div>` : ''}
        </div>
      `;
    });
    return html;
  }

  const summaryHtml = renderSummaryCardsHtml(summaryCards);
  const tablesHtml = renderTablesHtml(tables);

  let additionalSectionsHtml = '';
  if (additionalSections.length > 0) {
    additionalSections.forEach((sec) => {
      const secSummaryHtml = renderSummaryCardsHtml(sec.summaryCards || []);
      const secTablesHtml = renderTablesHtml(sec.tables);
      const secPosition = sec.summaryPosition || 'bottom';
      const secMeta = (sec.metaItems || [])
        .map(
          (m) => `
          <div class="meta-bar-item">
            <span class="meta-bar-label">${escapeHtml(m.label)}:</span>
            <span class="meta-bar-value">${escapeHtml(m.value)}</span>
          </div>
        `
        )
        .join('');

      additionalSectionsHtml += `
        <div class="additional-vehicle-section" style="page-break-before: always; margin-top: 18px; padding-top: 10px;">
          ${sec.title ? `<div class="statement-title" style="margin-bottom: 8px; font-size: 13px;">${escapeHtml(sec.title)}</div>` : ''}
          ${secMeta ? `<div class="meta-bar" style="margin-bottom: 10px;">${secMeta}</div>` : ''}
          ${secPosition === 'top' ? secSummaryHtml : ''}
          ${secTablesHtml}
          ${secPosition === 'bottom' ? secSummaryHtml : ''}
        </div>
      `;
    });
  }

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(title)} - مارسيليا تراڤيل</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Alexandria:wght@400;600;700&family=Almarai:wght@400;700;800&family=Amiri:wght@400;700&family=Cairo:wght@400;600;700;800&family=IBM+Plex+Sans+Arabic:wght@400;600;700&family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet">
  <style>
    @page {
      size: A4 ${pageOrientation === 'landscape' ? 'landscape' : 'portrait'};
      margin: 0;
    }
    ${customCss.replace(/<\/(style|script)/gi, '').replace(/expression\s*\(/gi, '').replace(/javascript:/gi, '')}
    
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    body {
      font-family: ${REPORT_FONT_FAMILY};
      direction: rtl;
      background: #ffffff;
      color: #0f172a;
      line-height: 1.35;
      font-size: 11px;
      padding: calc(7mm + 4px) calc(10mm + 10px) calc(12mm + 10px) calc(10mm + 10px);
    }

    /* CENTERED CIRCULAR LOGO & HEADER */
    .report-header {
      text-align: center;
      margin-bottom: 14px;
      padding-bottom: 10px;
      border-bottom: 2px solid #0f172a;
    }

    .logo-circle-container {
      display: flex;
      justify-content: center;
      align-items: center;
      margin-bottom: 8px;
    }

    .logo-circle {
      width: 98px;
      height: 98px;
      border-radius: 50%;
      border: 2px solid #64748b;
      background-color: #ffffff;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
    }

    .logo-circle img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .company-title {
      font-size: 18px;
      font-weight: 600;
      color: #0f172a;
      margin-bottom: 4px;
      letter-spacing: -0.2px;
    }

    .statement-title {
      font-size: 13.5px;
      font-weight: 600;
      color: #1e293b;
      margin-bottom: 4px;
    }

    .statement-subtitle {
      font-size: 11px;
      font-weight: 500;
      color: #475569;
      margin-bottom: 6px;
    }

    .meta-bar {
      display: flex;
      justify-content: center;
      flex-wrap: wrap;
      gap: 14px;
      font-size: 10.5px;
      font-weight: normal;
      color: #475569;
      background-color: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 5px 12px;
      margin: 8px auto 0 auto;
      max-width: 650px;
    }

    .meta-bar-item {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .meta-bar-label {
      color: #64748b;
    }

    .meta-bar-value {
      color: #0f172a;
      font-weight: 500;
    }

    /* SUMMARY CARDS - CALM & SMOOTH */
    .summary-grid {
      display: flex;
      width: 100%;
      gap: 8px;
      margin-top: 10px;
      margin-bottom: 8px;
      flex-wrap: nowrap;
      align-items: stretch;
      page-break-inside: avoid;
    }

    .summary-card {
      flex: 1 1 0;
      min-width: 0;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 7px 10px;
      text-align: center;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .summary-card.summary-card-centered {
      justify-content: center !important;
      align-items: center !important;
      text-align: center;
    }

    .summary-card-centered-body {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: 100%;
      margin: auto 0;
      gap: 3px;
    }

    .summary-card-centered-body .summary-label {
      font-size: 11px;
      font-weight: 600;
      color: #64748b;
      margin-bottom: 2px;
      text-align: center;
    }

    .summary-card-centered-body .summary-value {
      font-size: 14.5px;
      font-weight: 800;
      color: #0f172a;
      text-align: center;
      font-family: inherit;
    }

    .summary-subtext {
      font-size: 9.5px;
      color: #94a3b8;
      margin-top: 2px;
      text-align: center;
    }

    .summary-card-highlight {
      background: #f1f5f9;
      border-color: #64748b;
    }

    .summary-operator-badge {
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 15px;
      font-weight: 900;
      color: #334155;
      background: #f1f5f9;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 1px solid #cbd5e1;
      margin: auto 1px;
      align-self: center;
      flex-shrink: 0;
    }

    .summary-label {
      overflow-wrap: anywhere;
      font-size: 10px;
      font-weight: 500;
      color: #64748b;
      margin-bottom: 2px;
    }

    .summary-value {
      overflow-wrap: anywhere;
      font-size: 12.5px;
      font-weight: 600;
      color: #0f172a;
      font-family: inherit;
    }

    .summary-value-negative,
    .text-danger-red,
    .negative-amount {
      color: #dc2626 !important;
      font-weight: 900 !important;
    }

    .summary-split-container {
      display: flex;
      align-items: center;
      justify-content: space-around;
      width: 100%;
      height: 100%;
    }

    .summary-split-total {
      text-align: center;
      margin-bottom: 6px;
      padding-bottom: 5px;
      border-bottom: 1px dashed #cbd5e1;
    }

    .summary-split-container-with-total {
      height: auto;
    }

    .summary-split-col {
      flex: 1;
      text-align: center;
    }

    .summary-split-line {
      width: 1px;
      height: 28px;
      background-color: #cbd5e1;
      margin: 0 4px;
    }

    .summary-split-sub {
      margin-top: 1px;
      font-size: 9.5px;
      font-weight: 500;
      color: #64748b;
      direction: rtl;
      text-align: center;
    }

    .summary-subvalue {
      margin-top: 4px;
      padding-top: 3px;
      border-top: 1px dashed #94a3b8;
      font-size: 10.5px;
      font-weight: 800;
      color: #0f172a;
      direction: rtl;
      text-align: center;
    }

    .summary-breakdown {
      margin-top: 7px;
      padding-top: 6px;
      border-top: 1px dashed #cbd5e1;
      font-size: 9.5px;
      text-align: right;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .summary-breakdown-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      color: #334155;
      line-height: 1.5;
    }

    .breakdown-label {
      color: #64748b;
      font-size: 9px;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .breakdown-value {
      font-weight: 700;
      color: #0f172a;
      direction: rtl;
      font-size: 9.5px;
      white-space: nowrap;
      text-align: left;
    }

    /* FULL WIDTH SUMMARY BANNER (التصفية النهائية / ملخص الحسبة) */
    .summary-banner {
      width: 100%;
      background: #ffffff;
      border: 1.5px solid #cbd5e1;
      border-radius: 8px;
      padding: 9px 14px;
      margin-top: 8px;
      margin-bottom: 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      page-break-inside: avoid;
    }

    .summary-banner-highlight {
      background: #ffffff;
      border: 1.5px solid #cbd5e1;
    }

    .summary-banner-right {
      display: flex;
      align-items: center;
      gap: 10px;
      text-align: right;
    }

    .summary-banner-operator {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 15px;
      font-weight: 900;
      color: #334155;
      background: #f1f5f9;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 1px solid #cbd5e1;
      flex-shrink: 0;
    }

    .summary-banner-text-group {
      display: flex;
      flex-direction: column;
      gap: 2px;
      text-align: right;
    }

    .summary-banner-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .summary-banner-label {
      font-size: 13px;
      font-weight: 900;
      color: #0f172a;
    }

    .summary-banner-net-badge {
      font-size: 10px;
      font-weight: 700;
      color: #475569;
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 5px;
      padding: 1.5px 8px;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .summary-banner-net-badge strong {
      color: #0f172a;
      font-weight: 900;
    }

    .summary-banner-explanation {
      font-size: 11px;
      font-weight: 700;
      color: #b91c1c;
      margin-top: 3px;
      direction: rtl;
    }

    .summary-banner-values {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-shrink: 0;
    }

    .summary-banner-main-value {
      font-size: 18px;
      font-weight: 900;
      color: #0f172a;
      white-space: nowrap;
      font-family: inherit;
    }

    .summary-banner-split-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #f4f6f9;
      border: 1px solid rgba(203, 213, 225, 0.8);
      border-radius: 12px;
      padding: 6px 12px;
      font-size: 12px;
      font-family: monospace;
      font-weight: 700;
      white-space: nowrap;
    }

    .summary-banner-split-badge .badge-label {
      color: #475569;
      font-size: 12px;
      font-weight: 700;
    }

    .summary-banner-split-badge .badge-val {
      color: #1e293b;
      font-weight: 700;
      font-size: 16px;
    }

    /* TABLES */
    .table-container {
      margin-bottom: 16px;
    }

    .table-section-title {
      font-size: 11.5px;
      font-weight: 600;
      color: #0f172a;
      margin-bottom: 5px;
      padding-right: 6px;
      border-right: 3px solid #334155;
    }

    table.report-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
      background: #ffffff;
    }

    table.report-table th {
      background-color: #f1f5f9;
      color: #000000;
      font-weight: 800;
      padding: 5px 6px;
      border: 1px solid #94a3b8;
      font-size: 10px;
      white-space: nowrap;
    }

    table.report-table td {
      padding: 5px 6px;
      border: 1px solid #cbd5e1;
      color: #000000 !important;
      font-weight: 700;
      font-size: 10px;
    }

    table.report-table tbody tr:nth-child(even) {
      background-color: #f8fafc;
    }

    table.report-table tbody tr.row-maintenance-crossed td {
      background-color: #fff1f2 !important;
      background-image: linear-gradient(
        to bottom,
        transparent calc(50% - 1px),
        #dc2626 calc(50% - 1px),
        #dc2626 calc(50% + 1px),
        transparent calc(50% + 1px)
      ) !important;
      color: #991b1b !important;
      font-weight: 800 !important;
    }

    .maint-text-red {
      color: #dc2626 !important;
      font-weight: 900 !important;
      background-color: #fff1f2;
      padding: 0 4px;
    }

    table.report-table tfoot tr {
      background-color: #f1f5f9;
      font-weight: 700;
      border-top: 2px solid #94a3b8;
    }

    table.report-table tfoot td {
      padding: 6px 6px;
      color: #000000;
      font-weight: 700;
      border: 1px solid #94a3b8;
      font-size: 10.5px;
    }

    /* Header-bold / body-normal tables (Marseille operations & maintenance). */
    table.report-table-normal-body th,
    table.report-table-normal-body th * {
      font-weight: 700 !important;
    }
    table.report-table-normal-body td,
    table.report-table-normal-body td *,
    table.report-table-normal-body tfoot td,
    table.report-table.report-table-normal-body tr.table-total-row td,
    table.report-table-normal-body tbody tr.row-maintenance-crossed td {
      font-weight: 400 !important;
    }

    /* On-screen table style (weekly drivers): Cairo, 12px, medium body,
       canvas header, hairline row dividers, no vertical grid. */
    table.report-table-screen {
      font-family: 'Cairo', system-ui, -apple-system, sans-serif;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
    }
    table.report-table-screen th {
      background-color: #f4f6f9;
      color: #334155;
      font-weight: 700;
      font-size: 11px;
      padding: 10px 12px;
      border: none;
      border-bottom: 1px solid #dde4ec;
      text-align: center;
    }
    table.report-table-screen td {
      padding: 10px 12px;
      border: none;
      border-bottom: 1px solid #f1f5f9;
      color: #334155 !important;
      font-weight: 500;
      font-size: 12px;
      text-align: center;
    }
    table.report-table-screen tbody tr:nth-child(even) {
      background-color: #ffffff;
    }
    table.report-table-screen tfoot tr,
    table.report-table-screen tr.table-total-row {
      background-color: #f4f6f9 !important;
      border-top: 1px solid #dde4ec !important;
    }
    table.report-table-screen tfoot td,
    table.report-table-screen tr.table-total-row td {
      padding: 12px !important;
      border: none !important;
      border-top: 1px solid #dde4ec !important;
      color: #1c2733;
      font-weight: 700 !important;
      font-size: 12px !important;
      text-align: center;
    }

    /* SIGNATURES SECTION */
    .signatures-section {
      display: flex;
      justify-content: space-between;
      margin-top: 24px;
      padding-top: 14px;
      border-top: 1px dashed #94a3b8;
      font-size: 11px;
      font-weight: normal;
      color: #334155;
      page-break-inside: avoid;
    }

    .signature-box {
      text-align: center;
      width: 32%;
      position: relative;
    }

    .signature-title {
      font-size: 11px;
      font-weight: normal;
      margin-bottom: 6px;
      color: #1e293b;
    }

    .signature-flourish {
      height: 48px;
      width: 135px;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      margin: 0 auto -12px auto;
      position: relative;
      z-index: 2;
    }

    .signature-line {
      border-bottom: 1.5px dotted #0f172a;
      margin-top: 0px;
      position: relative;
      z-index: 1;
    }

    .report-footer {
      margin-top: 18px;
      text-align: center;
      font-size: 9px;
      color: #94a3b8;
      page-break-inside: avoid;
    }

    /* Print Specific Rules */
    @media print {
      .table-container {
        page-break-inside: auto;
      }
      table.report-table {
        page-break-inside: auto;
      }
      table.report-table tr {
        page-break-inside: avoid;
        page-break-after: auto;
      }
      table.report-table thead {
        display: table-header-group;
      }
      table.report-table tfoot,
      tfoot {
        display: table-row-group !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }
      table.report-table tr.table-total-row,
      table.report-table tfoot tr {
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }
    }
  </style>
</head>
<body>
  <!-- HEADER -->
  <div class="report-header">
    <div class="logo-circle-container">
      <div class="logo-circle">
        <img src="/marsilia-print-logo.jpg" alt="Marseilla Travel Logo" onerror="this.src='/marsilia-logo.jpg';" />
      </div>
    </div>
    <div class="company-title"> مارسيليا تراڤيل - Marseille Travel  </div>
    <div class="statement-title">${escapeHtml(title)}</div>
    ${subtitle ? `<div class="statement-subtitle">${escapeHtml(subtitle)}</div>` : ''}

    ${hideMetaBar ? '' : `
    <div class="meta-bar">
      ${period ? `
        <div class="meta-bar-item">
          <span class="meta-bar-label">الميعاد:</span>
          <span class="meta-bar-value">${escapeHtml(period)}</span>
        </div>
      ` : ''}
      <div class="meta-bar-item">
        <span class="meta-bar-label">التاريخ :</span>
        <span class="meta-bar-value">${todayArabic}</span>
      </div>
      ${metaItems
      .map(
        (m) => `
        <div class="meta-bar-item">
          <span class="meta-bar-label">${escapeHtml(m.label)}:</span>
          <span class="meta-bar-value">${escapeHtml(m.value)}</span>
        </div>
      `
      )
      .join('')}
    </div>
    `}
  </div>

  <!-- TOP SUMMARY CARDS (IF POSITION IS TOP) -->
  ${summaryPosition === 'top' ? summaryHtml : ''}

  <!-- TABLES -->
  ${tablesHtml}

  <!-- CUSTOM CONTENT -->
  ${sanitizeHtmlFragment(customContent)}

  <!-- BOTTOM SUMMARY CARDS (IF POSITION IS BOTTOM) -->
  ${summaryPosition === 'bottom' ? summaryHtml : ''}

  <!-- CUSTOM BOTTOM HTML -->
  ${sanitizeHtmlFragment(customBottomHtml)}

  <!-- ADDITIONAL VEHICLE SECTIONS -->
  ${additionalSectionsHtml}

  ${notes ? `
    <div style="margin-top: 10px; padding: 6px 10px; background-color: #f8fafc; border-right: 3px solid #94a3b8; font-size: 10px; color: #475569;">
      <strong>ملاحظات: </strong> ${escapeHtml(notes)}
    </div>
  ` : ''}

  ${hideSignatures ? '' : `
  <!-- SIGNATURES -->
   <div class="signatures-section">
    <div class="signature-box">
      <div class="signature-title">اعداد</div>
      <div class="signature-flourish">
        ${SIGNATURE_AHMED_SVG_HTML}
      </div>
      <div class="signature-line"></div>
    </div>

    <div class="signature-box">
      <div class="signature-title">الإدارة</div>
      <div style="height: 32px;"></div>
      <div class="signature-line"></div>
    </div>
  </div>`}

  <div class="report-footer">
      مارسيليا تراڤيل © Marseille Travel  
      ${new Date().getFullYear()}
  </div>
</body>
</html>`;
}


export async function printHtmlViaIframe(html: string): Promise<void> {
  return new Promise((resolve) => {
    // Remove any previously created print iframe to prevent memory buildup
    const existingIframe = document.getElementById('marsilia-print-iframe');
    if (existingIframe && existingIframe.parentNode) {
      existingIframe.parentNode.removeChild(existingIframe);
    }

    const iframe = document.createElement('iframe');
    // Scripts never run inside the print frame, whatever the data contained.
    iframe.setAttribute('sandbox', 'allow-same-origin allow-modals');
    iframe.id = 'marsilia-print-iframe';
    iframe.style.position = 'fixed';
    iframe.style.left = '-9999px';
    iframe.style.top = '-9999px';
    iframe.style.width = '820px';
    iframe.style.height = '1120px';
    iframe.style.border = 'none';
    iframe.style.zIndex = '-99999';

    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      console.error('Cannot access iframe document for printing');
      if (iframe.parentNode) {
        document.body.removeChild(iframe);
      }
      resolve();
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    let isCleanedUp = false;
    const cleanup = () => {
      if (isCleanedUp) return;
      isCleanedUp = true;
      try {
        if (iframe.parentNode) {
          document.body.removeChild(iframe);
        }
      } catch {
        // ignore
      }
      resolve();
    };

    const win = iframe.contentWindow;
    if (win) {
      win.addEventListener('afterprint', () => {
        setTimeout(cleanup, 1500);
      });
    }

    setTimeout(cleanup, 180000);

    const executePrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch (err) {
        console.error('Print execution error:', err);
        cleanup();
      }
    };

    const images = doc.images;
    if (images.length > 0) {
      let pendingImages = images.length;
      let printExecuted = false;

      const onImageSettled = () => {
        pendingImages--;
        if (pendingImages <= 0 && !printExecuted) {
          printExecuted = true;
          setTimeout(executePrint, 150);
        }
      };

      for (let i = 0; i < images.length; i++) {
        if (images[i].complete) {
          pendingImages--;
        } else {
          images[i].addEventListener('load', onImageSettled);
          images[i].addEventListener('error', onImageSettled);
        }
      }

      if (pendingImages <= 0 && !printExecuted) {
        printExecuted = true;
        setTimeout(executePrint, 250);
      } else {
        setTimeout(() => {
          if (!printExecuted) {
            printExecuted = true;
            executePrint();
          }
        }, 1200);
      }
    } else {
      setTimeout(executePrint, 350);
    }
  });
}

export async function printOfficialReport(options: PrintReportOptions): Promise<void> {
  const html = buildOfficialPrintHtml(options);
  return printHtmlViaIframe(html);
}

export interface ExactSummaryReportOptions {
  isAll: boolean;
  vehicleName?: string;
  plateNumber?: string;
  splitDivisor?: 2 | 3;
  periodLabel: string;
  fuelPricePerLiter: number;
  oilPricePerCan: number;
  oilPriceSmallCan: number;
  totalRevenue: number;
  totalDriverPay: number;
  totalTolls: number;
  totalMaintenance: number;
  totalFuelLiters: number;
  totalFuelCost: number;
  totalOilCans: number;
  totalOilCost: number;
  profitToSplit: number;
  operations: {
    id: string;
    date: string;
    vehicleName?: string;
    driverName?: string;
    description?: string;
    revenue: number;
    toll: number;
    driverPay: number;
    liters: number;
    oilCans: number;
  }[];
  maintenance?: {
    id: string;
    date: string;
    description?: string;
    amount: number;
  }[];
  fleetBreakdown?: {
    vehicle: { id?: string; name: string; plate_number?: string };
    opsCount: number;
    revenue: number;
    driverPay: number;
    tolls: number;
    maintenance: number;
    fuelLiters: number;
    oilCans: number;
    netProfit: number;
    splitDivisor?: 2 | 3;
  }[];
}

/**
 * Prints the Final Summary Report (الملخص النهائي) so that it is an EXACT 1:1 visual match
 * to what appears on the screen when viewing the report for a vehicle or for all vehicles.
 */
export async function printExactSummaryReport(opts: ExactSummaryReportOptions): Promise<void> {
  const todayArabic = formatDateArabic(getTodayString(), true);
  const title = opts.isAll
    ? 'الملخص النهائي لجميع سيارات الشركة'
    : `الملخص النهائي: ${escapeHtml(opts.vehicleName || '')} ${opts.plateNumber ? `(${escapeHtml(opts.plateNumber)})` : ''}`;

  const operationsHtml = opts.operations.length === 0
    ? `<tr><td colspan="${opts.isAll ? 10 : 9}" style="padding: 16px; text-align: center; color: #000000; font-weight: 400;">لا توجد تشغيلات مسجلة في هذه الفترة</td></tr>`
    : opts.operations.map((op, idx) => {
        const dayName = getArabicDayName(op.date);
        const dateStr = formatDateArabic(op.date, false);
        return `
          <tr>
            <td style="text-align: center; font-weight: 400; color: #000000;">${idx + 1}</td>
            <td style="text-align: right; white-space: nowrap;">
              <span style="font-weight: 400; color: #000000;">${dayName}</span>
              <span style="font-size: 9.5px; font-weight: 400; color: #475569; margin-right: 4px; font-family: monospace;">${dateStr}</span>
            </td>
            ${opts.isAll ? `<td style="text-align: right; font-weight: 400; color: #000000;">${escapeHtml(op.vehicleName || '—')}</td>` : ''}
            <td style="text-align: right; font-weight: 400; color: #000000;">${escapeHtml(op.driverName || '—')}</td>
            <td style="text-align: right; font-weight: 400; color: #000000;">${escapeHtml(op.description || 'الجامعة')}</td>
            <td style="text-align: left; font-weight: 400; font-family: monospace; color: #000000;">${formatCurrency(op.revenue)}</td>
            <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${op.toll > 0 ? formatCurrency(op.toll) : '—'}</td>
            <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${op.driverPay > 0 ? formatCurrency(op.driverPay) : '—'}</td>
            <td style="text-align: center; font-family: monospace; font-weight: 400; color: #000000;">${op.liters > 0 ? `${formatNumber(op.liters)} لتر` : '—'}</td>
            <td style="text-align: center; font-family: monospace; font-weight: 400; color: #000000;">${op.oilCans > 0 ? `${op.oilCans} جركن` : '—'}</td>
          </tr>
        `;
      }).join('');

  const maintRecords = opts.maintenance || [];
  const maintenanceHtml = maintRecords.length > 0 ? `
    <div class="report-box" style="margin-top: 14px;">
      <div class="report-box-header">
        <span style="color: #000000; font-weight: 400;"> صيانة السيارة (${maintRecords.length} عملية)</span>
        <span style="font-family: monospace; font-weight: 400; color: #000000;">إجمالي الصيانة: ${formatCurrency(opts.totalMaintenance)}</span>
      </div>
      <table class="report-table report-table-normal-body">
        <thead>
          <tr>
            <th style="width: 30px; text-align: center; color: #000000; font-weight: 700;">م</th>
            <th style="text-align: center; width: 110px; color: #000000; font-weight: 700;">التاريخ</th>
            <th style="text-align: right; color: #000000; font-weight: 700;">الصيانة</th>
            <th style="text-align: left; width: 85px; color: #000000; font-weight: 700;">المبلغ</th>
          </tr>
        </thead>
        <tbody>
          ${maintRecords.map((m, idx) => `
            <tr>
              <td style="text-align: center; font-weight: 400; color: #000000;">${idx + 1}</td>
              <td style="text-align: center; font-family: monospace; font-weight: 400; color: #000000;">${formatDateArabic(m.date, true)}</td>
              <td style="text-align: right; font-weight: 400; color: #000000;">${escapeHtml(m.description || '—')}</td>
              <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${formatCurrency(m.amount)}</td>
            </tr>
          `).join('')}
          <tr class="table-total-row" style="background-color: #f1f5f9; font-weight: 400; border-top: 2px solid #94a3b8; page-break-inside: avoid; break-inside: avoid;">
            <td colspan="3" style="text-align: right; font-weight: 400; color: #000000;">إجمالي الصيانة:</td>
            <td style="text-align: left; font-weight: 400; font-family: monospace; color: #000000;">${formatCurrency(opts.totalMaintenance)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  ` : '';

  const fleetTableHtml = opts.isAll && opts.fleetBreakdown && opts.fleetBreakdown.length > 0 ? `
    <div class="report-box" style="margin-top: 14px;">
      <div class="report-box-header">
        <span style="color: #000000; font-weight: 400;">جدول ملخص ومقارنة تشغيل جميع السيارات (${opts.fleetBreakdown.length} سيارة)</span>
      </div>
      <table class="report-table report-table-normal-body">
        <thead>
          <tr>
            <th style="width: 25px; text-align: center; color: #000000; font-weight: 700;">م</th>
            <th style="text-align: right; color: #000000; font-weight: 700;">السيارة</th>
            <th style="text-align: center; color: #000000; font-weight: 700;">اللوحة</th>
            <th style="text-align: center; color: #000000; font-weight: 700;">عدد الرحلات</th>
            <th style="text-align: left; color: #000000; font-weight: 700;">إجمالي التشغيل</th>
            <th style="text-align: left; color: #000000; font-weight: 700;">قبض السائق</th>
            <th style="text-align: left; color: #000000; font-weight: 700;">الكارتة</th>
            <th style="text-align: left; color: #000000; font-weight: 700;">الصيانة</th>
            <th style="text-align: center; color: #000000; font-weight: 700;">السولار</th>
            <th style="text-align: center; color: #000000; font-weight: 700;">الزيت</th>
            <th style="text-align: left; color: #000000; font-weight: 700; background-color: #f1f5f9;">صافي التشغيل</th>
          </tr>
        </thead>
        <tbody>
          ${opts.fleetBreakdown.map((r, idx) => `
            <tr>
              <td style="text-align: center; font-weight: 400; color: #000000;">${idx + 1}</td>
              <td style="text-align: right; font-weight: 400; color: #000000;">${escapeHtml(r.vehicle.name)}</td>
              <td style="text-align: center; font-family: monospace; font-weight: 400; color: #000000;">${escapeHtml(r.vehicle.plate_number || '—')}</td>
              <td style="text-align: center; font-weight: 400; color: #000000;">${r.opsCount}</td>
              <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${formatCurrency(r.revenue)}</td>
              <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${formatCurrency(r.driverPay)}</td>
              <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${r.tolls > 0 ? formatCurrency(r.tolls) : '—'}</td>
              <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${r.maintenance > 0 ? formatCurrency(r.maintenance) : '—'}</td>
              <td style="text-align: center; font-family: monospace; font-weight: 400; color: #000000;">${r.fuelLiters > 0 ? `${formatNumber(r.fuelLiters)} ل` : '—'}</td>
              <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000; background-color: #f8fafc;">
                ${formatCurrency(r.netProfit)}
              </td>
            </tr>
          `).join('')}
          <tr class="table-total-row" style="background-color: #f1f5f9; font-weight: 400; border-top: 2px solid #94a3b8; page-break-inside: avoid; break-inside: avoid;">
            <td colspan="4" style="text-align: right; color: #000000; font-weight: 400;">الإجمالي لجميع السيارات:</td>
            <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${formatCurrency(opts.totalRevenue)}</td>
            <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${formatCurrency(opts.totalDriverPay)}</td>
            <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${formatCurrency(opts.totalTolls)}</td>
            <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${formatCurrency(opts.totalMaintenance)}</td>
            <td style="text-align: center; font-family: monospace; font-weight: 400; color: #000000;">${formatNumber(opts.totalFuelLiters)} ل</td>
            <td style="text-align: center; font-family: monospace; font-weight: 400; color: #000000;">${opts.totalOilCans} ج</td>
            <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000; background-color: #f1f5f9;">${formatCurrency(opts.profitToSplit)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  ` : '';

  const settlementBoxHtml = `
    <div class="report-box" style="margin-top: 14px; page-break-inside: avoid;">
      <div class="report-box-header">
        <span style="font-weight: 400;">صافي الحساب ${opts.isAll ? 'لجميع السيارات' : `(${escapeHtml(opts.vehicleName || '')})`}</span>
      </div>
      <div style="padding: 12px 16px;">
        <div class="settle-line">
          <span class="settle-label">1. إجمالي تشغيلة السيارة</span>
          <span class="settle-val" style="color: #0f172a; font-weight: 800;">${formatCurrency(opts.totalRevenue)}</span>
        </div>
        <div class="settle-line">
          <span class="settle-label">2. قبض السائقين</span>
          <span class="settle-val" style="color: #dc2626;">- ${formatCurrency(opts.totalDriverPay)}</span>
        </div>
        <div class="settle-line">
          <span class="settle-label">3. الكارتة</span>
          <span class="settle-val" style="color: #dc2626;">- ${formatCurrency(opts.totalTolls)}</span>
        </div>
        <div class="settle-line">
          <span class="settle-label">4. مصاريف الصيانة</span>
          <span class="settle-val" style="color: #dc2626;">- ${formatCurrency(opts.totalMaintenance)}</span>
        </div>
        <div class="settle-line">
          <span class="settle-label">5. تكلفة السولار (${formatNumber(opts.totalFuelLiters)} لتر)</span>
          <span class="settle-val" style="color: #dc2626;">- ${formatCurrency(opts.totalFuelCost)}</span>
        </div>
        <div class="settle-line">
          <span class="settle-label">6. تكلفة الزيت (${opts.totalOilCans} جركن)</span>
          <span class="settle-val" style="color: #dc2626;">- ${formatCurrency(opts.totalOilCost)}</span>
        </div>
        <div class="settle-total-row">
          <div>
            <div style="font-size: 13px; font-weight: 900; color: #0f172a;">الصافي</div>
          </div>
          <div style="text-align: left;">
            <div style="font-size: 16px; font-weight: 900; font-family: monospace; color: #0f172a;">${formatCurrency(opts.profitToSplit)}</div>
            ${opts.splitDivisor ? `
            <div style="font-size: 12px; font-weight: 700; color: #1e293b; margin-top: 2px;">
              ÷ ${toArabicDigits(opts.splitDivisor)} = <span style="font-family: monospace;">${formatCurrency(opts.profitToSplit / opts.splitDivisor)}</span>
            </div>
            ` : ''}
          </div>
        </div>
      </div>
    </div>
  `;

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(title)} - مارسيليا تراڤيل</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap" rel="stylesheet">
  <style>
    @page {
      size: A4 portrait;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: 'Cairo', system-ui, -apple-system, sans-serif;
      direction: rtl;
      background: #ffffff;
      color: #0f172a;
      line-height: 1.35;
      font-size: 11px;
      padding: calc(8mm + 4px) calc(10mm + 4px) calc(12mm + 4px) calc(10mm + 4px);
    }

    /* HEADER */
    .report-header {
      text-align: center;
      margin-bottom: 12px;
      padding-bottom: 10px;
      border-bottom: 2px solid #0f172a;
    }
    .logo-container {
      display: flex;
      justify-content: center;
      align-items: center;
      margin-bottom: 6px;
    }
    .logo-circle {
      width: 54px;
      height: 54px;
      border-radius: 50%;
      overflow: hidden;
      border: 2px solid #0f172a;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #ffffff;
    }
    .logo-circle img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .company-title {
      font-size: 15px;
      font-weight: 900;
      color: #0f172a;
      letter-spacing: -0.3px;
    }
    .statement-title {
      font-size: 13px;
      font-weight: 800;
      color: #1e293b;
      margin-top: 2px;
    }
    .meta-bar {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 12px;
      margin-top: 6px;
      font-size: 10px;
      color: #475569;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 4px 10px;
    }
    .meta-bar-item {
      display: flex;
      gap: 4px;
    }
    .meta-bar-label {
      color: #64748b;
      font-weight: 600;
    }
    .meta-bar-value {
      color: #0f172a;
      font-weight: 700;
    }

    /* 6 KPI CARDS (INCLUDING SPLIT FUEL & OIL DEDUCTION BEFORE NET PROFIT) */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 6px;
      margin-bottom: 10px;
      page-break-inside: avoid;
    }
    .kpi-card {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      text-align: center;
      gap: 2px;
      min-height: 54px;
    }
    .kpi-label {
      font-size: 10px;
      font-weight: 700;
      color: #475569;
      line-height: 1.2;
    }
    .kpi-val {
      font-size: 13.5px;
      font-weight: 900;
      font-family: monospace;
      color: #0f172a;
      line-height: 1.2;
    }
    .kpi-split-card {
      display: flex;
      flex-direction: row;
      align-items: center;
      padding: 5px 4px;
    }
    .kpi-split-half {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      text-align: center;
      gap: 2px;
    }
    /* Distinctive Net Profit Card - Not filled inside (white background with normal black border and dark green text) */
    .kpi-card-net {
      background: #ffffff !important;
      border: 2px solid #0f172a !important;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      text-align: center;
      gap: 2px;
    }
    .kpi-card-net .kpi-label {
      color: #0f172a !important;
      font-weight: 900 !important;
    }
    .kpi-card-net .kpi-val {
      color: #064e3b !important;
      font-size: 14px;
      font-weight: 900;
    }
    .kpi-split-badge {
      font-size: 11px;
      font-family: monospace;
      font-weight: 700;
      color: #0f172a;
      background: #f4f6f9;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      padding: 2px 8px;
      margin-top: 2px;
      display: inline-block;
    }
    .kpi-split-badge span {
      color: #0f172a;
      font-weight: 700;
    }

    /* FUEL & OIL BAR - IDENTICAL TO SCREEN */
    .fuel-oil-bar {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 6px 12px;
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      gap: 16px;
      font-size: 10.5px;
      page-break-inside: avoid;
    }
    .fuel-oil-item {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .fuel-oil-label {
      color: #64748b;
      font-weight: 700;
    }
    .fuel-oil-badge {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      padding: 2px 6px;
      font-weight: 800;
      font-family: monospace;
      color: #0f172a;
    }
    .fuel-oil-cost {
      color: #64748b;
      font-family: monospace;
      font-size: 10px;
    }

    /* BOXES & TABLES */
    .report-box {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      overflow: hidden;
      margin-bottom: 12px;
    }
    .report-box-header {
      background: #f8fafc;
      border-bottom: 1px solid #cbd5e1;
      padding: 7px 12px;
      font-size: 11px;
      font-weight: 800;
      color: #0f172a;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    table.report-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
      background: #ffffff;
    }
    table.report-table th {
      background: #f1f5f9;
      color: #000000;
      font-weight: 800;
      padding: 5px 6px;
      border: 1px solid #94a3b8;
      font-size: 10px;
      white-space: nowrap;
    }
    table.report-table td {
      padding: 4px 6px;
      border: 1px solid #cbd5e1;
      color: #000000 !important;
      font-weight: 700;
      font-size: 10px;
      line-height: 1.3;
    }
    table.report-table-normal-body th,
    table.report-table-normal-body th * {
      font-weight: 700 !important;
    }
    table.report-table-normal-body td,
    table.report-table-normal-body td *,
    table.report-table.report-table-normal-body tr.table-total-row td,
    table.report-table.report-table-normal-body tfoot td {
      font-weight: 400 !important;
    }
    table.report-table tbody tr:nth-child(even) {
      background: #f8fafc;
    }
    table.report-table tr.table-total-row td,
    table.report-table tfoot td {
      background: #f1f5f9 !important;
      padding: 5px 6px !important;
      font-weight: 900 !important;
      font-size: 10.5px !important;
      border: 1px solid #94a3b8 !important;
      color: #000000 !important;
    }
    table.report-table tr.table-total-row,
    table.report-table tfoot,
    tfoot {
      display: table-row-group !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    /* SETTLEMENT RECEIPT */
    .settle-line {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 4px 0;
      border-bottom: 1px solid #f1f5f9;
      font-size: 10.5px;
    }
    .settle-label {
      font-weight: 700;
      color: #0f172a;
    }
    .settle-val {
      font-family: monospace;
      font-weight: 800;
    }
    .settle-total-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 12px;
      margin-top: 8px;
    }

    /* SIGNATURES */
    .signatures-section {
      display: flex;
      justify-content: space-around;
      align-items: flex-start;
      margin-top: 24px;
      padding-top: 14px;
      border-top: 1.5px dashed #cbd5e1;
      font-size: 11px;
      font-weight: normal;
      color: #0f172a;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .signature-box {
      text-align: center;
      width: 32%;
      display: flex;
      flex-direction: column;
      align-items: center;
      position: relative;
    }
    .signature-title {
      font-size: 11.5px;
      font-weight: normal;
      color: #0f172a;
      margin-bottom: 4px;
    }
    .signature-flourish {
      height: 48px;
      width: 135px;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      margin: 0 auto -12px auto;
      position: relative;
      z-index: 2;
    }
    .signature-line {
      width: 100%;
      border-bottom: 1.5px dotted #0f172a;
      margin-top: 0px;
      position: relative;
      z-index: 1;
    }
    .report-footer {
      margin-top: 14px;
      text-align: center;
      font-size: 9px;
      color: #64748b;
      page-break-inside: avoid;
    }

    @media print {
      table.report-table thead {
        display: table-header-group;
      }
      table.report-table tbody {
        display: table-row-group;
      }
      table.report-table tfoot {
        display: table-row-group !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }
      table.report-table tr {
        page-break-inside: avoid;
      }
      table.report-table tfoot tr {
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }
    }
  </style>
</head>
<body>
  <!-- HEADER -->
  <div class="report-header">
    <div class="logo-container">
      <div class="logo-circle">
        <img src="/marsilia-print-logo.jpg" alt="Marseille Travel Logo" onerror="this.src='/marsilia-logo.jpg';" />
      </div>
    </div>
    <div class="company-title">مارسيليا تراڤيل - Marseille Travel</div>
    <div class="statement-title">${escapeHtml(title)}</div>

    <div class="meta-bar">
      <div class="meta-bar-item">
        <span class="meta-bar-label">الفترة:</span>
        <span class="meta-bar-value">${escapeHtml(opts.periodLabel)}</span>
      </div>
      <div class="meta-bar-item">
        <span class="meta-bar-label">تاريخ الطباعة:</span>
        <span class="meta-bar-value">${todayArabic}</span>
      </div>
      <div class="meta-bar-item">
        <span class="meta-bar-label">لتر السولار:</span>
        <span class="meta-bar-value">${opts.fuelPricePerLiter} ج.م</span>
      </div>
      <div class="meta-bar-item">
        <span class="meta-bar-label">جركن الزيت:</span>
        <span class="meta-bar-value">${opts.oilPricePerCan} ج.م</span>
      </div>
      <div class="meta-bar-item">
        <span class="meta-bar-label">جركن صغير:</span>
        <span class="meta-bar-value">${opts.oilPriceSmallCan} ج.م</span>
      </div>
    </div>
  </div>

  <!-- 1. THE 6 KPI CARDS (INCLUDING SPLIT FUEL & OIL DEDUCTION BEFORE NET PROFIT) -->
  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-label">إجمالي التشغيل</div>
      <div class="kpi-val">${formatCurrency(opts.totalRevenue)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">قبض السائقين</div>
      <div class="kpi-val" style="color: #dc2626;">-${formatCurrency(opts.totalDriverPay)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">الكارتة</div>
      <div class="kpi-val" style="color: #dc2626;">${opts.totalTolls > 0 ? `-${formatCurrency(opts.totalTolls)}` : '0 ج.م'}</div>
    </div>
    <!-- مربع مقسوم نصفين للسولار والزيت مع الخصم قبل الصافي -->
    <div class="kpi-card kpi-split-card">
      <div class="kpi-split-half" style="border-left: 1px solid #cbd5e1; padding-left: 4px;">
        <div class="kpi-label">السولار (${formatNumber(opts.totalFuelLiters)} ل)</div>
        <div class="kpi-val" style="color: #dc2626; font-size: 11.5px;">-${formatCurrency(opts.totalFuelCost)}</div>
      </div>
      <div class="kpi-split-half" style="padding-right: 4px;">
        <div class="kpi-label">الزيت (${opts.totalOilCans} ج)</div>
        <div class="kpi-val" style="color: #dc2626; font-size: 11.5px;">-${formatCurrency(opts.totalOilCost)}</div>
      </div>
    </div>

    <div class="kpi-card">
      <div class="kpi-label">الصيانة</div>
      <div class="kpi-val" style="color: #dc2626;">${opts.totalMaintenance > 0 ? `-${formatCurrency(opts.totalMaintenance)}` : '0 ج.م'}</div>
    </div>

    <!-- مربع الصافي - مميز بإطار أسود وبدون تعبئة داخلية وكتابة خضراء داكنة -->
    <div class="kpi-card kpi-card-net">
      <div class="kpi-label">صافي التشغيل</div>
      <div class="kpi-val">${formatCurrency(opts.profitToSplit)}</div>
      ${opts.splitDivisor ? `
      <div class="kpi-split-badge">
        ÷ ${toArabicDigits(opts.splitDivisor)} = <span>${formatCurrency(opts.profitToSplit / opts.splitDivisor)}</span>
      </div>
      ` : ''}
    </div>
  </div>

  <!-- 2. FLEET COMPARISON TABLE (WHEN PRINTING ALL VEHICLES) -->
  ${opts.isAll && fleetTableHtml ? fleetTableHtml : ''}

  <!-- 3. OPERATIONS TABLE (ONLY WHEN PRINTING A SINGLE VEHICLE - OMITTED FOR ALL VEHICLES) -->
  ${!opts.isAll ? `
  <div class="report-box">
    <div class="report-box-header">
      <span>${escapeHtml(opts.vehicleName || 'تشغيلات السيارة')} (${opts.operations.length} رحلة)</span>
    </div>
    <table class="report-table report-table-normal-body">
      <thead>
        <tr>
          <th style="width: 25px; text-align: center;">م</th>
          <th style="width: 110px; text-align: center; white-space: nowrap;">اليوم والتاريخ</th>
          <th style="text-align: right;">السائق</th>
          <th style="text-align: right;">المكان</th>
          <th style="text-align: left;">سعر التشغيلة</th>
          <th style="text-align: left;">الكارتة</th>
          <th style="text-align: left;">قبض السائق</th>
          <th style="text-align: center;">السولار</th>
          <th style="text-align: center;">الزيت</th>
        </tr>
      </thead>
      <tbody>
        ${operationsHtml}
        ${opts.operations.length > 0 ? `
          <tr class="table-total-row" style="background-color: #f1f5f9; font-weight: 400; border-top: 2px solid #94a3b8; page-break-inside: avoid; break-inside: avoid;">
            <td colspan="4" style="text-align: right; font-weight: 400; color: #000000;">الإجمالي:</td>
            <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${formatCurrency(opts.totalRevenue)}</td>
            <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${opts.totalTolls > 0 ? formatCurrency(opts.totalTolls) : '—'}</td>
            <td style="text-align: left; font-family: monospace; font-weight: 400; color: #000000;">${opts.totalDriverPay > 0 ? formatCurrency(opts.totalDriverPay) : '—'}</td>
            <td style="text-align: center; font-family: monospace; font-weight: 400; color: #000000;">${opts.totalFuelLiters > 0 ? `${formatNumber(opts.totalFuelLiters)} لتر` : '—'}</td>
            <td style="text-align: center; font-family: monospace; font-weight: 400; color: #000000;">${opts.totalOilCans > 0 ? `${opts.totalOilCans} جركن` : '—'}</td>
          </tr>
        ` : ''}
      </tbody>
    </table>
  </div>
  ` : ''}

  <!-- 4. VEHICLE MAINTENANCE TABLE (ONLY WHEN PRINTING A SINGLE VEHICLE) -->
  ${!opts.isAll && maintRecords.length > 0 ? maintenanceHtml : ''}

  <!-- 5. SETTLEMENT RECEIPT - IDENTICAL TO SCREEN -->
  ${settlementBoxHtml}

  <!-- SIGNATURES -->
  <div class="signatures-section">
    <div class="signature-box">
      <div class="signature-title">اعداد</div>
      <div class="signature-flourish">
        ${SIGNATURE_AHMED_SVG_HTML}
      </div>
      <div class="signature-line"></div>
    </div>

    <div class="signature-box">
      <div class="signature-title">الإدارة</div>
      <div style="height: 32px;"></div>
      <div class="signature-line"></div>
    </div>
  </div>

  <div class="report-footer">
    مارسيليا تراڤيل © Marseille Travel ${new Date().getFullYear()}
  </div>
</body>
</html>`;

  return printHtmlViaIframe(html);
}




