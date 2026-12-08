import {
  buildHishamStatementNumbers,
  moneyText,
  dmy,
  type HishamStatementInput,
  type HishamStatementNumbers,
} from '../services/hishamStatement';

/**
 * Hisham's statement, printed as its own page.
 *
 * It is deliberately not built on the shared report template: that template
 * centres its title, draws its own header and adds prepared-by/management
 * signatures, and his statement has none of that.
 *
 * Every measurement below was taken from his own PDF in points (the page is
 * A4, 595 x 842 pt): the logo circle 73 pt across, the company line under it,
 * the dark rule at y 141.6, the title's bar on the left of the text, table rows
 * 27.6 pt tall, cell text 13 pt, the section labels 14 pt, the red final line
 * 15 pt and the footer 11 pt. The columns are 43.7 / 271.2 / 102.2 / 123.9 pt
 * wide from the right. Changing a number here changes how far it drifts from
 * his paper, so keep them in points.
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
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet">
<style>
  /* All sizes in points, measured off his own PDF. */
  @page { size: A4; margin: 26pt 28.3pt 24pt 25.9pt; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: 'Inter', 'Tajawal', 'Cairo', system-ui, sans-serif;
    color: #1a2133;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .brand { text-align: center; padding-top: 8.5pt; }
  /* The ring is drawn by CSS and his logo sits inside it, the way his PDF has it. */
  .brand-circle {
    width: 73pt; height: 73pt; margin: 0 auto;
    border: 1.2pt solid #64748a; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    background: #ffffff;
  }
  .brand-circle img { width: 56pt; height: 56pt; object-fit: contain; flex: 0 0 auto; }
  .brand-name {
    font-family: 'Inter', 'Tajawal', sans-serif;
    font-size: 12.17pt; font-weight: 800; line-height: 1.2;
    margin-top: 8.2pt;
  }
  .rule { height: 1.44pt; background: #0f172a; margin: 11.2pt 0 0; }

  h1.title { font-size: 9.3pt; font-weight: 700; text-align: right; margin: 13.1pt 0 0; }
  h2.section { font-size: 9.3pt; font-weight: 700; text-align: right; margin: 13.1pt 0 0; }
  .bar { display: inline-block; border-left: 4pt solid #1f2a44; padding-left: 5.4pt; line-height: 1.68; }

  table { width: 100%; border-collapse: collapse; page-break-inside: avoid; break-inside: avoid; }
  .grid { margin-top: 2.6pt; }
  th {
    background: #eef0f5; color: #333333; font-weight: 700; font-size: 9.05pt;
    line-height: 1.3; padding: 8.8pt 5pt 5.7pt; border: 0.7pt solid #cfd5e2; text-align: center;
  }
  td {
    font-size: 9.05pt; line-height: 1.92; padding: 3.85pt 5pt 5.75pt;
    border: 0.7pt solid #cfd5e2; text-align: center;
  }
  tr.total td { background: #eef0f5; font-weight: 700; }
  .summary { margin-top: 10.1pt; }
  .summary td { line-height: 1.35; padding: 7.85pt 5pt; }
  .summary tr.final td { padding: 8.2pt 5pt; }
  .summary tr.final td { font-size: 10pt; font-weight: 700; color: #d00000; }

  .footer { text-align: center; color: #8a9ad0; font-size: 8.25pt; margin-top: 20.3pt; }
</style>
</head>
<body>
  <div class="brand">
    <div class="brand-circle">
      <img src="/marsilia-print-logo.jpg" alt="Marseille Travel" onerror="this.src='/marsilia-logo.jpg'" />
    </div>
    <div class="brand-name">مارسيليا ترافيل - Marseille Travel</div>
  </div>
  <div class="rule"></div>

  <h1 class="title"><span class="bar">كشف حساب هشام (${period})</span></h1>

  <table class="grid">
    <colgroup>
      <col style="width:43.7pt" /><col /><col style="width:102.2pt" /><col style="width:123.9pt" />
    </colgroup>
    <thead>
      <tr><th>م</th><th>الاشتراكات</th><th>التاريخ</th><th>المبلغ</th></tr>
    </thead>
    <tbody>
      ${subscriptionRows || '<tr><td colspan="4">مفيش اشتراكات مسجلة في الفترة دي.</td></tr>'}
      <tr class="total">
        <td></td>
        <td>إجمالي الاشتراكات</td>
        <td></td>
        <td>${moneyText(numbers.subscriptionsTotal)}</td>
      </tr>
    </tbody>
  </table>

  <h2 class="section"><span class="bar">المصاريف</span></h2>
  <table class="grid" style="margin-top:4.9pt">
    <colgroup>
      <col style="width:43.7pt" /><col /><col style="width:102.2pt" /><col style="width:123.9pt" />
    </colgroup>
    <thead>
      <tr><th>م</th><th>المصاريف</th><th>التاريخ</th><th>المبلغ</th></tr>
    </thead>
    <tbody>
      ${expenseRows || '<tr><td colspan="4">مفيش مصاريف مسجلة في الفترة دي.</td></tr>'}
      <tr class="total">
        <td></td>
        <td>إجمالي المصاريف</td>
        <td></td>
        <td>${moneyText(numbers.expensesTotal)}</td>
      </tr>
    </tbody>
  </table>

  <h2 class="section" style="margin-top:13.2pt"><span class="bar">الملخص</span></h2>
  <table class="summary">
    <colgroup>
      <col /><col style="width:216pt" />
    </colgroup>
    <tbody>
      <tr><td>الاشتراكات</td><td>${moneyText(numbers.subscriptionsTotal)}</td></tr>
      <tr><td>المصاريف</td><td>${moneyText(numbers.expensesTotal)}</td></tr>
      <tr class="final"><td>الباقي مع هشام</td><td>${moneyText(numbers.remainingWithHisham)}</td></tr>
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
