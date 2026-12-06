import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');
const outFile = path.join(distDir, 'env-config.json');

const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
const rawKey = (
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();

const allowSignupRaw = process.env.VITE_ALLOW_SIGNUP ?? process.env.ALLOW_SIGNUP;

const envPayload = {};
if (url) envPayload.VITE_SUPABASE_URL = url;

if (rawKey) {
  if (rawKey.startsWith('sb_secret_')) {
    console.warn('[ClassTime] Ignoring secret key in client runtime config; use publishable/anon key.');
  } else {
    envPayload.VITE_SUPABASE_ANON_KEY = rawKey;
  }
}

if (allowSignupRaw !== undefined && String(allowSignupRaw).trim() !== '') {
  envPayload.VITE_ALLOW_SIGNUP = String(allowSignupRaw).trim();
}

if (fs.existsSync(distDir)) {
  fs.writeFileSync(outFile, JSON.stringify(envPayload, null, 2) + '\n', 'utf8');
}
