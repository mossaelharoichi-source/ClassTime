const THEME_STORAGE_KEY = 'classtime_theme_v1';

export const PRESET_THEMES = [
  { id: 'blue', label: 'Royal Blue', primary: '#1e40af', dark: '#1e3a8a', accent: '#047857' },
  { id: 'emerald', label: 'Emerald', primary: '#047857', dark: '#065f46', accent: '#0f766e' },
  { id: 'indigo', label: 'Indigo', primary: '#4338ca', dark: '#312e81', accent: '#6d28d9' },
  { id: 'rose', label: 'Rose', primary: '#be123c', dark: '#881337', accent: '#9f1239' },
  { id: 'amber', label: 'Amber', primary: '#b45309', dark: '#78350f', accent: '#047857' },
  { id: 'slate', label: 'Slate', primary: '#1e293b', dark: '#0f172a', accent: '#0f766e' }
];

function normalizeHex(hex) {
  const cleaned = String(hex || '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(cleaned)) return cleaned;
  return null;
}

export function hexToRgb(hex) {
  const valid = normalizeHex(hex) || '#1e40af';
  return [
    parseInt(valid.slice(1, 3), 16),
    parseInt(valid.slice(3, 5), 16),
    parseInt(valid.slice(5, 7), 16)
  ];
}

function rgbToHex([r, g, b]) {
  return (
    '#' +
    [r, g, b]
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixRgb(a, b, weightB) {
  const w = Math.max(0, Math.min(1, weightB));
  return [
    Math.round(a[0] * (1 - w) + b[0] * w),
    Math.round(a[1] * (1 - w) + b[1] * w),
    Math.round(a[2] * (1 - w) + b[2] * w)
  ];
}

function getRelativeLuminance([r, g, b]) {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function resolveTheme(selection) {
  const preset = selection && selection.id
    ? PRESET_THEMES.find((t) => t.id === selection.id)
    : null;

  const isCustom = !preset && selection && normalizeHex(selection.customHex);
  const primaryHex = preset
    ? preset.primary
    : isCustom
      ? normalizeHex(selection.customHex)
      : PRESET_THEMES[0].primary;

  const primaryRgb = hexToRgb(primaryHex);
  const darkRgb = preset
    ? hexToRgb(preset.dark)
    : mixRgb(primaryRgb, [15, 23, 42], 0.3);
  const darkHex = rgbToHex(darkRgb);

  const white = [255, 255, 255];
  const softRgb = mixRgb(primaryRgb, white, 0.92);
  const softBorderRgb = mixRgb(primaryRgb, white, 0.72);
  const accentRgb = preset ? hexToRgb(preset.accent) : primaryRgb;
  const accentSoftRgb = mixRgb(accentRgb, white, 0.9);

  // Pick dark or light text for high readability on primary / dark surfaces
  const onPrimaryRgb = getRelativeLuminance(primaryRgb) > 0.45 ? [15, 23, 42] : [255, 255, 255];
  const onDarkRgb = getRelativeLuminance(darkRgb) > 0.45 ? [15, 23, 42] : [255, 255, 255];

  return {
    id: preset ? preset.id : isCustom ? 'custom' : PRESET_THEMES[0].id,
    label: preset ? preset.label : isCustom ? 'Custom' : PRESET_THEMES[0].label,
    primary: primaryHex,
    dark: darkHex,
    soft: rgbToHex(softRgb),
    softBorder: rgbToHex(softBorderRgb),
    accent: rgbToHex(accentRgb),
    accentSoft: rgbToHex(accentSoftRgb),
    onPrimary: rgbToHex(onPrimaryRgb),
    onDark: rgbToHex(onDarkRgb),
    primaryRgb,
    darkRgb,
    softRgb,
    softBorderRgb,
    accentRgb,
    onPrimaryRgb,
    onDarkRgb
  };
}

export function loadSavedThemeSelection() {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return { id: 'blue', customHex: '#1e40af' };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        id: typeof parsed.id === 'string' ? parsed.id : 'blue',
        customHex: normalizeHex(parsed.customHex) || '#1e40af'
      };
    }
  } catch {
    // Ignore storage access errors
  }
  return { id: 'blue', customHex: '#1e40af' };
}

export function saveThemeSelection(selection) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(selection));
  } catch {
    // Ignore storage access errors
  }
}

export function applyThemeToDocument(selection) {
  const theme = resolveTheme(selection);
  const root = document.documentElement;
  const [r, g, b] = theme.primaryRgb;

  root.style.setProperty('--primary', theme.primary);
  root.style.setProperty('--primary-hover', theme.dark);
  root.style.setProperty('--primary-dark', theme.dark);
  root.style.setProperty('--primary-soft', theme.soft);
  root.style.setProperty('--primary-border', theme.softBorder);
  root.style.setProperty('--primary-ring', `rgba(${r}, ${g}, ${b}, 0.16)`);
  root.style.setProperty('--primary-contrast', theme.onPrimary);
  root.style.setProperty('--accent', theme.accent);
  root.style.setProperty('--accent-soft', theme.accentSoft);
  root.style.setProperty('--summary-gradient', `linear-gradient(135deg, ${theme.dark} 0%, ${theme.primary} 100%)`);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme.dark);
  }

  return theme;
}
