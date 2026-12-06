import { createClient } from '@supabase/supabase-js';

const STAY_SIGNED_IN_KEY = 'classtime_stay_signed_in';

let clientInstance = null;
let configuredFlag = false;
let allowSignupFlag = true;

function isValidSupabaseUrl(url) {
  return /^https?:\/\/.+/.test(url) && !url.includes('your-project-id');
}

function isValidSupabaseKey(key) {
  return (
    key.length > 10 &&
    !key.includes('your-supabase-anon') &&
    !key.startsWith('sb_secret_')
  );
}

export function getStaySignedInPreference() {
  try {
    return window.localStorage.getItem(STAY_SIGNED_IN_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setStaySignedInPreference(staySignedIn) {
  try {
    window.localStorage.setItem(STAY_SIGNED_IN_KEY, staySignedIn ? '1' : '0');
  } catch {
    // Ignore storage restriction errors
  }
}

const authStorageAdapter = {
  getItem(key) {
    try {
      const target = getStaySignedInPreference() ? window.localStorage : window.sessionStorage;
      return target.getItem(key) ?? window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      if (getStaySignedInPreference()) {
        window.localStorage.setItem(key, value);
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, value);
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage restriction errors
    }
  },
  removeItem(key) {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage restriction errors
    }
  }
};

async function fetchRuntimeEnv() {
  try {
    const res = await fetch('./env-config.json', { cache: 'no-store' });
    if (!res.ok) return {};
    const data = await res.json();
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

export async function initSupabase() {
  const runtimeEnv = await fetchRuntimeEnv();

  const rawUrl = String(
    runtimeEnv.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL || ''
  ).trim();

  const rawKey = String(
    runtimeEnv.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || ''
  ).trim();

  const rawAllowSignup =
    runtimeEnv.VITE_ALLOW_SIGNUP ?? import.meta.env.VITE_ALLOW_SIGNUP ?? 'true';

  allowSignupFlag = String(rawAllowSignup).toLowerCase() !== 'false';
  configuredFlag = isValidSupabaseUrl(rawUrl) && isValidSupabaseKey(rawKey);

  clientInstance = configuredFlag
    ? createClient(rawUrl, rawKey, {
        auth: {
          storage: authStorageAdapter,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      })
    : null;

  return {
    supabase: clientInstance,
    configured: configuredFlag,
    allowSignup: allowSignupFlag
  };
}

export function getSupabase() {
  return clientInstance;
}
