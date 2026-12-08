import {
  buildHishamStatementNumbers,
  moneyText,
  dmy,
  type HishamStatementInput,
  type HishamStatementNumbers,
} from '../services/hishamStatement';
import { REPORT_FONT_FAMILY } from './printReport';

/**
 * Hisham's statement, printed as its own page.
 *
 * It is deliberately not built on the shared report template: that template
 * centres its title, draws its own header and adds prepared-by/management
 * signatures, and his statement has none of that. This page copies his own PDF
 * instead: the round logo, the company line under it, a dark rule, then a
 * right-aligned title with a blue bar, the three sections, and the company line
 * at the bottom.
 */

export interface HishamStatementHtmlInput {
  startDate: string;
  endDate: string;
  numbers: HishamStatementNumbers;
}

function rowsHtml(rows: string[][]): string {
  return rows.map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('');
}

export function buildHishamStatementHtml(input: HishamStatementHtmlInput): string {
  const { numbers } = input;
  const period = `<span dir="ltr">${dmy(input.startDate)} - ${dmy(input.endDate)}</span>`;

  const subscriptionRows = rowsHtml(
    numbers.subscriptionLines.map((line) => [
      String(line.index),
      line.name,
      `<span dir="ltr">${line.date}</span>`,
      moneyText(line.amount),
    ])
  );

  const expenseRows = rowsHtml(
    numbers.expenseLines.map((line) => [
      String(line.index),
      line.dayName,
      `<span dir="ltr">${line.date}</span>`,
      moneyText(line.amount),
    ])
  );

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="utf-8" />
<title>كشف حساب هشام</title>
<style>
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: ${REPORT_FONT_FAMILY}; color: #1f2937; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .header { text-align: center; }
  .logo-wrap { width: 96px; height: 96px; margin: 0 auto; border: 1px solid #d7dde5; border-radius: 50%; background: #ffffff; display: flex; align-items: center; justify-content: center; }
  .logo { width: 76px; height: 76px; object-fit: contain; }
  .company { font-weight: 800; font-size: 15px; margin-top: 4px; }
  .rule { border: 0; border-top: 2.5px solid #334155; margin: 10px 0 14px; }
  h1.title { font-size: 15px; font-weight: 800; text-align: right; margin: 0 0 10px; padding-right: 10px; border-right: 5px solid #1d4ed8; }
  h2.section { font-size: 14px; font-weight: 800; text-align: right; margin: 20px 0 8px; padding-right: 10px; border-right: 5px solid #1d4ed8; }
  table { width: 100%; border-collapse: collapse; page-break-inside: avoid; break-inside: avoid; }
  th { background: #e8eef5; font-weight: 800; font-size: 12px; padding: 8px 6px; border: 1px solid #d7dde5; color: #111827; }
  td { padding: 7px 6px; border: 1px solid #e2e8f0; font-size: 12px; text-align: center; }
  td.name { text-align: right; }
  tr.total td { background: #eef2f7; font-weight: 800; }
  td.total-label { text-align: right; }
  .summary td { font-size: 12.5px; }
  .summary td.label { text-align: right; }
  .summary tr.final td { font-weight: 800; color: #dc2626; }
  .footer { text-align: center; color: #9aa3af; font-size: 10px; margin-top: 26px; }
</style>
</head>
<body>
  <div class="header">
    <div class="logo-wrap">
      <img class="logo" src="/marsilia-print-logo.jpg" alt="Marseille Travel" onerror="this.src='/marsilia-logo.jpg'" />
    </div>
    <div class="company">Marseille Travel - مارسيليا ترافيل</div>
  </div>
  <hr class="rule" />

  <h1 class="title">كشف حساب هشام (${period})</h1>

  <table>
    <thead>
      <tr>
        <th style="width:8%">م</th>
        <th>الاشتراكات</th>
        <th style="width:20%">التاريخ</th>
        <th style="width:18%">المبلغ</th>
      </tr>
    </thead>
    <tbody>
      ${subscriptionRows || '<tr><td colspan="4">مفيش اشتراكات مسجلة في الفترة دي.</td></tr>'}
      <tr class="total">
        <td></td>
        <td class="total-label" colspan="2">إجمالي الاشتراكات</td>
        <td>${moneyText(numbers.subscriptionsTotal)}</td>
      </tr>
    </tbody>
  </table>

  <h2 class="section">المصاريف</h2>
  <table>
    <thead>
      <tr>
        <th style="width:8%">م</th>
        <th>المصاريف</th>
        <th style="width:20%">التاريخ</th>
        <th style="width:18%">المبلغ</th>
      </tr>
    </thead>
    <tbody>
      ${expenseRows || '<tr><td colspan="4">مفيش مصاريف مسجلة في الفترة دي.</td></tr>'}
      <tr class="total">
        <td></td>
        <td class="total-label" colspan="2">إجمالي المصاريف</td>
        <td>${moneyText(numbers.expensesTotal)}</td>
      </tr>
    </tbody>
  </table>

  <h2 class="section">الملخص</h2>
  <table class="summary">
    <tbody>
      <tr>
        <td class="label">الاشتراكات</td>
        <td style="width:34%">${moneyText(numbers.subscriptionsTotal)}</td>
      </tr>
      <tr>
        <td class="label">المصاريف</td>
        <td>${moneyText(numbers.expensesTotal)}</td>
      </tr>
      <tr class="final">
        <td class="label">الباقي مع هشام</td>
        <td>${moneyText(numbers.remainingWithHisham)}</td>
      </tr>
    </tbody>
  </table>

  <div class="footer">© Marseille Travel 2026 مارسيليا ترافيل</div>
</body>
</html>`;
}

/** Prints the statement through a hidden frame, the way the app's reports print. */
export function printHishamStatementHtml(html: string): void {
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.right = '0';
  frame.style.bottom = '0';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  document.body.appendChild(frame);

  const doc = frame.contentWindow?.document;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();

  const run = () => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } finally {
      window.setTimeout(() => frame.remove(), 1500);
    }
  };
  // The logo is an image: give it a moment, or the first page prints without it.
  window.setTimeout(run, 350);
}

/** The one call a screen needs: read the period, print the statement. */
export function printHishamStatement(input: HishamStatementInput): void {
  const numbers = buildHishamStatementNumbers(input);
  printHishamStatementHtml(buildHishamStatementHtml({ startDate: input.startDate, endDate: input.endDate, numbers }));
}
