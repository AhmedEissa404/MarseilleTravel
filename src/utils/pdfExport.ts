/**
 * Official Vector Print & PDF Engine for Marseille Travel
 * Provides crisp, clean, printable A4 statements with:
 * - Centered circular logo
 * - Company title in Arabic
 * - Statement title & period
 * - High-contrast data tables
 * - Official signatures
 * No blurry canvas screenshots!
 */

export { printOfficialReport, buildOfficialPrintHtml } from './printReport';
export type { PrintReportOptions, SummaryCard, TableColumn, TableConfig } from './printReport';
import { SIGNATURE_AHMED_SVG_HTML } from '../components/icons/SignatureAhmed';
import { escapeHtml, sanitizeHtmlFragment } from './html';

/**
 * Universal print/export function that takes an HTML element, extracts its clean tables
 * and content, injects the official circular-logo header and signatures,
 * and launches the browser's vector print/PDF engine.
 */
export async function exportElementToPdf(
  element: HTMLElement,
  filename: string
): Promise<void> {
  if (!element) {
    throw new Error('Element not found for PDF export');
  }

  // Derive title from filename
  const cleanTitle = filename
    .replace(/\.pdf$/i, '')
    .replace(/[-_]/g, ' ')
    .trim();

  // Clone node and clean out unwanted elements (buttons, inputs, .no-print)
  const clone = element.cloneNode(true) as HTMLElement;

  // Remove interactive and UI-only controls
  clone.querySelectorAll('.no-print, button, input:not([type="checkbox"]), select').forEach((el) => {
    el.remove();
  });

  // Remove action columns
  clone.querySelectorAll('table').forEach((table) => {
    const headers = Array.from(table.querySelectorAll('thead th'));
    headers.forEach((th, idx) => {
      const txt = (th.textContent || '').trim();
      if (txt === 'الإجراءات' || txt === 'إجراءات' || txt === 'حذف' || txt === 'تعديل') {
        th.remove();
        table.querySelectorAll('tbody tr, tfoot tr').forEach((row) => {
          const cell = row.children[idx];
          if (cell) cell.remove();
        });
      }
    });
  });

  const contentHtml = sanitizeHtmlFragment(clone.innerHTML);

  const fullPrintHtml = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(cleanTitle)} - مارسيليا تراڤيل</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
  <style>
    @page {
      size: A4 portrait;
      margin: 0;
    }
    * {
      box-sizing: border-box;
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
      margin: 0;
      padding: calc(12mm + 10px) calc(10mm + 10px) calc(14mm + 10px) calc(10mm + 10px);
    }
    .report-header {
      text-align: center;
      margin-bottom: 16px;
      padding-bottom: 12px;
      border-bottom: 2px solid #0f172a;
    }
    .logo-circle-container {
      display: flex;
      justify-content: center;
      align-items: center;
      margin-bottom: 8px;
    }
    .logo-circle {
      width: 72px;
      height: 72px;
      border-radius: 50%;
      border: 3px solid #ea8c16;
      background-color: #ffffff;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 6px rgba(234, 140, 22, 0.2);
    }
    .logo-circle img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .company-title {
      font-size: 18px;
      font-weight: 900;
      color: #0f172a;
      margin-bottom: 4px;
    }
    .statement-title {
      font-size: 14px;
      font-weight: 800;
      color: #ea8c16;
      margin-bottom: 4px;
    }
    table {
      width: 100% !important;
      border-collapse: collapse !important;
      font-size: 10.5px !important;
      margin-bottom: 14px;
      page-break-inside: auto;
    }
    table th {
      background-color: #f1f5f9 !important;
      color: #0f172a !important;
      font-weight: 800 !important;
      padding: 6px 7px !important;
      border: 1px solid #cbd5e1 !important;
    }
    table td {
      padding: 5px 7px !important;
      border: 1px solid #e2e8f0 !important;
      color: #1e293b !important;
    }
    table tbody tr:nth-child(even) {
      background-color: #f8fafc !important;
    }
    table tfoot tr {
      background-color: #f1f5f9 !important;
      font-weight: 800 !important;
    }
    tr {
      page-break-inside: avoid !important;
      page-break-after: auto !important;
    }
    thead {
      display: table-header-group !important;
    }
    tfoot {
      display: table-footer-group !important;
    }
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
  </style>
</head>
<body>
  <div class="report-header">
    <div class="logo-circle-container">
      <div class="logo-circle">
        <img src="/marsilia-logo.jpg" alt="Marseilla Travel Logo" onerror="this.src='/icon.svg';" />
      </div>
    </div>
    <div class="company-title"> مارسيليا تراڤيل - Marseille Travel</div>
    <div class="statement-title">${cleanTitle}</div>
  </div>

  <div class="report-body">
    ${contentHtml}
  </div>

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
</body>
</html>`;

  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-same-origin allow-modals');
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
      if (iframe.parentNode) document.body.removeChild(iframe);
      resolve();
      return;
    }

    doc.open();
    doc.write(fullPrintHtml);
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

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch (err) {
        console.error('Print execution error:', err);
        cleanup();
      }
    }, 450);
  });
}
