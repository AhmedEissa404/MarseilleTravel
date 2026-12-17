import { escapeHtml } from './html';
import { BusTripAssignment, StudentRegistration } from '../types/studentDispatch';
import { formatDateArabic } from './arabic';
import { REPORT_FONT_FAMILY } from './printReport';
import { SIGNATURE_AHMED_SVG_HTML } from '../components/icons/SignatureAhmed';

export interface PrintableBusSheet {
  trip: BusTripAssignment;
  students: StudentRegistration[];
  townSummary: { town: string; count: number }[];
}

export function buildDriverSheetHtml(
  sheet: PrintableBusSheet,
  operationDate: string
): string {
  const { trip, students, townSummary } = sheet;
  const dateFormatted = formatDateArabic(operationDate, true);

  const townBadges = townSummary
    .map(
      (t) => `
      <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; padding: 3px 8px; display: inline-flex; align-items: center; gap: 5px; font-size: 11px;">
        <span style="font-weight: 700; color: #0f172a;">${escapeHtml(t.town)}:</span>
        <span style="font-weight: 800; color: #0f172a; background: #e2e8f0; border-radius: 3px; padding: 0 5px; font-size: 11px;">${t.count}</span>
      </div>
    `
    )
    .join('');

  const rowsHtml = students
    .map(
      (st, idx) => `
      <tr>
        <td style="text-align: center; font-weight: bold; width: 32px;">${idx + 1}</td>
        <td style="text-align: right; font-weight: 700; color: #0f172a;">${escapeHtml(st.studentName)}</td>
        <td style="text-align: center; direction: ltr; font-family: monospace; font-weight: 600; width: 110px;">${escapeHtml(st.phone || '-')}</td>
        <td style="text-align: right; font-weight: 600; color: #1e293b; background-color: #f8fafc; width: 120px;">${escapeHtml(st.station)}</td>
        <td style="text-align: right; color: #334155; width: 140px;">${escapeHtml(st.university)}</td>
        <td style="text-align: center; width: 50px;">
          <div style="width: 16px; height: 16px; border: 1.5px solid #64748b; border-radius: 3px; margin: 0 auto;"></div>
        </td>
      </tr>
    `
    )
    .join('');

  return `
    <div class="driver-sheet-page" style="page-break-after: always; padding: calc(8mm + 6px) calc(10mm + 12px) calc(10mm + 14px) calc(10mm + 12px);">
      <!-- Header -->
      <div style="text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px;">
        <div style="display: flex; justify-content: center; align-items: center; margin-bottom: 6px;">
          <div style="width: 75px; height: 75px; border-radius: 50%; border: 2px solid #64748b; overflow: hidden; display: flex; align-items: center; justify-content: center; background: #ffffff;">
            <img src="/marsilia-print-logo.jpg" alt="Marseille Travel Logo" style="width: 100%; height: 100%; object-fit: cover;" />
          </div>
        </div>
        <div style="font-size: 16px; font-weight: 800; color: #0f172a; margin-bottom: 2px;">
          شركة مارسيليا تراڤيل للرحلات والنقل السياحي
        </div>
        <div style="font-size: 13.5px; font-weight: 700; color: #0f172a;">
          كشف ركاب تشغيل - ${escapeHtml(trip.lineName)} (${escapeHtml(trip.busName || `باص ${trip.busNumber}`)})
        </div>
        ${trip.targetUniversities && trip.targetUniversities.length > 0 ? `
          <div style="font-size: 11px; font-weight: 700; color: #475569; margin-top: 2px;">
            الجامعات الموجه لها: ${escapeHtml(trip.targetUniversities.join(' ، '))}
          </div>
        ` : ''}
        <div style="display: flex; justify-content: center; flex-wrap: wrap; gap: 10px; font-size: 10.5px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 5px 12px; margin-top: 8px;">
          <div><strong style="color: #64748b;">التاريخ:</strong> <span style="font-weight: 700; color: #0f172a;">${dateFormatted}</span></div>
          <div><strong style="color: #64748b;">الميعاد:</strong> <span style="font-weight: 700; color: #0f172a;">${escapeHtml(trip.timeSlot)}</span></div>
          <div><strong style="color: #64748b;">السائق:</strong> <span style="font-weight: 800; color: #0f172a;">${escapeHtml(trip.driverName || 'غير محدد')}</span></div>
          <div><strong style="color: #64748b;">السيارة:</strong> <span style="font-weight: 700; color: #0f172a;">${escapeHtml(trip.vehicleName || 'غير محددة')} ${trip.vehiclePlate ? `(${escapeHtml(trip.vehiclePlate)})` : ''}</span></div>
          <div><strong style="color: #64748b;">عدد الركاب:</strong> <span style="font-weight: 900; color: #0f172a; background: #e2e8f0; padding: 1px 7px; border-radius: 4px;">${students.length} راكب</span></div>
        </div>
      </div>

      <!-- Towns Breakdown -->
      <div style="margin-bottom: 10px;">
        <div style="font-size: 10.5px; font-weight: 700; color: #334155; margin-bottom: 4px;">
          خطة المرور والنزول:
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 5px;">
          ${townBadges.length > 0 ? townBadges : '<span style="color: #94a3b8; font-size: 10px;">لا يوجد محطات</span>'}
        </div>
      </div>

      <!-- Students Table -->
      <table style="width: 100%; border-collapse: collapse; font-size: 10px; margin-bottom: 12px; border: 1px solid #cbd5e1;">
        <thead>
          <tr style="background-color: #f1f5f9; color: #0f172a; font-weight: 700;">
            <th style="border: 1px solid #cbd5e1; padding: 4px 5px; text-align: center;">م</th>
            <th style="border: 1px solid #cbd5e1; padding: 4px 6px; text-align: right;">اسم الطالب</th>
            <th style="border: 1px solid #cbd5e1; padding: 4px 6px; text-align: center;">الموبايل</th>
            <th style="border: 1px solid #cbd5e1; padding: 4px 6px; text-align: right;">محطة الركوب</th>
            <th style="border: 1px solid #cbd5e1; padding: 4px 6px; text-align: right;">الجامعة</th>
            <th style="border: 1px solid #cbd5e1; padding: 4px 5px; text-align: center;">ركب ✓</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml.length > 0 ? rowsHtml : `<tr><td colspan="6" style="text-align: center; padding: 12px; color: #94a3b8;">لا يوجد طلاب مخصصين لهذا الباص بعد</td></tr>`}
        </tbody>
      </table>

      <!-- Signatures -->
      <div style="display: flex; justify-content: space-between; margin-top: 18px; padding-top: 8px; border-top: 1px dashed #cbd5e1; font-size: 10.5px; font-weight: normal; color: #475569; page-break-inside: avoid;">
        <div style="text-align: center; width: 30%;">
          <div>توقيع السائق</div>
          <div style="margin-top: 32px; border-bottom: 1.5px dotted #94a3b8;"></div>
        </div>
        <div style="text-align: center; width: 30%;">
          <div>مشرف الحركة</div>
          <div style="margin-top: 32px; border-bottom: 1.5px dotted #94a3b8;"></div>
        </div>
        <div style="text-align: center; width: 30%; position: relative;">
          <div>الاعتماد (الإدارة)</div>
          <div style="height: 38px; width: 110px; display: flex; align-items: flex-end; justify-content: center; margin: 0 auto -10px auto; position: relative; z-index: 2;">
            ${SIGNATURE_AHMED_SVG_HTML}
          </div>
          <div style="border-bottom: 1.5px dotted #0f172a; position: relative; z-index: 1;"></div>
        </div>
      </div>

      <div style="margin-top: 12px; text-align: center; font-size: 8.5px; color: #94a3b8;">
        مارسيليا تراڤيل © كشف تشغيل يومي
      </div>
    </div>
  `;
}

export async function printDriverSheets(
  sheets: PrintableBusSheet[],
  operationDate: string
): Promise<void> {
  if (!sheets || sheets.length === 0) return;

  const pagesHtml = sheets
    .map((s) => buildDriverSheetHtml(s, operationDate))
    .join('');

  const fullHtml = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>كشوف تشغيل السائقين - مارسيليا تراڤيل</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Almarai:wght@400;700;800&family=Cairo:wght@400;600;700;800&family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet">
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
      font-family: ${REPORT_FONT_FAMILY};
      direction: rtl;
      background: #ffffff;
      color: #0f172a;
      line-height: 1.35;
      font-size: 10.5px;
    }
    table tr {
      page-break-inside: avoid;
    }
    table td, table th {
      border: 1px solid #cbd5e1;
      padding: 4px 5px;
    }
    tbody tr:nth-child(even) {
      background-color: #f8fafc;
    }
    @media print {
      body {
        padding: 0;
      }
      .driver-sheet-page {
        page-break-after: always;
      }
      .driver-sheet-page:last-child {
        page-break-after: avoid;
      }
    }
  </style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`;

  return new Promise((resolve) => {
    const existingIframe = document.getElementById('marsilia-print-iframe');
    if (existingIframe && existingIframe.parentNode) {
      existingIframe.parentNode.removeChild(existingIframe);
    }

    const iframe = document.createElement('iframe');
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
      if (iframe.parentNode) document.body.removeChild(iframe);
      resolve();
      return;
    }

    doc.open();
    doc.write(fullHtml);
    doc.close();

    const cleanup = () => {
      try {
        if (iframe.parentNode) document.body.removeChild(iframe);
      } catch {}
      resolve();
    };

    const win = iframe.contentWindow;
    if (win) {
      win.addEventListener('afterprint', () => {
        setTimeout(cleanup, 1200);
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
      let executed = false;
      const onDone = () => {
        pendingImages--;
        if (pendingImages <= 0 && !executed) {
          executed = true;
          setTimeout(executePrint, 200);
        }
      };

      for (let i = 0; i < images.length; i++) {
        if (images[i].complete) {
          pendingImages--;
        } else {
          images[i].addEventListener('load', onDone);
          images[i].addEventListener('error', onDone);
        }
      }

      if (pendingImages <= 0 && !executed) {
        executed = true;
        setTimeout(executePrint, 250);
      } else {
        setTimeout(() => {
          if (!executed) {
            executed = true;
            executePrint();
          }
        }, 1200);
      }
    } else {
      setTimeout(executePrint, 300);
    }
  });
}
