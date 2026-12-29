/**
 * Public student registration page (/register).
 *
 * The page is only a branded shell: the form itself, the photo/receipt
 * uploads and every response stay on Google Forms, so registration load
 * never touches this site or the database. Responses keep arriving in the
 * same Google Sheet the subscription form sync already reads.
 */
export const REGISTER_FORM_EMBED_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSdyvVmwGLQaPMi2yaMgGV6P8KHxIx1nFwGerBXdPE-YIkZatg/viewform?embedded=true';

export const REGISTER_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSdyvVmwGLQaPMi2yaMgGV6P8KHxIx1nFwGerBXdPE-YIkZatg/viewform?usp=sharing';

/** Previous term form links still possibly stored in settings; they no longer win. */
export const SUPERSEDED_REGISTER_FORM_URLS = [
  'https://forms.gle/WiwQg75gb8uwsXA17',
  'https://docs.google.com/forms/d/e/1FAIpQLScBnGyLeO92csIBsMnQdtQ0rOici62Qt8rwriDdSup7zhgtJw/viewform',
  'https://docs.google.com/forms/d/e/1FAIpQLScBnGyLeO92csIBsMnQdtQ0rOici62Qt8rwriDdSup7zhgtJw/viewform?embedded=true',
];

export function isRegisterPath(pathname: string): boolean {
  return /^\/register\/?$/.test(String(pathname || ''));
}

/** Accept only Google Forms links; return embed + open URLs, else null. */
export function normalizeRegisterFormUrl(raw: string): { embedUrl: string; openUrl: string } | null {
  const value = String(raw || '').trim();
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:') return null;
  if (url.hostname === 'forms.gle') {
    if (!/^\/[\w-]+$/.test(url.pathname)) return null;
    return { embedUrl: value, openUrl: value };
  }
  if (url.hostname === 'docs.google.com' && /^\/forms\/d\/(e\/)?[\w-]+\/viewform$/.test(url.pathname)) {
    const embed = new URL(url.toString());
    embed.searchParams.set('embedded', 'true');
    const open = new URL(url.toString());
    open.searchParams.delete('embedded');
    return { embedUrl: embed.toString(), openUrl: open.toString() };
  }
  return null;
}
