import { escapeHtml } from './html';
import { TripBooking, ClientStatementSummary } from '../types/tripBooking';
import { toNumber } from './numbers';
import { formatDateDMY } from '../services/tripBookingService';
import { SIGNATURE_AHMED_SVG_HTML } from '../components/icons/SignatureAhmed';
import { formatCurrency, formatNumber } from './arabic';

export function printTripBookingsTable(bookings: TripBooking[], title = 'جدول حجوزات وتشغيل الرحلات'): void {
  const totalVehicles = bookings.reduce((sum, b) => sum + (b.vehiclesCount || 1), 0);
  const totalAmount = bookings.reduce((sum, b) => sum + toNumber(b.totalAmount), 0);
  const totalDeposit = bookings.reduce((sum, b) => sum + toNumber(b.depositAmount), 0);
  const totalRemaining = bookings.reduce((sum, b) => sum + toNumber(b.remainingAmount), 0);

  const rowsHtml = bookings
    .map((b, idx) => {
      const assignedText =
        b.assignedVehicles && b.assignedVehicles.length > 0
          ? b.assignedVehicles.map((v) => `${escapeHtml(v.vehicleName)} (${escapeHtml(v.driverName)})`).join(' ، ')
          : '-';

      const statusBadge =
        b.status === 'confirmed'
          ? '<span style="color:#047857;font-weight:bold;">مؤكد</span>'
          : b.status === 'pending_deposit'
          ? '<span style="color:#b45309;font-weight:bold;">ناقص</span>'
          : b.status === 'completed'
          ? '<span style="color:#1d4ed8;font-weight:bold;">منتهي</span>'
          : '<span style="color:#b91c1c;font-weight:bold;">ملغي</span>';

      return `
        <tr style="border-bottom: 1px solid #cbd5e1; font-size: 11px;">
          <td style="padding: 6px 8px; text-align: center;">${idx + 1}</td>
          <td style="padding: 6px 8px; text-align: center; white-space: nowrap;">${formatDateDMY(b.tripStartDate)}</td>
          <td style="padding: 6px 8px; text-align: center; white-space: nowrap;">${formatDateDMY(b.tripEndDate)}</td>
          <td style="padding: 6px 8px; text-align: center;">${escapeHtml(b.dayName || '')}</td>
          <td style="padding: 6px 8px; font-weight: bold; text-align: right;">${escapeHtml(b.route)}</td>
          <td style="padding: 6px 8px; text-align: right;">${escapeHtml(b.clientName || '-')}</td>
          <td style="padding: 6px 8px; text-align: center; font-weight: bold;">${b.vehiclesCount}</td>
          <td style="padding: 6px 8px; text-align: right; font-size: 10px;">${assignedText}</td>
          <td style="padding: 6px 8px; text-align: center;">${formatNumber(b.vehicleRate)}</td>
          <td style="padding: 6px 8px; text-align: center; font-weight: bold;">${formatNumber(b.totalAmount)}</td>
          <td style="padding: 6px 8px; text-align: center; color: #047857;">${formatNumber(b.depositAmount)}</td>
          <td style="padding: 6px 8px; text-align: center; color: #b91c1c; font-weight: bold;">${formatNumber(b.remainingAmount)}</td>
          <td style="padding: 6px 8px; text-align: right; font-size: 10px;">${escapeHtml(b.depositReceiver || '-')}</td>
          <td style="padding: 6px 8px; text-align: center;">${statusBadge}</td>
          <td style="padding: 6px 8px; text-align: right; font-size: 10px;">${escapeHtml(b.notes || '-')}</td>
        </tr>
      `;
    })
    .join('');

  const html = `
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8">
        <title>${escapeHtml(title)}</title>
        <style>
          @page {
            size: A4 landscape;
            margin: 10mm;
          }
          body {
            font-family: 'Cairo', system-ui, -apple-system, sans-serif;
            margin: 0;
            padding: 10px;
            color: #0f172a;
            direction: rtl;
            background: #fff;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 2px solid #0f172a;
            padding-bottom: 10px;
            margin-bottom: 14px;
          }
          .company-title {
            font-size: 20px;
            font-weight: 900;
            color: #0f172a;
          }
          .sub-title {
            font-size: 13px;
            color: #475569;
          }
          .summary-boxes {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 10px;
            margin-bottom: 14px;
          }
          .summary-card {
            border: 1px solid #cbd5e1;
            background: #f8fafc;
            border-radius: 6px;
            padding: 8px 12px;
            text-align: center;
          }
          .summary-card .label {
            font-size: 11px;
            color: #64748B;
            font-weight: bold;
          }
          .summary-card .val {
            font-size: 14px;
            font-weight: 800;
            color: #0f172a;
            margin-top: 2px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 11px;
          }
          th {
            background-color: #0f3d64;
            color: #ffffff;
            padding: 8px 6px;
            text-align: center;
            border: 1px solid #0b2e4c;
            font-weight: 800;
          }
          td {
            border: 1px solid #cbd5e1;
          }
          tr:nth-child(even) {
            background-color: #f8fafc;
          }
          .footer-row {
            background-color: #e2e8f0;
            font-weight: 900;
            font-size: 12px;
          }
          .signatures {
            display: flex;
            justify-content: space-between;
            margin-top: 24px;
            padding-top: 10px;
            font-size: 11px;
            font-weight: normal;
            color: #334155;
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="company-title">شركة مارسيليا تراڤيل لخدمات النقل والسياحة</div>
            <div class="sub-title">${escapeHtml(title)} — تاريخ الطباعة: ${new Date().toLocaleDateString('ar-EG')}</div>
          </div>
          <div style="text-align: left;">
            <img src="/marsilia-logo.jpg" alt="Logo" style="height: 50px; border-radius: 50%;">
          </div>
        </div>

        <div class="summary-boxes">
          <div class="summary-card">
            <div class="label">إجمالي عدد الرحلات</div>
            <div class="val">${bookings.length} رحلة (${totalVehicles} عربية)</div>
          </div>
          <div class="summary-card">
            <div class="label">إجمالي التشغيلة</div>
            <div class="val">${formatCurrency(totalAmount)}</div>
          </div>
          <div class="summary-card">
            <div class="label">إجمالي العربون المحصل</div>
            <div class="val" style="color:#047857;">${formatCurrency(totalDeposit)}</div>
          </div>
          <div class="summary-card">
            <div class="label">إجمالي المتبقي للتحصيل</div>
            <div class="val" style="color:#b91c1c;">${formatCurrency(totalRemaining)}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 25px;">م</th>
              <th>تاريخ الرحلة</th>
              <th>تاريخ الرجوع</th>
              <th>اليوم</th>
              <th>خط السير / الوجهة</th>
              <th>العميل</th>
              <th>عدد العربيات</th>
              <th>السيارات والسائقين</th>
              <th>تشغيلة العربية</th>
              <th>إجمالي التشغيلة</th>
              <th>العربون</th>
              <th>المتبقي</th>
              <th>طريقة العربون</th>
              <th>الحالة</th>
              <th>ملاحظات</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
          <tfoot>
            <tr class="footer-row">
              <td colspan="6" style="padding: 8px; text-align: center; font-weight: bold;">الإجمالي العام</td>
              <td style="padding: 8px; text-align: center;">${totalVehicles}</td>
              <td></td>
              <td></td>
              <td style="padding: 8px; text-align: center;">${formatNumber(totalAmount)} ج.م</td>
              <td style="padding: 8px; text-align: center; color: #047857;">${formatNumber(totalDeposit)} ج.م</td>
              <td style="padding: 8px; text-align: center; color: #b91c1c;">${formatNumber(totalRemaining)} ج.م</td>
              <td colspan="3"></td>
            </tr>
          </tfoot>
        </table>

        <div class="signatures">
          <div><span>مسؤول التشغيل:</span> ........................................</div>
          <div style="text-align: center;">
            <span>اعتماد الإدارة:</span><br/>
            <div style="display:inline-block; margin-top: 4px; width: 130px; height: 48px;">${SIGNATURE_AHMED_SVG_HTML}</div>
          </div>
        </div>
      </body>
    </html>
  `;

  openPrintWindow(html);
}

export function printClientStatement(stmt: ClientStatementSummary): void {
  const rowsHtml = stmt.items
    .map((item) => {
      const statusBadge =
        item.status === 'received'
          ? '<span style="color:#047857;font-weight:bold;">تم الاستلام</span>'
          : '<span style="color:#b45309;font-weight:bold;">لم يستلم</span>';

      return `
        <tr style="border-bottom: 1px solid #cbd5e1; font-size: 11px;">
          <td style="padding: 6px 8px; text-align: center;">${item.index}</td>
          <td style="padding: 6px 8px; text-align: center; white-space: nowrap;">${formatDateDMY(item.date)}</td>
          <td style="padding: 6px 8px; text-align: center;">${escapeHtml(item.dayName || '')}</td>
          <td style="padding: 6px 8px; text-align: right; font-weight: bold;">${escapeHtml(item.vehicleName)} ${item.driverName ? `(${escapeHtml(item.driverName)})` : ''}</td>
          <td style="padding: 6px 8px; text-align: right; font-weight: bold;">${escapeHtml(item.route)}</td>
          <td style="padding: 6px 8px; text-align: center; font-weight: bold;">${formatNumber(item.operationAmount)} ج.م</td>
          <td style="padding: 6px 8px; text-align: center; color: #475569;">${formatNumber(item.driverAdvance)} ج.م</td>
          <td style="padding: 6px 8px; text-align: center; font-weight: bold; color: #0f172a;">${formatNumber(item.remainingOperation)} ج.م</td>
          <td style="padding: 6px 8px; text-align: center;">${statusBadge}</td>
          <td style="padding: 6px 8px; text-align: right; font-size: 10px;">${escapeHtml(item.notes || '-')}</td>
        </tr>
      `;
    })
    .join('');

  const html = `
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8">
        <title>كشف حساب رحلات - ${escapeHtml(stmt.clientName)}</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 12mm;
          }
          body {
            font-family: 'Cairo', system-ui, -apple-system, sans-serif;
            margin: 0;
            padding: 10px;
            color: #0f172a;
            direction: rtl;
            background: #fff;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 2px solid #0f172a;
            padding-bottom: 12px;
            margin-bottom: 16px;
          }
          .company-title {
            font-size: 22px;
            font-weight: 900;
            color: #0f172a;
          }
          .sub-title {
            font-size: 13px;
            color: #475569;
          }
          .client-box {
            background: #0f3d64;
            color: white;
            padding: 10px 16px;
            border-radius: 6px;
            margin-bottom: 16px;
            display: flex;
            justify-content: space-between;
            align-items: center;
          }
          .client-name {
            font-size: 18px;
            font-weight: 800;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 11px;
            margin-bottom: 20px;
          }
          th {
            background-color: #0f3d64;
            color: #ffffff;
            padding: 8px 6px;
            text-align: center;
            border: 1px solid #0b2e4c;
            font-weight: 800;
          }
          td {
            border: 1px solid #cbd5e1;
          }
          tr:nth-child(even) {
            background-color: #f8fafc;
          }
          .final-calc-box {
            border: 2px solid #0f3d64;
            border-radius: 8px;
            overflow: hidden;
            margin-top: 20px;
            margin-bottom: 24px;
            background: #fff;
          }
          .final-calc-header {
            background: #0f3d64;
            color: #fff;
            padding: 8px 12px;
            font-weight: 800;
            font-size: 14px;
            text-align: center;
          }
          .calc-table {
            width: 100%;
            border-collapse: collapse;
          }
          .calc-table td {
            padding: 8px 14px;
            border-bottom: 1px solid #e2e8f0;
            font-size: 13px;
          }
          .calc-table tr:last-child td {
            border-bottom: none;
            background: #fef08a;
            font-weight: 900;
            font-size: 15px;
          }
          .signatures {
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            margin-top: 30px;
            padding-top: 15px;
            border-top: 1px solid #e2e8f0;
            font-size: 11px;
            font-weight: normal;
            color: #334155;
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="company-title">شركة مارسيليا تراڤيل لخدمات النقل</div>
            <div class="sub-title">كشف حساب رحلات وسيط / عميل — التاريخ: ${new Date().toLocaleDateString('ar-EG')}</div>
          </div>
          <div style="text-align: left;">
            <img src="/marsilia-logo.jpg" alt="Logo" style="height: 55px; border-radius: 50%;">
          </div>
        </div>

        <div class="client-box">
          <div class="client-name">كشف حساب: ${escapeHtml(stmt.clientName)}</div>
          <div>عدد الرحلات: ${stmt.totalTripsCount} رحلة</div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 28px;">م</th>
              <th>التاريخ</th>
              <th>اليوم</th>
              <th>العربية</th>
              <th>الوجهة</th>
              <th>التشغيلة</th>
              <th>عهدة السواق</th>
              <th>باقي التشغيلة</th>
              <th>الحالة</th>
              <th>ملاحظات</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
          <tfoot>
            <tr style="background:#e2e8f0; font-weight:bold; font-size:12px;">
              <td colspan="5" style="padding: 8px; text-align: center;">الإجمالي</td>
              <td style="padding: 8px; text-align: center;">${formatNumber(stmt.totalOperationAmount)} ج.م</td>
              <td style="padding: 8px; text-align: center;">${formatNumber(stmt.totalDriverAdvance)} ج.م</td>
              <td style="padding: 8px; text-align: center;">${formatNumber(stmt.totalOperationAmount - stmt.totalDriverAdvance)} ج.م</td>
              <td colspan="2"></td>
            </tr>
          </tfoot>
        </table>

        <!-- Final Settlement Box exactly matching Page 26 of the PDF -->
        <div class="final-calc-box">
          <div class="final-calc-header">الحساب النهائي</div>
          <table class="calc-table">
            <tr>
              <td style="font-weight: 700; width: 50%;">التشغيلة كلها</td>
              <td style="text-align: left; font-weight: 800;">${formatNumber(stmt.totalOperationAmount)} ج.م</td>
            </tr>
            <tr>
              <td style="font-weight: 700; color: #475569;">عهدة السواق (-)</td>
              <td style="text-align: left; font-weight: 800; color: #475569;">- ${formatNumber(stmt.totalDriverAdvance)} ج.م</td>
            </tr>
            <tr>
              <td style="font-weight: 700; color: #047857;">المستلم منه (-)</td>
              <td style="text-align: left; font-weight: 800; color: #047857;">- ${formatNumber(stmt.totalReceived)} ج.م</td>
            </tr>
            <tr>
              <td style="color: #0f172a;">المتبقي لينا عنده (=)</td>
              <td style="text-align: left; color: #0f172a;">${formatNumber(stmt.netRemainingBalance)} ج.م</td>
            </tr>
          </table>
        </div>

        <div class="signatures">
          <div>
            <div><span>المستلم / المحاسب:</span> ........................................</div>
          </div>
          <div style="text-align: center;">
            <span>المدير المالي والتشغيلي:</span><br/>
            <div style="display:inline-block; margin-top: 6px; width: 130px; height: 48px;">${SIGNATURE_AHMED_SVG_HTML}</div>
          </div>
        </div>
      </body>
    </html>
  `;

  openPrintWindow(html);
}

export function printFleetSchedule(
  dates: string[],
  vehicles: { id: string; name: string; driverName?: string }[],
  matrix: Record<string, Record<string, { isBooked: boolean; route?: string; notes?: string }>>
): void {
  const tableHeaderThs = vehicles
    .map(
      (v) =>
        `<th style="padding: 6px; font-size: 10px; white-space: nowrap; border: 1px solid #0b2e4c; background: #0f3d64; color: #fff;">${escapeHtml(v.name)}${v.driverName ? `<br/><span style="font-size:9px;color:#cbd5e1;">${escapeHtml(v.driverName)}</span>` : ''}</th>`
    )
    .join('');

  const rowsHtml = dates
    .map((dateStr) => {
      const parts = dateStr.split('-');
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      const days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
      const dayName = days[d.getDay()] || '';

      const cells = vehicles
        .map((v) => {
          const status = matrix[dateStr]?.[v.name];
          if (status && status.isBooked) {
            return `<td style="padding: 5px; text-align: center; font-size: 10px; font-weight: bold; background: #fee2e2; color: #991b1b; border: 1px solid #cbd5e1;">${escapeHtml(status.route || 'محجوزة')}</td>`;
          }
          return `<td style="padding: 5px; text-align: center; font-size: 10px; color: #64748B; background: #f0fdf4; border: 1px solid #cbd5e1;">فاضية</td>`;
        })
        .join('');

      return `
        <tr>
          <td style="padding: 6px; text-align: center; font-weight: bold; border: 1px solid #cbd5e1; white-space: nowrap;">${formatDateDMY(dateStr)}</td>
          <td style="padding: 6px; text-align: center; border: 1px solid #cbd5e1;">${dayName}</td>
          ${cells}
        </tr>
      `;
    })
    .join('');

  const html = `
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8">
        <title>جدول شغل العربيات - مارسيليا تراڤيل</title>
        <style>
          @page {
            size: A4 landscape;
            margin: 8mm;
          }
          body {
            font-family: 'Cairo', system-ui, -apple-system, sans-serif;
            margin: 0;
            padding: 8px;
            color: #0f172a;
            direction: rtl;
            background: #fff;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 2px solid #0f172a;
            padding-bottom: 8px;
            margin-bottom: 10px;
          }
          .company-title {
            font-size: 18px;
            font-weight: 900;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 10px;
          }
          th {
            background-color: #0f3d64;
            color: #ffffff;
            padding: 6px 4px;
            text-align: center;
          }
          td {
            border: 1px solid #cbd5e1;
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="company-title">شركة مارسيليا تراڤيل — جدول شغل وحجوزات العربيات</div>
            <div style="font-size: 12px; color: #475569;">الفترة من ${formatDateDMY(dates[0])} إلى ${formatDateDMY(dates[dates.length - 1])}</div>
          </div>
          <div style="text-align: left;">
            <img src="/marsilia-logo.jpg" alt="Logo" style="height: 40px; border-radius: 50%;">
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 80px; border: 1px solid #0b2e4c;">التاريخ</th>
              <th style="width: 60px; border: 1px solid #0b2e4c;">اليوم</th>
              ${tableHeaderThs}
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </body>
    </html>
  `;

  openPrintWindow(html);
}

function openPrintWindow(htmlContent: string) {
  // Same sandboxed print frame as the rest of the app: scripts never run
  // inside it, whatever the booking data contained.
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-same-origin allow-modals');
  iframe.style.position = 'fixed';
  iframe.style.left = '-9999px';
  iframe.style.top = '-9999px';
  iframe.style.width = '1120px';
  iframe.style.height = '820px';
  iframe.style.border = 'none';
  iframe.style.zIndex = '-99999';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(htmlContent);
  doc.close();

  const cleanup = () => {
    try {
      iframe.remove();
    } catch {
      /* already gone */
    }
  };
  iframe.contentWindow?.addEventListener('afterprint', () => setTimeout(cleanup, 1500));
  setTimeout(cleanup, 180000);
  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (err) {
      console.error('Print execution error:', err);
      cleanup();
    }
  }, 400);
}
