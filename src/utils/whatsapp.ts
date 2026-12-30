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

export function studentCardWhatsappUrl(input: {
  phone: unknown;
  studentName: string;
  code: string;
  verifyUrl: string;
}): string {
  const number = whatsappNumber(input.phone);
  if (!number) return '';
  const message = [
    `السلام عليكم ${input.studentName}`,
    `كود اشتراكك في مارسيليا ترافيل: ${input.code}`,
    'افتح اللينك وخد سكرين شوت للـ QR:',
    input.verifyUrl,
  ].join('\n');
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
