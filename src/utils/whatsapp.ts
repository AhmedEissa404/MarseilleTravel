/** Egyptian mobile -> wa.me digits (20 + 10 digits), or '' if not a mobile. */
export function whatsappNumber(raw: unknown): string {
  const digits = String(raw ?? '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '');
  let national = '';
  if (/^01[0125]\d{8}$/.test(digits)) national = digits.slice(1);
  else if (/^201[0125]\d{8}$/.test(digits)) national = digits.slice(2);
  else if (/^00201[0125]\d{8}$/.test(digits)) national = digits.slice(4);
  else if (/^1[0125]\d{8}$/.test(digits)) national = digits;
  return national ? `20${national}` : '';
}

export function studentCardMessage(studentName: string, code: string): string {
  const firstName = studentName.trim().split(/\s+/)[0] || studentName.trim();
  return `أهلاً يا ${firstName}، تم تسجيل اشتراكك في مارسيليا تراڤيل لخدمات النقل.\nكود الطالب: ${code}`;
}

export function studentCardImageFileName(code: string): string {
  return `${code}.png`;
}

/** Share payload: QR image first, then message text, never a link. */
export function studentCardSharePayload(input: {
  studentName: string;
  code: string;
  file: File;
}): { files: File[]; text: string } {
  return { files: [input.file], text: studentCardMessage(input.studentName, input.code) };
}

export function studentCardWhatsappUrl(input: {
  phone: unknown;
  studentName: string;
  code: string;
}): string {
  const number = whatsappNumber(input.phone);
  if (!number) return '';
  return `https://wa.me/${number}?text=${encodeURIComponent(studentCardMessage(input.studentName, input.code))}`;
}
