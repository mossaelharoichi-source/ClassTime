# ClassTime — Teaching Hours Tracker

A lightweight, mobile-first Progressive Web App (PWA) to track online English teaching hours and export weekly or monthly reports in **Excel (`.xlsx`)** and **PDF** (in **French** by default, or **English**).

No build tools, databases, or external packages are required — everything runs directly in any modern browser and persists locally across reloads and sessions.

## Files

- `index.html` — App layout and print/PDF report container
- `styles.css` — Mobile-first responsive styles and clean `@media print` PDF layout
- `app.js` — Student profile roster, `+` quick lesson logging, weekday calculation, filtering, summary, and JSON backup/restore
- `xlsx-export.js` — Self-contained pure-JS `.xlsx` (OOXML) generator
- `manifest.webmanifest` & `sw.js` — PWA manifest and offline Service Worker for home screen installation
- `icons/` — App icons (`180x180`, `192x192`, `512x512`, `SVG`)

## Option 1: Run Locally (Desktop & Phone on Same Wi-Fi)

Serve the folder over HTTP using any simple static server (for example Python, Node, or VS Code Live Server):

### Using Python (built-in)
```bash
cd ClassTime
python -m http.server 8000 --bind 0.0.0.0
```
- **On your computer:** open `http://localhost:8000` in Chrome.
- **On your phone (same Wi-Fi):** find your computer's local IP address (`ipconfig` on Windows, `ifconfig`/`ip addr` on macOS/Linux) and open `http://<YOUR-PC-IP>:8000` in Chrome or Safari.

### Using Node.js
```bash
npx serve . -l 8000
```

> **Note:** Opening `index.html` directly via `file://` also works for logging and exporting, though browsers require `http://localhost` or `https://` for Service Worker offline caching and full PWA home screen installation.

## Option 2: Deploy to a Free Web Host (Recommended for Mobile + PWA)

Because ClassTime is 100% static files, you can deploy it in under a minute over HTTPS (which enables full **"Install App" / "Add to Home Screen"** and offline use on mobile):

- **Netlify Drop:** Drag and drop the `ClassTime` folder onto [app.netlify.com/drop](https://app.netlify.com/drop).
- **GitHub Pages:** Push the folder to a GitHub repository and enable **Settings → Pages → Deploy from branch**.
- **Cloudflare Pages / Vercel:** Upload or connect the repository as a static site (no build command, output directory `.`).

## Add to Your Phone's Home Screen

- **Android (Google Chrome):** Open the hosted URL → tap the **⋮** menu → **Add to home screen** (or **Install app**).
- **iPhone / iPad (Safari):** Open the hosted URL → tap the **Share** button → **Add to Home Screen**.

## Exporting Individual Student Reports & Backups

- **Per-Student Reports:** Each student has their own individual report so you never mix students together when sharing a report. Tap **Report** directly on any student card (or pick the student in **Export Report For**) to export only that student's sessions.
- **Report Language:** Defaults to **Français** (`Date`, `Jour`, `Étudiant`, `Niveau`, `Heures`, `Total des heures`). Switch to **English** (`Date`, `Day`, `Student`, `Level`, `Hours`, `Total Hours`) anytime before exporting.
- **Excel (`.xlsx`):** Downloads a formatted left-to-right `.xlsx` spreadsheet for that specific student and selected date range (e.g., `rapport-sarah-martin-2026-12-01_2026-12-06.xlsx`).
- **PDF:** Opens the browser print dialog using a clean print layout for that student (hiding forms, student cards, filters, and buttons) — choose **Save as PDF**.
- **Moving between devices:** Use **Backup JSON** / **Restore** in the footer to transfer your saved students and sessions between your computer and phone.
