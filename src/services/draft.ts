/**
 * A small draft store, so a screen can pick up where the person left off.
 *
 * Only "where I was" is kept — the driver and the week he was looking at — never
 * money, because money lives in the database and a stale copy of it on a device
 * is a trap. Each draft carries the time it was written so the screen can say
 * «فيه مسودة من ...» instead of silently jumping somewhere unexpected.
 */

import { toArabicDigits } from '../utils/arabic';

export interface StoredDraft<T> {
  value: T;
  savedAt: number;
}

/** A draft older than this is dropped instead of offered. */
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function saveDraft<T>(key: string, value: T): void {
  try {
    const stored: StoredDraft<T> = { value, savedAt: Date.now() };
    localStorage.setItem(key, JSON.stringify(stored));
  } catch {
    /* a full device or a private window: the screen still works without it */
  }
}

export function readDraft<T>(key: string): StoredDraft<T> | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft<T>;
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearDraft(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* nothing to do */
  }
}

/** «من ٥ دقايق» / «من ساعتين» / «من إمبارح» — plain Egyptian Arabic, Arabic digits. */
export function draftAgeText(savedAt: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - savedAt) / 60000));
  const n = (value: number) => toArabicDigits(value);

  if (minutes < 1) return 'من لحظة';
  if (minutes === 1) return 'من دقيقة';
  if (minutes === 2) return 'من دقيقتين';
  if (minutes <= 10) return `من ${n(minutes)} دقايق`;
  if (minutes < 60) return `من ${n(minutes)} دقيقة`;

  const hours = Math.round(minutes / 60);
  if (hours === 1) return 'من ساعة';
  if (hours === 2) return 'من ساعتين';
  if (hours <= 10) return `من ${n(hours)} ساعات`;
  if (hours < 24) return `من ${n(hours)} ساعة`;

  const days = Math.round(hours / 24);
  if (days === 1) return 'من إمبارح';
  if (days === 2) return 'من يومين';
  if (days <= 10) return `من ${n(days)} أيام`;
  return `من ${n(days)} يوم`;
}
