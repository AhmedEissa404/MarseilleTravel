import { supabase } from './supabase';
import {
  REGISTER_FORM_EMBED_URL,
  REGISTER_FORM_URL,
  SUPERSEDED_REGISTER_FORM_URLS,
  normalizeRegisterFormUrl,
} from '../utils/registerForm';

export interface RegistrationFormLink { embedUrl: string; openUrl: string; rawUrl: string }

export async function fetchRegistrationFormLink(): Promise<RegistrationFormLink> {
  const fallback = { embedUrl: REGISTER_FORM_EMBED_URL, openUrl: REGISTER_FORM_URL, rawUrl: REGISTER_FORM_URL };
  if (!supabase) return fallback;
  try {
    const { data, error } = await supabase
      .from('registration_settings').select('form_url').eq('id', 'default').maybeSingle();
    if (error || !data?.form_url) return fallback;
    const normalized = normalizeRegisterFormUrl(data.form_url);
    if (!normalized) return fallback;
    // Current or previous-term stored link uses the new term form above.
    if (data.form_url === REGISTER_FORM_URL || SUPERSEDED_REGISTER_FORM_URLS.includes(data.form_url)) return fallback;
    return { ...normalized, rawUrl: data.form_url };
  } catch { return fallback; }
}

export async function saveRegistrationFormLink(rawUrl: string): Promise<boolean> {
  if (!supabase || !normalizeRegisterFormUrl(rawUrl)) return false;
  const { error } = await supabase.from('registration_settings').upsert({
    id: 'default', form_url: rawUrl.trim(), updated_at: new Date().toISOString(),
  });
  return !error;
}
