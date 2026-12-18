/**
 * Public student registration page (/register).
 *
 * The page is only a branded shell: the form itself, the photo/receipt
 * uploads and every response stay on Google Forms, so registration load
 * never touches this site or the database. Responses keep arriving in the
 * same Google Sheet the subscription form sync already reads.
 */
export const REGISTER_FORM_EMBED_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLScBnGyLeO92csIBsMnQdtQ0rOici62Qt8rwriDdSup7zhgtJw/viewform?embedded=true';

export const REGISTER_FORM_URL = 'https://forms.gle/WiwQg75gb8uwsXA17';

export function isRegisterPath(pathname: string): boolean {
  return /^\/register\/?$/.test(String(pathname || ''));
}
