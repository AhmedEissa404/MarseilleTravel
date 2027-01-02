import QRCode from 'qrcode';
import { studentCardImageFileName } from './whatsapp';

/**
 * QR image for the student's phone, laid out like the earlier card but
 * without the company name (Ahmed, 2027-01-02): the QR does not fill the
 * page, the full student name sits under it and the code under the name,
 * both in slightly smaller type than before. The student name is black,
 * in Almarai, smaller still (36 -> 28), and the code is black,
 * smaller again (46 -> 40), raised closer under the name with
 * reasonable spacing, and neither name nor code is bold
 * (Ahmed, 2027-01-02).
 * The QR itself carries the verify link; the WhatsApp message text
 * carries no link.
 */
export const STUDENT_CARD_IMAGE_LAYOUT = {
  width: 900,
  height: 960,
  qrSize: 720,
  qrX: 90,
  qrY: 60,
  nameFontSize: 28,
  nameY: 855,
  codeFontSize: 40,
  codeY: 905,
} as const;

export async function buildStudentCardImageBlob(input: {
  studentName: string;
  code: string;
  verifyUrl: string;
}): Promise<Blob> {
  const layout = STUDENT_CARD_IMAGE_LAYOUT;
  const qrDataUrl = await QRCode.toDataURL(input.verifyUrl, {
    width: layout.qrSize,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
  const qr = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = qrDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(qr, layout.qrX, layout.qrY, layout.qrSize, layout.qrSize);
  ctx.textAlign = 'center';
  try {
    await document.fonts?.load(`400 ${layout.nameFontSize}px Almarai`);
  } catch { /* fall back to the next family in the stack */ }
  ctx.fillStyle = '#000000';
  ctx.font = `400 ${layout.nameFontSize}px Almarai, Tajawal, system-ui, sans-serif`;
  ctx.fillText(input.studentName, layout.width / 2, layout.nameY, layout.width - 80);
  ctx.fillStyle = '#000000';
  ctx.font = `400 ${layout.codeFontSize}px system-ui, sans-serif`;
  ctx.fillText(input.code, layout.width / 2, layout.codeY);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('image unavailable');
  return blob;
}

export async function buildStudentCardImageFile(input: {
  studentName: string;
  code: string;
  verifyUrl: string;
}): Promise<File> {
  const blob = await buildStudentCardImageBlob(input);
  return new File([blob], studentCardImageFileName(input.code), { type: 'image/png' });
}
