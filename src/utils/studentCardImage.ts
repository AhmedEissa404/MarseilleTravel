import QRCode from 'qrcode';
import { studentCardImageFileName } from './whatsapp';

/**
 * Clean QR image for the student's phone: company, name, large QR and the
 * numeric code. The QR itself carries the verify link; the WhatsApp
 * message text carries no link.
 */
export async function buildStudentCardImageFile(input: {
  studentName: string;
  code: string;
  verifyUrl: string;
}): Promise<File> {
  const qrDataUrl = await QRCode.toDataURL(input.verifyUrl, {
    width: 720,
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
  canvas.width = 900;
  canvas.height = 1150;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#102a43';
  ctx.textAlign = 'center';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText('مارسيليا ترافيل', 450, 90);
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText(input.studentName, 450, 160, 820);
  ctx.drawImage(qr, 90, 200, 720, 720);
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText(input.code, 450, 1020);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('image unavailable');
  return new File([blob], studentCardImageFileName(input.code), { type: 'image/png' });
}
