import QRCode from 'qrcode';
import { escapeHtml } from './html';
import { printHtmlViaIframe, REPORT_FONT_FAMILY } from './printReport';
import { cardShortCode, cardVerificationUrl, type StudentCard } from './studentCard';
import { displayableStudentPhotoUrl, studentPhotoInitials } from './studentPhoto';

export interface PrintableStudentCard {
  card: StudentCard;
  studentName: string;
  photoUrl: string;
  university: string;
  subscriptionType: string;
  town: string;
  termLabel: string;
}

/**
 * Printable ID cards (CR80-ish, 85×54mm), several per A4 sheet.
 * The QR encodes the public verification URL; the photo is printed large
 * so a supervisor can compare faces even before scanning.
 */
export async function printStudentCards(cards: PrintableStudentCard[]): Promise<void> {
  if (cards.length === 0) return;
  const origin = window.location.origin;

  const cardHtml = await Promise.all(
    cards.map(async (item) => {
      const verifyUrl = cardVerificationUrl(origin, item.card.token);
      const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
        width: 320,
        margin: 1,
        errorCorrectionLevel: 'M',
      });
      const photo = displayableStudentPhotoUrl(item.photoUrl);
      const photoHtml = photo
        ? `<img src="${escapeHtml(photo)}" alt="" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;" />`
        : `<span style="font-size:22px;font-weight:800;color:#1e3a5f;">${escapeHtml(studentPhotoInitials(item.studentName))}</span>`;
      return `
      <div style="width:85mm;height:54mm;border:1.5px solid #1e3a5f;border-radius:4mm;padding:4mm;display:flex;flex-direction:column;justify-content:space-between;page-break-inside:avoid;background:#ffffff;">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #cbd5e1;padding-bottom:2mm;">
          <span style="font-size:11px;font-weight:800;color:#1e3a5f;">مارسيليا ترافيل للسياحة والسفر</span>
          <span style="font-size:9px;font-weight:700;color:#475569;">كارنيه طالب · ${escapeHtml(item.termLabel)}</span>
        </div>
        <div style="display:flex;gap:4mm;align-items:center;flex:1;padding-top:2mm;">
          <div style="width:26mm;height:32mm;border:1px solid #cbd5e1;border-radius:2mm;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#f1f5f9;flex-shrink:0;">
            ${photoHtml}
          </div>
          <div style="flex:1;min-width:0;">
            <div style="font-size:14px;font-weight:800;color:#0f172a;line-height:1.35;">${escapeHtml(item.studentName)}</div>
            <div style="font-size:10.5px;font-weight:700;color:#334155;margin-top:1mm;">${escapeHtml(item.university)}${item.subscriptionType ? ` · ${escapeHtml(item.subscriptionType)}` : ''}</div>
            ${item.town ? `<div style="font-size:10px;color:#475569;margin-top:0.5mm;">${escapeHtml(item.town)}</div>` : ''}
            <div dir="ltr" style="font-size:9px;font-weight:700;letter-spacing:1px;color:#64748b;margin-top:2mm;text-align:right;">${escapeHtml(cardShortCode(item.card))}</div>
          </div>
          <div style="text-align:center;flex-shrink:0;">
            <img src="${qrDataUrl}" alt="" style="width:24mm;height:24mm;" />
            <div style="font-size:8px;font-weight:700;color:#475569;">امسح للتحقق</div>
          </div>
        </div>
      </div>`;
    })
  );

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>كارنيهات الطلاب - مارسيليا ترافيل</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Almarai:wght@400;700;800&family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: ${REPORT_FONT_FAMILY}; direction: rtl; background: #ffffff; color: #0f172a; }
    .sheet { display: flex; flex-wrap: wrap; gap: 6mm; justify-content: center; }
  </style>
</head>
<body>
  <div class="sheet">${cardHtml.join('')}</div>
</body>
</html>`;

  return printHtmlViaIframe(html);
}
