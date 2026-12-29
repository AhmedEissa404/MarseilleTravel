/**
 * Draft persistence for the company document editor.
 *
 * The draft lives under a `marsilia_` key so the sign-out purge in
 * deviceData.ts removes it with the rest of the operational data — a
 * half-written company letter must not survive into the next user's session
 * on a shared device.
 */

export const DOCUMENT_DRAFT_KEY = 'marsilia_company_document_draft';

export const DOCUMENT_FONT_FAMILIES = ['Almarai', 'Cairo', 'Tajawal'] as const;
export type DocumentFontFamily = (typeof DOCUMENT_FONT_FAMILIES)[number];

export const DOCUMENT_BASE_FONT_SIZES = [11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36] as const;
export const DOCUMENT_LINE_HEIGHTS = [1.4, 1.6, 1.8, 2] as const;

export interface DocumentDraft {
  html: string;
  subject: string;
  recipient: string;
  docDate: string;
  baseFontSize: number;
  fontFamily: DocumentFontFamily;
  lineHeight: number;
  showDate: boolean;
  showFooter: boolean;
}

export const DEFAULT_DOCUMENT_DRAFT: DocumentDraft = {
  html: '',
  subject: '',
  recipient: '',
  docDate: '',
  baseFontSize: 13,
  fontFamily: 'Almarai',
  lineHeight: 1.6,
  showDate: true,
  showFooter: true,
};

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function oneOf<T extends number>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'number' && (allowed as readonly number[]).includes(value)
    ? (value as T)
    : fallback;
}

/** Parse a stored draft, falling back per-field so one bad value loses nothing else. */
export function parseDocumentDraft(raw: string | null | undefined): DocumentDraft {
  if (!raw) return { ...DEFAULT_DOCUMENT_DRAFT };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_DOCUMENT_DRAFT };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ...DEFAULT_DOCUMENT_DRAFT };
  }
  const d = data as Record<string, unknown>;
  return {
    html: text(d.html, 500_000),
    subject: text(d.subject, 300),
    recipient: text(d.recipient, 300),
    docDate: text(d.docDate, 120),
    baseFontSize: oneOf(d.baseFontSize, DOCUMENT_BASE_FONT_SIZES, DEFAULT_DOCUMENT_DRAFT.baseFontSize),
    fontFamily: (DOCUMENT_FONT_FAMILIES as readonly string[]).includes(d.fontFamily as string)
      ? (d.fontFamily as DocumentFontFamily)
      : DEFAULT_DOCUMENT_DRAFT.fontFamily,
    lineHeight: oneOf(d.lineHeight, DOCUMENT_LINE_HEIGHTS, DEFAULT_DOCUMENT_DRAFT.lineHeight),
    showDate: typeof d.showDate === 'boolean' ? d.showDate : true,
    showFooter: typeof d.showFooter === 'boolean' ? d.showFooter : true,
  };
}

export function serializeDocumentDraft(draft: DocumentDraft): string {
  return JSON.stringify(draft);
}

/** Arabic-friendly word count: whitespace-separated tokens containing a letter or digit. */
export function countWords(plainText: string): number {
  if (!plainText) return 0;
  return plainText.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}
