import QRCode from 'qrcode';
import { studentCardImageFileName } from './whatsapp';

/**
 * QR image for the student's phone: the QR only, no company name, no
 * student name and no code on the image (Ahmed, 2027-01-02). The QR
 * itself carries the verify link; the WhatsApp message text carries
 * the code and no link.
 */
export async function buildStudentCardImageFile(input: {
  studentName: string;
  code: string;
  verifyUrl: string;
}): Promise<File> {
  const qrDataUrl = await QRCode.toDataURL(input.verifyUrl, {
    width: 1024,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
  const comma = qrDataUrl.indexOf(',');
  const binary = atob(qrDataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], { type: 'image/png' });
  return new File([blob], studentCardImageFileName(input.code), { type: 'image/png' });
}
