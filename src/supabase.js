import { createClient } from '@supabase/supabase-js';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

function isValidSupabaseUrl(url) {
  return /^https?:\/\/.+/.test(url) && !url.includes('your-project-id');
}

function isValidSupabaseKey(key) {
  return key.length > 10 && !key.includes('your-supabase-anon');
}

export const isSupabaseConfigured =
  isValidSupabaseUrl(rawUrl) && isValidSupabaseKey(rawKey);

export const allowSignup =
  String(import.meta.env.VITE_ALLOW_SIGNUP ?? 'true').toLowerCase() !== 'false';

export const supabase = isSupabaseConfigured
  ? createClient(rawUrl, rawKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;
