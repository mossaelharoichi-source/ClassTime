# ClassTime — Teaching Hours Tracker (Vite + Supabase)

A lightweight, mobile-first Progressive Web App (PWA) to track online English teaching hours, sync securely across devices with **Supabase Auth & Postgres (RLS)**, and export weekly or monthly reports in **Excel (`.xlsx`)** and **PDF** (in **French** by default, or **English**).

## Project Structure

- `index.html` — App layout, auth screens, and print/PDF report container
- `src/app.js` — Application UI logic, auth flow, reporting, and JSON backup/restore
- `src/store.js` — Supabase Postgres queries, cloud sync, and localStorage migration helper
- `src/supabase.js` — Vite-configured Supabase client (`VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY`)
- `src/xlsx-export.js` — Self-contained pure-JS `.xlsx` (OOXML) generator
- `src/styles.css` — Mobile-first responsive styles and clean `@media print` PDF layout
- `supabase/schema.sql` — Tables (`students`, `sessions`) and Row Level Security (RLS) policies
- `public/manifest.webmanifest` & `public/sw.js` — PWA manifest and Service Worker
- `public/icons/` — App icons (`180x180`, `192x192`, `512x512`, `SVG`)

## 1. Supabase Setup

1. Create a project in [Supabase](https://supabase.com/).
2. Open **SQL Editor** in your Supabase dashboard and run the contents of `supabase/schema.sql`.
3. Copy `.env.example` to `.env` and fill in your values from **Project Settings → API**:
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   VITE_ALLOW_SIGNUP=true
   ```
4. Once you create your personal account, you can set `VITE_ALLOW_SIGNUP=false` (and disable signups in Supabase **Authentication → Providers → Email** or **User Signups**) so only your account can sign in.

## 2. Run Locally

```bash
npm install
npm run dev
```

To expose it to your phone on the same Wi-Fi:
```bash
npm run dev -- --host
```

## 3. Build & Deploy

```bash
npm run build
```

Deploy the project to **Vercel**, **Netlify**, or **Cloudflare Pages** (build command: `npm run build`, output directory: `dist`) and add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_ALLOW_SIGNUP` in your hosting provider's Environment Variables.
