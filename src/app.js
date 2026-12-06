import { downloadXlsxReport } from './xlsx-export.js';
import { downloadPdfReport, sharePdfReport } from './pdf-export.js';
import { downloadBlob } from './download.js';
import {
  PRESET_THEMES,
  loadSavedThemeSelection,
  saveThemeSelection,
  applyThemeToDocument
} from './theme.js';
import {
  UI_STRINGS,
  loadSavedUiLang,
  saveUiLang,
  applyUiLang
} from './i18n.js';
import {
  initSupabase,
  getSupabase,
  getStaySignedInPreference,
  setStaySignedInPreference
} from './supabase.js';
import {
  isValidSessionRecord,
  isValidStudentRecord,
  fetchCloudData,
  createStudentRecord,
  updateStudentRecord,
  deleteStudentRecord,
  createSessionRecord,
  updateSessionRecord,
  deleteSessionRecord,
  importRecordsToCloud
} from './store.js';
import {
  isOfflineLikeError,
  loadCloudCache,
  saveCloudCache,
  loadOfflineQueue,
  enqueueOfflineOp,
  flushOfflineQueue,
  makeTempId,
  isTempId
} from './offline-queue.js';

const PROFILE_STORAGE_KEY = 'classtime_profile_v1';
const ALL_STUDENTS_EXPORT_VALUE = '__ALL__';

const WEEKDAYS = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  fr: ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
};

const REPORT_I18N = {
  fr: {
    title: "Rapport des heures d'enseignement",
    summaryTitle: "Résumé mensuel des heures d'enseignement",
    headers: ['Date', 'Jour', 'Étudiant', 'Niveau', 'Heures'],
    summaryHeaders: ['Étudiant', 'Niveau', 'Séances', 'Part', 'Heures'],
    totalLabel: 'Total des heures',
    sessionsLabel: 'Nombre de séances',
    periodLabel: 'Période',
    studentLabel: 'Étudiant',
    summaryScopeLabel: 'Portée',
    studentsCountWord: 'étudiants actifs',
    generatedLabel: 'Généré le',
    allDates: 'Toutes les dates',
    fromDate: 'À partir du',
    toDate: "Jusqu'au",
    rangeJoin: 'au',
    empty: 'Aucune séance enregistrée sur cette période.',
    statusLabels: { completed: '', absent: 'Absent', cancelled: 'Annulée' },
    filePrefix: 'rapport',
    summaryFilePrefix: 'resume-etudiants',
    formatDate: (iso) => {
      const parts = iso.split('-');
      return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
    }
  },
  en: {
    title: 'Teaching Hours Report',
    summaryTitle: 'All Students Teaching Summary',
    headers: ['Date', 'Day', 'Student', 'Level', 'Hours'],
    summaryHeaders: ['Student', 'Level', 'Sessions', 'Share', 'Hours'],
    totalLabel: 'Total Hours',
    sessionsLabel: 'Total Sessions',
    periodLabel: 'Period',
    studentLabel: 'Student',
    summaryScopeLabel: 'Scope',
    studentsCountWord: 'active students',
    generatedLabel: 'Generated on',
    allDates: 'All dates',
    fromDate: 'From',
    toDate: 'To',
    rangeJoin: 'to',
    empty: 'No sessions recorded in this period.',
    statusLabels: { completed: '', absent: 'Absent', cancelled: 'Cancelled' },
    filePrefix: 'teaching-hours',
    summaryFilePrefix: 'all-students-summary',
    formatDate: (iso) => iso
  }
};

// DOM References — App Shell & Auth Views
const userControls = document.getElementById('user-controls');
const userEmailBadge = document.getElementById('user-email-badge');
const signOutBtn = document.getElementById('sign-out-btn');
const uiLangButtons = Array.from(document.querySelectorAll('.ui-lang-btn'));
const setupView = document.getElementById('setup-view');
const loadingView = document.getElementById('loading-view');
const authView = document.getElementById('auth-view');
const authHeading = document.getElementById('auth-heading');
const authTabs = document.getElementById('auth-tabs');
const authTabSignin = document.getElementById('auth-tab-signin');
const authTabSignup = document.getElementById('auth-tab-signup');
const authForm = document.getElementById('auth-form');
const authEmail = document.getElementById('auth-email');
const authPassword = document.getElementById('auth-password');
const authRemember = document.getElementById('auth-remember');
const authError = document.getElementById('auth-error');
const authInfo = document.getElementById('auth-info');
const authSubmitBtn = document.getElementById('auth-submit-btn');
const appMain = document.getElementById('app-main');
const appFooter = document.getElementById('app-footer');
const syncStatusNote = document.getElementById('sync-status-note');
const syncNowBtn = document.getElementById('sync-now-btn');
const themeSwatchesEl = document.getElementById('theme-swatches');
const themeCustomWrap = document.getElementById('theme-custom-wrap');
const customThemeInput = document.getElementById('custom-theme-input');
const themeActiveLabel = document.getElementById('theme-active-label');
const openSettingsBtn = document.getElementById('open-settings-btn');

// DOM References — Students Roster
const studentsCountBadge = document.getElementById('students-count-badge');
const toggleNewStudentBtn = document.getElementById('toggle-new-student-btn');
const newStudentForm = document.getElementById('new-student-form');
const newStudentName = document.getElementById('new-student-name');
const newStudentLevel = document.getElementById('new-student-level');
const studentFormError = document.getElementById('student-form-error');
const cancelNewStudentBtn = document.getElementById('cancel-new-student-btn');
const saveStudentBtn = document.getElementById('save-student-btn');
const studentSearchWrap = document.getElementById('student-search-wrap');
const studentSearchInput = document.getElementById('student-search-input');
const studentsEmpty = document.getElementById('students-empty');
const studentsList = document.getElementById('students-list');

// DOM References — Log / Edit Lesson Modal
const logLessonDialog = document.getElementById('log-lesson-dialog');
const lessonForm = document.getElementById('lesson-form');
const modalStudentAvatar = document.getElementById('modal-student-avatar');
const logLessonTitle = document.getElementById('log-lesson-title');
const modalStudentSubtitle = document.getElementById('modal-student-subtitle');
const closeLessonModalBtn = document.getElementById('close-lesson-modal-btn');
const cancelLessonBtn = document.getElementById('cancel-lesson-btn');
const saveAddAnotherBtn = document.getElementById('save-add-another-btn');
const saveLessonBtn = document.getElementById('save-lesson-btn');
const entryDate = document.getElementById('entry-date');
const entryPrevMonthBtn = document.getElementById('entry-prev-month-btn');
const entryWeekday = document.getElementById('entry-weekday');
const entryHours = document.getElementById('entry-hours');
const entryLevel = document.getElementById('entry-level');
const entryStatusRadios = Array.from(document.querySelectorAll('input[name="entry-status"]'));
const quickHoursBtns = Array.from(document.querySelectorAll('.quick-hours .chip'));
const lessonCreatedMeta = document.getElementById('lesson-created-meta');
const lessonDangerZone = document.getElementById('lesson-danger-zone');
const deleteSessionInModalBtn = document.getElementById('delete-session-in-modal-btn');
const formError = document.getElementById('form-error');

// DOM References — Per-Student Report Modal
const studentReportDialog = document.getElementById('student-report-dialog');
const reportStudentAvatar = document.getElementById('report-student-avatar');
const studentReportTitle = document.getElementById('student-report-title');
const reportStudentSubtitle = document.getElementById('report-student-subtitle');
const closeReportModalBtn = document.getElementById('close-report-modal-btn');
const reportPresetBtns = Array.from(document.querySelectorAll('.report-preset-chip'));
const reportFromInput = document.getElementById('report-from');
const reportToInput = document.getElementById('report-to');
const reportPreviewHours = document.getElementById('report-preview-hours');
const reportPreviewCount = document.getElementById('report-preview-count');
const modalReportLangRadios = Array.from(document.querySelectorAll('input[name="modal-report-lang"]'));
const modalExportXlsxBtn = document.getElementById('modal-export-xlsx-btn');
const modalExportPdfBtn = document.getElementById('modal-export-pdf-btn');
const modalSharePdfBtn = document.getElementById('modal-share-pdf-btn');

// DOM References — Edit Student Modal
const editStudentDialog = document.getElementById('edit-student-dialog');
const editStudentForm = document.getElementById('edit-student-form');
const editStudentName = document.getElementById('edit-student-name');
const editStudentLevel = document.getElementById('edit-student-level');
const editStudentError = document.getElementById('edit-student-error');
const closeEditStudentBtn = document.getElementById('close-edit-student-btn');
const cancelEditStudentBtn = document.getElementById('cancel-edit-student-btn');
const removeStudentBtn = document.getElementById('remove-student-btn');
const saveStudentEditBtn = editStudentForm.querySelector('button[type="submit"]');

// DOM References — Report & Goal Settings Modal
const settingsDialog = document.getElementById('settings-dialog');
const settingsForm = document.getElementById('settings-form');
const settingTeacherName = document.getElementById('setting-teacher-name');
const settingTeacherNote = document.getElementById('setting-teacher-note');
const settingMonthlyGoal = document.getElementById('setting-monthly-goal');
const closeSettingsBtn = document.getElementById('close-settings-btn');
const cancelSettingsBtn = document.getElementById('cancel-settings-btn');
const saveSettingsBtn = document.getElementById('save-settings-btn');

// DOM References — Filters, Summary, Table, Print
const presetBtns = Array.from(document.querySelectorAll('.preset-group .chip:not(.report-preset-chip)'));
const filterFrom = document.getElementById('filter-from');
const filterTo = document.getElementById('filter-to');
const filterStudent = document.getElementById('filter-student');
const filterStudentList = document.getElementById('filter-student-list');
const exportStudentSelect = document.getElementById('export-student');
const exportError = document.getElementById('export-error');
const resetFiltersBtn = document.getElementById('reset-filters-btn');
const showAllBtn = document.getElementById('show-all-btn');

const summaryHours = document.getElementById('summary-hours');
const summaryCount = document.getElementById('summary-count');
const summaryWeekHours = document.getElementById('summary-week-hours');
const summaryMeta = document.getElementById('summary-meta');
const summaryGoalBtn = document.getElementById('summary-goal-btn');
const goalProgressWrap = document.getElementById('goal-progress-wrap');
const goalProgressText = document.getElementById('goal-progress-text');
const goalProgressFill = document.getElementById('goal-progress-fill');

const emptyState = document.getElementById('empty-state');
const emptyStateTitle = document.getElementById('empty-state-title');
const emptyStateHint = document.getElementById('empty-state-hint');
const tableWrap = document.getElementById('table-wrap');
const sessionsTbody = document.getElementById('sessions-tbody');
const printReportEl = document.getElementById('print-report');

const reportLangRadios = Array.from(document.querySelectorAll('input[name="report-lang"]'));
const exportXlsxBtn = document.getElementById('export-xlsx-btn');
const exportPdfBtn = document.getElementById('export-pdf-btn');
const sharePdfBtn = document.getElementById('share-pdf-btn');

// Delete Session Dialog
const deleteDialog = document.getElementById('delete-dialog');
const deleteDialogDesc = document.getElementById('delete-dialog-desc');
const cancelDeleteBtn = document.getElementById('cancel-delete-btn');
const confirmDeleteBtn = document.getElementById('confirm-delete-btn');

const backupExportBtn = document.getElementById('backup-export-btn');
const backupImportBtn = document.getElementById('backup-import-btn');
const backupImportInput = document.getElementById('backup-import-input');
const installBtn = document.getElementById('install-btn');
const toastEl = document.getElementById('toast');

// State
let currentUser = null;
let authMode = 'signin';
let signupAllowed = true;
let students = [];
let sessions = [];
let isSyncing = false;
let activeStudentForLesson = null;
let editingSession = null;
let activeStudentForEdit = null;
let activeStudentForReport = null;
let pendingDeleteId = null;
let toastTimer = null;
let deferredInstallPrompt = null;
let themeSelection = loadSavedThemeSelection();
let currentTheme = applyThemeToDocument(themeSelection);
let currentUiLang = loadSavedUiLang();
let uiDict = applyUiLang(currentUiLang);
let teacherProfile = loadSavedProfile();
const themeSwatchButtons = [];

function loadSavedProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return { teacherName: '', teacherNote: '', monthlyGoal: 0 };
    const parsed = JSON.parse(raw);
    return {
      teacherName: String(parsed?.teacherName || '').trim(),
      teacherNote: String(parsed?.teacherNote || '').trim(),
      monthlyGoal: Number(parsed?.monthlyGoal) > 0 ? Number(parsed.monthlyGoal) : 0
    };
  } catch {
    return { teacherName: '', teacherNote: '', monthlyGoal: 0 };
  }
}

function saveProfile(profile) {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage restriction errors
  }
}

function syncProfileToCloud() {
  if (!currentUser) return;
  const supabase = getSupabase();
  if (!supabase) return;
  supabase.auth
    .updateUser({
      data: {
        classtime_theme: themeSelection,
        classtime_profile: teacherProfile,
        classtime_ui_lang: currentUiLang
      }
    })
    .catch(() => {});
}

// Date Utilities (local timezone safe)
function toIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

function getTodayIso() {
  return toIsoDate(new Date());
}

function getMonthStartIso(date = new Date()) {
  return toIsoDate(new Date(date.getFullYear(), date.getMonth(), 1));
}

function getWeekRange() {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return { from: toIsoDate(monday), to: toIsoDate(sunday) };
}

function getPrevMonthRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const end = new Date(now.getFullYear(), now.getMonth(), 0);
  return { from: toIsoDate(start), to: toIsoDate(end) };
}

function getWeekdayName(iso, lang = 'en') {
  const dt = parseIsoDate(iso);
  if (!dt) return '';
  return (WEEKDAYS[lang] || WEEKDAYS.en)[dt.getDay()];
}

function formatHours(value) {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

function isCompletedSession(s) {
  return !s.status || s.status === 'completed';
}

function sumTaughtHours(list) {
  const totalHundredths = list.reduce(
    (acc, item) => acc + (isCompletedSession(item) ? Math.round(Number(item.hours) * 100) : 0),
    0
  );
  return totalHundredths / 100;
}

function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function slugifyName(name) {
  const normalized = String(name || 'student')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return normalized || 'student';
}

function getSelectedRadioValue(radios, fallback = 'fr') {
  const checked = radios.find((r) => r.checked);
  return checked ? checked.value : fallback;
}

function setRadioValue(radios, value) {
  radios.forEach((r) => {
    r.checked = r.value === value;
  });
}

function normalizeNumericText(raw) {
  return String(raw || '')
    .trim()
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u066b,]/g, '.');
}

// UI Language & Theme Helpers
function setUiLanguage(lang, { syncCloud = true } = {}) {
  currentUiLang = lang === 'fr' || lang === 'ar' ? lang : 'en';
  saveUiLang(currentUiLang);
  uiDict = applyUiLang(currentUiLang);
  uiLangButtons.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.uiLang === currentUiLang);
  });
  updateSyncStatusText();
  render();
  if (syncCloud) syncProfileToCloud();
}

function updateThemePickerUI() {
  themeActiveLabel.textContent = currentTheme.label;
  customThemeInput.value = currentTheme.primary;
  themeCustomWrap.classList.toggle('is-active', currentTheme.id === 'custom');

  themeSwatchButtons.forEach(({ btn, id }) => {
    const active = currentTheme.id === id;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });
}

function selectTheme(nextSelection, { syncCloud = true } = {}) {
  themeSelection = {
    id: nextSelection.id || 'blue',
    customHex: nextSelection.customHex || themeSelection.customHex || '#1e40af'
  };
  currentTheme = applyThemeToDocument(themeSelection);
  saveThemeSelection(themeSelection);
  updateThemePickerUI();
  if (syncCloud) syncProfileToCloud();
}

function initThemePicker() {
  for (const preset of PRESET_THEMES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-swatch';
    btn.style.backgroundColor = preset.primary;
    btn.title = preset.label;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-label', `${preset.label} theme`);
    btn.addEventListener('click', () => selectTheme({ id: preset.id, customHex: preset.primary }));
    themeSwatchesEl.insertBefore(btn, themeCustomWrap);
    themeSwatchButtons.push({ btn, id: preset.id });
  }

  customThemeInput.addEventListener('input', (e) => {
    selectTheme({ id: 'custom', customHex: e.target.value }, { syncCloud: false });
  });
  customThemeInput.addEventListener('change', (e) => {
    selectTheme({ id: 'custom', customHex: e.target.value }, { syncCloud: true });
  });

  updateThemePickerUI();
}

function updateSyncStatusText(forcedText = '') {
  if (!syncStatusNote) return;
  if (forcedText) {
    syncStatusNote.textContent = forcedText;
    return;
  }
  const pendingCount = currentUser ? loadOfflineQueue(currentUser.id).length : 0;
  if (pendingCount > 0) {
    syncStatusNote.textContent = uiDict.statusSyncPending(pendingCount);
  } else if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    syncStatusNote.textContent = uiDict.offlineMode;
  } else {
    syncStatusNote.textContent = uiDict.syncedCloud;
  }
}

// App Screen & Auth Helpers
function setAppScreen(screen) {
  setupView.hidden = screen !== 'setup';
  loadingView.hidden = screen !== 'loading';
  authView.hidden = screen !== 'auth';
  const inApp = screen === 'app';
  appMain.hidden = !inApp;
  appFooter.hidden = !inApp;
  userControls.hidden = !inApp;
}

function setAuthMode(mode) {
  authMode = !signupAllowed ? 'signin' : mode;
  clearError(authError);
  clearError(authInfo);

  const isSignup = authMode === 'signup';
  authTabSignin.classList.toggle('is-active', !isSignup);
  authTabSignup.classList.toggle('is-active', isSignup);
  authTabSignin.setAttribute('aria-selected', String(!isSignup));
  authTabSignup.setAttribute('aria-selected', String(isSignup));
  authHeading.textContent = isSignup ? 'Create ClassTime Account' : 'Sign In to ClassTime';
  authSubmitBtn.textContent = isSignup ? 'Create Account' : 'Sign In';
  authPassword.autocomplete = isSignup ? 'new-password' : 'current-password';
}

async function syncFromCloud({ silent = false } = {}) {
  if (!currentUser || isSyncing) return;
  isSyncing = true;
  syncNowBtn.disabled = true;
  updateSyncStatusText(uiDict.syncingCloud);

  try {
    const flushed = await flushOfflineQueue(currentUser.id);
    if (flushed.pausedOffline) {
      throw new Error('Offline');
    }

    const data = await fetchCloudData();
    students = data.students;
    sessions = data.sessions;
    saveCloudCache(currentUser.id, students, sessions);
    updateSyncStatusText();
    render();
    if (flushed.processed > 0) {
      showToast(`Synced ${flushed.processed} offline ${flushed.processed === 1 ? 'change' : 'changes'}`);
    } else if (!silent) {
      showToast(uiDict.syncedCloud);
    }
  } catch (err) {
    if (isOfflineLikeError(err)) {
      const cached = loadCloudCache(currentUser.id);
      if (cached && students.length === 0 && sessions.length === 0) {
        students = cached.students;
        sessions = cached.sessions;
      }
      updateSyncStatusText();
      render();
      if (!silent) showToast(uiDict.offlineMode);
    } else {
      updateSyncStatusText(err?.message || 'Sync error');
      showToast(err?.message || 'Could not sync with Supabase');
    }
  } finally {
    isSyncing = false;
    syncNowBtn.disabled = false;
  }
}

async function enterSignedInState(user) {
  currentUser = user;
  userEmailBadge.textContent = user.email || 'Signed in';

  const meta = user.user_metadata || {};
  if (meta.classtime_theme && typeof meta.classtime_theme === 'object') {
    selectTheme(meta.classtime_theme, { syncCloud: false });
  }
  if (meta.classtime_profile && typeof meta.classtime_profile === 'object') {
    teacherProfile = {
      teacherName: String(meta.classtime_profile.teacherName || '').trim(),
      teacherNote: String(meta.classtime_profile.teacherNote || '').trim(),
      monthlyGoal: Number(meta.classtime_profile.monthlyGoal) > 0 ? Number(meta.classtime_profile.monthlyGoal) : 0
    };
    saveProfile(teacherProfile);
  }
  if (meta.classtime_ui_lang) {
    setUiLanguage(meta.classtime_ui_lang, { syncCloud: false });
  }

  const cached = loadCloudCache(user.id);
  if (cached) {
    students = cached.students;
    sessions = cached.sessions;
    render();
    setAppScreen('app');
    syncFromCloud({ silent: true });
    return;
  }

  setAppScreen('loading');
  await syncFromCloud({ silent: true });
  setAppScreen('app');
}

function enterSignedOutState() {
  currentUser = null;
  students = [];
  sessions = [];
  userEmailBadge.textContent = '';
  closeDialog(logLessonDialog);
  closeDialog(studentReportDialog);
  closeDialog(editStudentDialog);
  closeDialog(settingsDialog);
  closeDialog(deleteDialog);
  authRemember.checked = getStaySignedInPreference();
  setAuthMode('signin');
  setAppScreen('auth');
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  const supabase = getSupabase();
  if (!supabase) return;

  clearError(authError);
  clearError(authInfo);

  const email = authEmail.value.trim();
  const password = authPassword.value;

  if (!email) {
    showError(authError, 'Please enter your email address.');
    authEmail.focus();
    return;
  }
  if (!password || password.length < 6) {
    showError(authError, 'Password must be at least 6 characters.');
    authPassword.focus();
    return;
  }

  setStaySignedInPreference(authRemember.checked);
  authSubmitBtn.disabled = true;
  authSubmitBtn.textContent = authMode === 'signup' ? 'Creating account...' : 'Signing in...';

  try {
    if (authMode === 'signup') {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) throw error;

      if (data.session && data.user) {
        await enterSignedInState(data.user);
        showToast('Account created & signed in');
      } else {
        setAuthMode('signin');
        showError(
          authInfo,
          'Account created! Check your email to confirm your address, then sign in.'
        );
      }
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (data.user) {
        await enterSignedInState(data.user);
        showToast('Signed in');
      }
    }
    authPassword.value = '';
  } catch (err) {
    showError(authError, err?.message || 'Authentication failed.');
  } finally {
    authSubmitBtn.disabled = false;
    authSubmitBtn.textContent = authMode === 'signup' ? 'Create Account' : 'Sign In';
  }
}

async function handleSignOut() {
  const supabase = getSupabase();
  if (!supabase) return;
  signOutBtn.disabled = true;
  try {
    await supabase.auth.signOut();
    enterSignedOutState();
    showToast('Signed out');
  } catch (err) {
    showToast(err?.message || 'Could not sign out');
  } finally {
    signOutBtn.disabled = false;
  }
}

// Known students list (roster + any historical sessions)
function getAllReportableStudents() {
  const byKey = new Map();
  for (const st of students) {
    byKey.set(st.name.trim().toLowerCase(), {
      id: st.id,
      name: st.name.trim(),
      level: st.level || ''
    });
  }
  for (const s of sessions) {
    const key = s.student.trim().toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, {
        id: s.studentId || '',
        name: s.student.trim(),
        level: ''
      });
    }
  }
  return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name));
}

function sessionMatchesStudent(session, student) {
  if (!student) return false;
  if (student.id && session.studentId && session.studentId === student.id) return true;
  return session.student.trim().toLowerCase() === student.name.trim().toLowerCase();
}

function getSessionsInRange(from, to, order = 'asc') {
  const list = sessions.filter((s) => {
    if (from && s.date < from) return false;
    if (to && s.date > to) return false;
    return true;
  });

  list.sort((a, b) => {
    const dateCmp = order === 'asc'
      ? a.date.localeCompare(b.date)
      : b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return order === 'asc'
      ? (a.createdAt || '').localeCompare(b.createdAt || '')
      : (b.createdAt || '').localeCompare(a.createdAt || '');
  });
  return list;
}

function getSessionsForStudent(student, from, to, order = 'asc') {
  return getSessionsInRange(from, to, order).filter((s) => sessionMatchesStudent(s, student));
}

function getFilteredSessions(order = 'desc') {
  const query = filterStudent.value.trim().toLowerCase();
  return getSessionsInRange(filterFrom.value, filterTo.value, order).filter(
    (s) => !query || s.student.toLowerCase().includes(query)
  );
}

function updateEntryWeekday() {
  const name = getWeekdayName(entryDate.value, 'en');
  entryWeekday.textContent = name || 'Invalid date';
}

function syncQuickHourChips() {
  const raw = normalizeNumericText(entryHours.value);
  const val = parseFloat(raw);
  quickHoursBtns.forEach((btn) => {
    const btnVal = parseFloat(btn.dataset.hours);
    btn.classList.toggle('is-active', Number.isFinite(val) && val === btnVal);
  });
}

function detectPreset(from, to) {
  const today = getTodayIso();
  const monthStart = getMonthStartIso();
  const week = getWeekRange();
  const prevMonth = getPrevMonthRange();

  if (from === monthStart && to === today) return 'month';
  if (from === week.from && to === week.to) return 'week';
  if (from === prevMonth.from && to === prevMonth.to) return 'prev-month';
  if (!from && !to) return 'all';
  return '';
}

function syncPresetHighlight() {
  const activePreset = detectPreset(filterFrom.value, filterTo.value);
  presetBtns.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.preset === activePreset);
  });

  const isDefault = activePreset === 'month' && !filterStudent.value.trim();
  resetFiltersBtn.hidden = isDefault;
}

function refreshStudentSelectors() {
  const allStudents = getAllReportableStudents();

  filterStudentList.innerHTML = '';
  for (const st of allStudents) {
    const opt = document.createElement('option');
    opt.value = st.name;
    filterStudentList.appendChild(opt);
  }

  const previousExportVal = exportStudentSelect.value;
  exportStudentSelect.innerHTML = '';

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = allStudents.length === 0
    ? 'No students available yet'
    : 'Select a student...';
  exportStudentSelect.appendChild(placeholder);

  if (allStudents.length > 0) {
    const allOpt = document.createElement('option');
    allOpt.value = ALL_STUDENTS_EXPORT_VALUE;
    allOpt.textContent = uiDict.allStudentsSummaryOpt;
    exportStudentSelect.appendChild(allOpt);
  }

  for (const st of allStudents) {
    const opt = document.createElement('option');
    opt.value = st.name;
    opt.textContent = st.level ? `${st.name} (${st.level})` : st.name;
    exportStudentSelect.appendChild(opt);
  }

  const filterQ = filterStudent.value.trim().toLowerCase();
  if (filterQ) {
    const exact = allStudents.find((st) => st.name.toLowerCase() === filterQ);
    const partial = allStudents.filter((st) => st.name.toLowerCase().includes(filterQ));
    if (exact) {
      exportStudentSelect.value = exact.name;
    } else if (partial.length === 1) {
      exportStudentSelect.value = partial[0].name;
    } else if (
      previousExportVal === ALL_STUDENTS_EXPORT_VALUE ||
      allStudents.some((st) => st.name === previousExportVal)
    ) {
      exportStudentSelect.value = previousExportVal;
    }
  } else if (
    previousExportVal === ALL_STUDENTS_EXPORT_VALUE ||
    allStudents.some((st) => st.name === previousExportVal)
  ) {
    exportStudentSelect.value = previousExportVal;
  } else if (allStudents.length > 0) {
    exportStudentSelect.value = ALL_STUDENTS_EXPORT_VALUE;
  }
}

// Render Students Roster
function renderStudents() {
  studentsCountBadge.textContent = String(students.length);

  if (students.length === 0) {
    newStudentForm.hidden = false;
    cancelNewStudentBtn.hidden = true;
    toggleNewStudentBtn.hidden = true;
    studentSearchWrap.hidden = true;
    studentsEmpty.hidden = false;
    studentsList.innerHTML = '';
    return;
  }

  toggleNewStudentBtn.hidden = false;
  cancelNewStudentBtn.hidden = false;
  studentsEmpty.hidden = true;
  studentSearchWrap.hidden = students.length < 5;

  const searchQ = studentSearchInput.value.trim().toLowerCase();
  const from = filterFrom.value;
  const to = filterTo.value;

  const statsByKey = new Map();
  for (const s of sessions) {
    if (from && s.date < from) continue;
    if (to && s.date > to) continue;
    const key = s.studentId || s.student.trim().toLowerCase();
    const entry = statsByKey.get(key) || { hundredths: 0, count: 0 };
    if (isCompletedSession(s)) {
      entry.hundredths += Math.round(Number(s.hours) * 100);
    }
    entry.count += 1;
    statsByKey.set(key, entry);
  }

  const sortedStudents = [...students]
    .filter((st) => {
      if (!searchQ) return true;
      return (
        st.name.toLowerCase().includes(searchQ) ||
        (st.level && st.level.toLowerCase().includes(searchQ))
      );
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  studentsList.innerHTML = '';

  if (sortedStudents.length === 0) {
    const noMatch = document.createElement('p');
    noMatch.className = 'students-empty';
    noMatch.textContent = 'No students match your search.';
    studentsList.appendChild(noMatch);
    return;
  }

  for (const student of sortedStudents) {
    const card = document.createElement('div');
    card.className = 'student-card';
    card.setAttribute('role', 'listitem');

    const main = document.createElement('div');
    main.className = 'student-main';

    const avatar = document.createElement('span');
    avatar.className = 'student-avatar';
    avatar.textContent = getInitials(student.name);

    const info = document.createElement('div');
    info.className = 'student-info';

    const nameEl = document.createElement('p');
    nameEl.className = 'student-name';
    nameEl.textContent = student.name;

    const metaEl = document.createElement('div');
    metaEl.className = 'student-meta';

    if (student.level) {
      const levelTag = document.createElement('span');
      levelTag.className = 'level-tag';
      levelTag.textContent = student.level;
      metaEl.appendChild(levelTag);
    }

    const stat =
      statsByKey.get(student.id) ||
      statsByKey.get(student.name.trim().toLowerCase()) ||
      { hundredths: 0, count: 0 };

    const statSpan = document.createElement('span');
    statSpan.textContent =
      stat.count > 0
        ? `${formatHours(stat.hundredths / 100)} h (${stat.count})`
        : '0 h';
    metaEl.appendChild(statSpan);

    info.append(nameEl, metaEl);
    main.append(avatar, info);

    const actions = document.createElement('div');
    actions.className = 'student-actions';

    const reportBtn = document.createElement('button');
    reportBtn.type = 'button';
    reportBtn.className = 'report-student-btn';
    reportBtn.setAttribute('aria-label', `Export report for ${student.name}`);
    reportBtn.title = `Export report for ${student.name}`;
    reportBtn.innerHTML =
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg><span class="btn-label-desktop">Report</span>';
    reportBtn.addEventListener('click', () => openStudentReportModal(student));

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'edit-student-btn';
    editBtn.setAttribute('aria-label', `Edit ${student.name}`);
    editBtn.title = 'Edit student';
    editBtn.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
    editBtn.addEventListener('click', () => openEditStudentModal(student));

    const plusBtn = document.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'plus-log-btn';
    plusBtn.setAttribute('aria-label', `Add hours for ${student.name}`);
    plusBtn.title = `Log lesson for ${student.name}`;
    plusBtn.textContent = '+';
    plusBtn.addEventListener('click', () => openLogLessonModal(student));

    actions.append(reportBtn, editBtn, plusBtn);
    card.append(main, actions);
    studentsList.appendChild(card);
  }
}

// Render Sessions & Summary
function buildPeriodLabel(lang, from, to) {
  const t = REPORT_I18N[lang] || REPORT_I18N.fr;
  if (from && to) return `${t.formatDate(from)} ${t.rangeJoin} ${t.formatDate(to)}`;
  if (from) return `${t.fromDate} ${t.formatDate(from)}`;
  if (to) return `${t.toDate} ${t.formatDate(to)}`;
  return t.allDates;
}

function renderGoalProgress() {
  const goal = Number(teacherProfile.monthlyGoal);
  if (!goal || goal <= 0) {
    goalProgressWrap.hidden = true;
    return;
  }

  const monthHours = sumTaughtHours(getSessionsInRange(getMonthStartIso(), getTodayIso(), 'asc'));
  const pct = Math.min(100, Math.round((monthHours / goal) * 100));
  goalProgressText.textContent = `${formatHours(monthHours)} / ${formatHours(goal)} h (${pct}%)`;
  goalProgressFill.style.width = `${pct}%`;
  goalProgressWrap.hidden = false;
}

function render() {
  renderStudents();
  refreshStudentSelectors();

  const filtered = getFilteredSessions('desc');
  const total = sumTaughtHours(filtered);
  const weekRange = getWeekRange();
  const weekHours = sumTaughtHours(getSessionsInRange(weekRange.from, weekRange.to, 'asc'));

  summaryHours.textContent = `${formatHours(total)} h`;
  summaryCount.textContent = String(filtered.length);
  summaryWeekHours.textContent = `${formatHours(weekHours)} h`;
  renderGoalProgress();

  const periodParts = [];
  if (filterFrom.value && filterTo.value) {
    periodParts.push(`${filterFrom.value} to ${filterTo.value}`);
  } else if (filterFrom.value) {
    periodParts.push(`From ${filterFrom.value}`);
  } else if (filterTo.value) {
    periodParts.push(`Up to ${filterTo.value}`);
  } else {
    periodParts.push('All dates');
  }
  if (filterStudent.value.trim()) {
    periodParts.push(`Student: "${filterStudent.value.trim()}"`);
  }
  summaryMeta.textContent = periodParts.join(' · ');

  syncPresetHighlight();

  sessionsTbody.innerHTML = '';

  if (filtered.length === 0) {
    tableWrap.hidden = true;
    emptyState.hidden = false;
    if (sessions.length === 0) {
      emptyStateTitle.textContent = 'No lessons logged yet.';
      emptyStateHint.textContent = 'Add a student above, then tap + next to their name to log hours.';
      showAllBtn.hidden = true;
    } else {
      emptyStateTitle.textContent = 'No matching sessions found.';
      emptyStateHint.textContent = 'Try adjusting your date range or clearing the student filter.';
      showAllBtn.hidden = false;
    }
  } else {
    tableWrap.hidden = false;
    emptyState.hidden = true;

    const statusBadgeText = {
      absent: uiDict.statusAbsent,
      cancelled: uiDict.statusCancelled
    };

    for (const session of filtered) {
      const tr = document.createElement('tr');
      tr.className = 'session-row-clickable';
      const dayEn = getWeekdayName(session.date, 'en');
      const status = session.status || 'completed';

      const openSessionDetails = () => {
        const matchedStu =
          students.find((st) => st.id === session.studentId) || {
            id: session.studentId || '',
            name: session.student,
            level: session.level || ''
          };
        openLogLessonModal(matchedStu, session);
      };

      tr.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        openSessionDetails();
      });

      const tdDate = document.createElement('td');
      tdDate.dataset.col = 'date';
      const dateSpan = document.createElement('span');
      dateSpan.textContent = session.date;
      const mobileDay = document.createElement('span');
      mobileDay.className = 'mobile-day-inline';
      mobileDay.textContent = ` · ${dayEn}`;
      tdDate.append(dateSpan, mobileDay);

      const tdDay = document.createElement('td');
      tdDay.dataset.col = 'day';
      tdDay.textContent = dayEn;

      const tdStudent = document.createElement('td');
      tdStudent.dataset.col = 'student';
      const stuText = document.createElement('span');
      stuText.textContent = session.student;
      tdStudent.appendChild(stuText);
      if (status !== 'completed') {
        const pill = document.createElement('span');
        pill.className = `status-pill is-${status}`;
        pill.textContent = statusBadgeText[status] || status;
        tdStudent.appendChild(pill);
      }

      const tdLevel = document.createElement('td');
      tdLevel.dataset.col = 'level';
      tdLevel.textContent = session.level || '';

      const tdHours = document.createElement('td');
      tdHours.dataset.col = 'hours';
      const badge = document.createElement('span');
      badge.className = status === 'completed' ? 'hours-badge' : 'hours-badge is-muted';
      badge.textContent = `${formatHours(session.hours)} h`;
      tdHours.appendChild(badge);

      const tdAction = document.createElement('td');
      tdAction.dataset.col = 'action';
      const actionWrap = document.createElement('div');
      actionWrap.className = 'session-actions-cell';

      const editSessBtn = document.createElement('button');
      editSessBtn.type = 'button';
      editSessBtn.className = 'edit-session-btn';
      editSessBtn.setAttribute('aria-label', `View or edit session for ${session.student} on ${session.date}`);
      editSessBtn.title = 'View / Edit session';
      editSessBtn.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
      editSessBtn.addEventListener('click', openSessionDetails);

      actionWrap.append(editSessBtn);
      tdAction.appendChild(actionWrap);

      tr.append(tdDate, tdDay, tdStudent, tdLevel, tdHours, tdAction);
      sessionsTbody.appendChild(tr);
    }
  }

  renderPrintReport(
    resolveSelectedExportTarget(),
    filterFrom.value,
    filterTo.value,
    getSelectedRadioValue(reportLangRadios, 'fr')
  );
}

function resolveSelectedExportTarget() {
  const selectedVal = exportStudentSelect.value;
  if (!selectedVal) return null;
  if (selectedVal === ALL_STUDENTS_EXPORT_VALUE) {
    return { mode: 'summary' };
  }
  const allStudents = getAllReportableStudents();
  const student = allStudents.find((st) => st.name === selectedVal) || { id: '', name: selectedVal, level: '' };
  return { mode: 'student', student };
}

// Report Builders (Individual Student + All-Students Summary)
function buildStudentReportData(student, from, to, lang) {
  const t = REPORT_I18N[lang] || REPORT_I18N.fr;
  const chronological = student
    ? getSessionsForStudent(student, from, to, 'asc')
    : [];
  const totalHours = sumTaughtHours(chronological);
  const completedCount = chronological.filter(isCompletedSession).length;
  const periodText = buildPeriodLabel(lang, from, to);
  const studentName = student ? student.name : '';

  const colon = lang === 'fr' ? ' : ' : ': ';
  const metaParts = [
    `${t.periodLabel}${colon}${periodText}`,
    ...(studentName ? [`${t.studentLabel}${colon}${studentName}`] : []),
    `${t.sessionsLabel}${colon}${completedCount}`
  ];

  const rows = chronological.map((s) => {
    const status = s.status || 'completed';
    const statusLabel = t.statusLabels[status] || '';
    const baseLevel = s.level || '';
    const noteText = statusLabel
      ? baseLevel
        ? `${baseLevel} (${statusLabel})`
        : statusLabel
      : baseLevel;

    return {
      date: t.formatDate(s.date),
      day: getWeekdayName(s.date, lang),
      student: s.student,
      level: baseLevel,
      noteText,
      status,
      statusLabel,
      hours: s.hours
    };
  });

  return {
    mode: 'student',
    lang,
    title: studentName ? `${t.title} — ${studentName}` : t.title,
    sheetName: studentName || t.headers[2],
    headers: t.headers,
    totalLabel: t.totalLabel,
    sessionsLabel: t.sessionsLabel,
    periodLabel: t.periodLabel,
    periodText,
    studentLabel: t.studentLabel,
    studentName,
    studentLevel: student && student.level ? student.level : '',
    generatedText: `${t.generatedLabel} ${t.formatDate(getTodayIso())}`,
    metaLine: metaParts.join('  |  '),
    emptyText: t.empty,
    filePrefix: studentName ? `${t.filePrefix}-${slugifyName(studentName)}` : t.filePrefix,
    rows,
    totalHours,
    totalSessions: completedCount
  };
}

function buildAllStudentsReportData(from, to, lang) {
  const t = REPORT_I18N[lang] || REPORT_I18N.fr;
  const inRange = getSessionsInRange(from, to, 'asc');
  const totalHours = sumTaughtHours(inRange);
  const completedSessions = inRange.filter(isCompletedSession);
  const periodText = buildPeriodLabel(lang, from, to);

  const levelByKey = new Map();
  for (const st of students) {
    levelByKey.set(st.id, st.level || '');
    levelByKey.set(st.name.trim().toLowerCase(), st.level || '');
  }

  const grouped = new Map();
  for (const s of inRange) {
    const key = s.student.trim().toLowerCase();
    const existing = grouped.get(key) || {
      student: s.student.trim(),
      level: levelByKey.get(s.studentId) || levelByKey.get(key) || s.level || '',
      sessionsCount: 0,
      hundredths: 0
    };
    if (isCompletedSession(s)) {
      existing.sessionsCount += 1;
      existing.hundredths += Math.round(Number(s.hours) * 100);
    }
    grouped.set(key, existing);
  }

  const rows = Array.from(grouped.values())
    .filter((r) => r.sessionsCount > 0 || r.hundredths > 0)
    .sort((a, b) => a.student.localeCompare(b.student))
    .map((r) => {
      const hours = r.hundredths / 100;
      const share = totalHours > 0 ? Math.round((hours / totalHours) * 100) : 0;
      return {
        student: r.student,
        level: r.level,
        sessionsCount: r.sessionsCount,
        shareText: `${share}%`,
        hours
      };
    });

  const colon = lang === 'fr' ? ' : ' : ': ';
  const metaParts = [
    `${t.periodLabel}${colon}${periodText}`,
    `${t.sessionsLabel}${colon}${completedSessions.length}`
  ];

  return {
    mode: 'summary',
    lang,
    title: t.summaryTitle,
    sheetName: t.summaryHeaders[0],
    headers: t.summaryHeaders,
    totalLabel: t.totalLabel,
    sessionsLabel: t.sessionsLabel,
    periodLabel: t.periodLabel,
    periodText,
    summaryScopeLabel: t.summaryScopeLabel,
    studentsCountWord: t.studentsCountWord,
    activeStudentsCount: rows.length,
    generatedText: `${t.generatedLabel} ${t.formatDate(getTodayIso())}`,
    metaLine: metaParts.join('  |  '),
    emptyText: t.empty,
    filePrefix: t.summaryFilePrefix,
    rows,
    totalHours,
    totalSessions: completedSessions.length
  };
}

function buildReportForTarget(target, from, to, lang) {
  if (!target || target.mode === 'summary') {
    return buildAllStudentsReportData(from, to, lang);
  }
  return buildStudentReportData(target.student, from, to, lang);
}

function renderPrintReport(target, from, to, lang) {
  const report = target && target.mode === 'summary'
    ? buildAllStudentsReportData(from, to, lang)
    : buildStudentReportData(target ? target.student : null, from, to, lang);
  const colon = lang === 'fr' ? ' : ' : ': ';

  printReportEl.innerHTML = '';

  const header = document.createElement('div');
  header.className = 'print-header';
  const titleEl = document.createElement('h1');
  titleEl.className = 'print-title';
  titleEl.textContent = report.title;

  const metaEl = document.createElement('p');
  metaEl.className = 'print-meta';
  const metaItems = [`${report.periodLabel}${colon}${report.periodText}`];
  if (report.studentName) {
    metaItems.push(`${report.studentLabel}${colon}${report.studentName}`);
  }
  if (teacherProfile.teacherName) {
    metaItems.push(teacherProfile.teacherName);
  }
  metaItems.push(report.generatedText);
  metaEl.textContent = metaItems.join('  ·  ');
  header.append(titleEl, metaEl);

  const summary = document.createElement('div');
  summary.className = 'print-summary';

  const sumHoursItem = document.createElement('div');
  sumHoursItem.className = 'print-summary-item';
  const sumHoursLabel = document.createElement('span');
  sumHoursLabel.textContent = `${report.totalLabel}${colon}`;
  const sumHoursStrong = document.createElement('strong');
  sumHoursStrong.textContent = `${formatHours(report.totalHours)} h`;
  sumHoursItem.append(sumHoursLabel, sumHoursStrong);

  const sumSessionsItem = document.createElement('div');
  sumSessionsItem.className = 'print-summary-item';
  const sumSessionsLabel = document.createElement('span');
  sumSessionsLabel.textContent = `${report.sessionsLabel}${colon}`;
  const sumSessionsStrong = document.createElement('strong');
  sumSessionsStrong.textContent = String(report.totalSessions);
  sumSessionsItem.append(sumSessionsLabel, sumSessionsStrong);

  summary.append(sumHoursItem, sumSessionsItem);
  printReportEl.append(header, summary);

  if (report.rows.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'print-empty';
    empty.textContent = report.emptyText;
    printReportEl.appendChild(empty);
    return;
  }

  const table = document.createElement('table');
  table.className = 'print-table';

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  report.headers.forEach((text, i) => {
    const th = document.createElement('th');
    th.textContent = text;
    if (i === 4 || (report.mode === 'summary' && (i === 2 || i === 3))) {
      th.className = 'print-num';
    }
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);

  const tbody = document.createElement('tbody');
  report.rows.forEach((r) => {
    const tr = document.createElement('tr');
    const cells = report.mode === 'summary'
      ? [r.student, r.level || '—', String(r.sessionsCount), r.shareText, formatHours(r.hours)]
      : [r.date, r.day, r.student, r.noteText || r.level || '—', r.status !== 'completed' ? '0' : formatHours(r.hours)];
    cells.forEach((val, i) => {
      const td = document.createElement('td');
      td.textContent = val;
      if (i === 4 || (report.mode === 'summary' && (i === 2 || i === 3))) {
        td.className = 'print-num';
      }
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });

  const tfoot = document.createElement('tfoot');
  const footRow = document.createElement('tr');
  const labelCell = document.createElement('td');
  labelCell.colSpan = 4;
  labelCell.className = 'print-num';
  labelCell.textContent = report.totalLabel;

  const totalCell = document.createElement('td');
  totalCell.className = 'print-num';
  totalCell.textContent = formatHours(report.totalHours);

  footRow.append(labelCell, totalCell);
  tfoot.appendChild(footRow);

  table.append(thead, tbody, tfoot);
  printReportEl.appendChild(table);
}

function buildExportFilename(prefix, from, to, ext) {
  const startPart = from || 'start';
  const endPart = to || getTodayIso();
  return `${prefix}-${startPart}_${endPart}.${ext}`;
}

function triggerExcelExport(target, from, to, lang) {
  const report = buildReportForTarget(target, from, to, lang);
  const filename = buildExportFilename(report.filePrefix, from, to, 'xlsx');
  downloadXlsxReport(report, filename);
  showToast(`Downloaded ${filename}`);
}

function triggerPdfExport(target, from, to, lang) {
  const report = buildReportForTarget(target, from, to, lang);
  const filename = buildExportFilename(report.filePrefix, from, to, 'pdf');
  downloadPdfReport(report, filename, currentTheme, teacherProfile);
  showToast(`Downloaded ${filename}`);
}

async function triggerPdfShare(target, from, to, lang) {
  const report = buildReportForTarget(target, from, to, lang);
  const filename = buildExportFilename(report.filePrefix, from, to, 'pdf');
  const res = await sharePdfReport(report, filename, currentTheme, teacherProfile);
  if (res.cancelled) return;
  showToast(res.shared ? `Shared ${filename}` : `Downloaded ${filename}`);
}

// Feedback & Modal Helpers
function showToast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 3200);
}

function showError(el, msg) {
  el.textContent = msg;
  el.hidden = false;
}

function clearError(el) {
  el.textContent = '';
  el.hidden = true;
}

function openDialog(dialog) {
  if (typeof dialog.showModal === 'function') {
    dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
}

function closeDialog(dialog) {
  if (typeof dialog.close === 'function' && dialog.open) {
    dialog.close();
  } else {
    dialog.removeAttribute('open');
  }
}

// Student Account Actions (Online + Offline Queue)
async function handleCreateStudent(e) {
  e.preventDefault();
  if (!currentUser) return;
  clearError(studentFormError);

  const name = newStudentName.value.trim();
  const level = newStudentLevel.value.trim();

  if (!name) {
    showError(studentFormError, 'Please enter the student name.');
    newStudentName.focus();
    return;
  }

  const exists = students.some((s) => s.name.trim().toLowerCase() === name.toLowerCase());
  if (exists) {
    showError(studentFormError, `"${name}" already exists in your students list.`);
    newStudentName.focus();
    return;
  }

  saveStudentBtn.disabled = true;
  saveStudentBtn.textContent = 'Saving...';

  try {
    let created;
    if (navigator.onLine === false) {
      throw new Error('Failed to fetch');
    }
    created = await createStudentRecord(currentUser.id, { name, level });
    students.push(created);
    saveCloudCache(currentUser.id, students, sessions);
    showToast(`Added student ${created.name} — tap + to log hours`);
  } catch (err) {
    if (isOfflineLikeError(err)) {
      const tempId = makeTempId('stu');
      const created = { id: tempId, name, level, createdAt: new Date().toISOString() };
      students.push(created);
      enqueueOfflineOp(currentUser.id, { type: 'create_student', tempId, payload: { name, level } });
      saveCloudCache(currentUser.id, students, sessions);
      updateSyncStatusText();
      showToast(`Saved ${name} offline — will sync when online`);
    } else {
      showError(studentFormError, err?.message || 'Could not save student.');
      saveStudentBtn.disabled = false;
      saveStudentBtn.textContent = uiDict.saveStudent;
      return;
    }
  }

  newStudentName.value = '';
  newStudentLevel.value = '';
  newStudentForm.hidden = true;
  render();
  saveStudentBtn.disabled = false;
  saveStudentBtn.textContent = uiDict.saveStudent;
}

function openEditStudentModal(student) {
  activeStudentForEdit = student;
  clearError(editStudentError);
  editStudentName.value = student.name;
  editStudentLevel.value = student.level || '';
  openDialog(editStudentDialog);
  editStudentName.focus();
}

async function handleSaveStudentEdit(e) {
  e.preventDefault();
  if (!activeStudentForEdit || !currentUser) return;
  clearError(editStudentError);

  const name = editStudentName.value.trim();
  const level = editStudentLevel.value.trim();

  if (!name) {
    showError(editStudentError, 'Please enter a student name.');
    editStudentName.focus();
    return;
  }

  const duplicate = students.some(
    (s) => s.id !== activeStudentForEdit.id && s.name.trim().toLowerCase() === name.toLowerCase()
  );
  if (duplicate) {
    showError(editStudentError, `Another student named "${name}" already exists.`);
    editStudentName.focus();
    return;
  }

  saveStudentEditBtn.disabled = true;
  removeStudentBtn.disabled = true;
  saveStudentEditBtn.textContent = 'Saving...';

  const oldName = activeStudentForEdit.name;
  const studentId = activeStudentForEdit.id;

  const applyLocalStudentEdit = (updatedName, updatedLevel) => {
    activeStudentForEdit.name = updatedName;
    activeStudentForEdit.level = updatedLevel;
    if (oldName !== updatedName) {
      sessions.forEach((sess) => {
        if (
          sess.studentId === studentId ||
          (!sess.studentId && sess.student.trim().toLowerCase() === oldName.toLowerCase())
        ) {
          sess.student = updatedName;
          sess.studentId = studentId;
        }
      });
    }
    saveCloudCache(currentUser.id, students, sessions);
  };

  try {
    if (navigator.onLine === false || isTempId(studentId)) {
      throw new Error('Failed to fetch');
    }
    const updated = await updateStudentRecord(currentUser.id, studentId, { name, level, oldName });
    applyLocalStudentEdit(updated.name, updated.level);
    showToast('Student updated');
  } catch (err) {
    if (isOfflineLikeError(err)) {
      applyLocalStudentEdit(name, level);
      enqueueOfflineOp(currentUser.id, {
        type: 'update_student',
        studentId,
        payload: { name, level, oldName }
      });
      updateSyncStatusText();
      showToast('Updated offline — will sync when online');
    } else {
      showError(editStudentError, err?.message || 'Could not update student.');
      saveStudentEditBtn.disabled = false;
      removeStudentBtn.disabled = false;
      saveStudentEditBtn.textContent = uiDict.save;
      return;
    }
  }

  closeDialog(editStudentDialog);
  activeStudentForEdit = null;
  render();
  saveStudentEditBtn.disabled = false;
  removeStudentBtn.disabled = false;
  saveStudentEditBtn.textContent = uiDict.save;
}

async function handleRemoveStudent() {
  if (!activeStudentForEdit || !currentUser) return;
  const removed = activeStudentForEdit;
  removeStudentBtn.disabled = true;
  saveStudentEditBtn.disabled = true;

  const applyLocalDelete = () => {
    students = students.filter((s) => s.id !== removed.id);
    sessions.forEach((sess) => {
      if (sess.studentId === removed.id) sess.studentId = '';
    });
    saveCloudCache(currentUser.id, students, sessions);
  };

  try {
    if (navigator.onLine === false || isTempId(removed.id)) {
      throw new Error('Failed to fetch');
    }
    await deleteStudentRecord(currentUser.id, removed.id);
    applyLocalDelete();
    showToast(`Removed ${removed.name} from students list`);
  } catch (err) {
    if (isOfflineLikeError(err)) {
      applyLocalDelete();
      enqueueOfflineOp(currentUser.id, { type: 'delete_student', studentId: removed.id });
      updateSyncStatusText();
      showToast(`Removed ${removed.name} offline — will sync when online`);
    } else {
      showError(editStudentError, err?.message || 'Could not remove student.');
      removeStudentBtn.disabled = false;
      saveStudentEditBtn.disabled = false;
      return;
    }
  }

  closeDialog(editStudentDialog);
  activeStudentForEdit = null;
  render();
  removeStudentBtn.disabled = false;
  saveStudentEditBtn.disabled = false;
}

// "+" Quick Log / Edit Lesson Modal Actions
function openLogLessonModal(student, sessionToEdit = null) {
  activeStudentForLesson = student;
  editingSession = sessionToEdit;
  clearError(formError);

  modalStudentAvatar.textContent = getInitials(student.name);
  logLessonTitle.textContent = sessionToEdit
    ? `${uiDict.editLessonTitle}: ${student.name}`
    : student.name;
  modalStudentSubtitle.textContent = student.level
    ? `Profile: ${student.level}`
    : 'Select date & teaching duration';

  if (sessionToEdit) {
    entryDate.value = sessionToEdit.date;
    entryHours.value = String(sessionToEdit.hours);
    entryLevel.value = sessionToEdit.level || '';
    setRadioValue(entryStatusRadios, sessionToEdit.status || 'completed');
    saveAddAnotherBtn.hidden = true;
    saveLessonBtn.textContent = uiDict.saveChanges;
    lessonDangerZone.hidden = false;
    if (sessionToEdit.createdAt) {
      const formattedCreated = new Date(sessionToEdit.createdAt).toLocaleString();
      lessonCreatedMeta.textContent = `${uiDict.loggedAtLabel} ${formattedCreated}`;
      lessonCreatedMeta.hidden = false;
    } else {
      lessonCreatedMeta.hidden = true;
    }
  } else {
    const today = getTodayIso();
    if (filterTo.value && today > filterTo.value) {
      entryDate.value = filterTo.value;
    } else if (filterFrom.value && today < filterFrom.value) {
      entryDate.value = filterFrom.value;
    } else {
      entryDate.value = today;
    }
    entryHours.value = '';
    entryLevel.value = student.level || '';
    setRadioValue(entryStatusRadios, 'completed');
    saveAddAnotherBtn.hidden = false;
    saveLessonBtn.textContent = uiDict.saveHours;
    lessonDangerZone.hidden = true;
    lessonCreatedMeta.hidden = true;
  }

  updateEntryWeekday();
  syncQuickHourChips();
  openDialog(logLessonDialog);
}

async function saveLessonFromModal({ keepOpen = false } = {}) {
  if (!activeStudentForLesson || !currentUser) return;
  clearError(formError);

  const dateVal = entryDate.value;
  const levelVal = entryLevel.value.trim();
  const statusVal = getSelectedRadioValue(entryStatusRadios, 'completed');
  const rawHoursText = normalizeNumericText(entryHours.value);
  const isNumericFormat = /^(\d+(\.\d+)?|\.\d+)$/.test(rawHoursText);
  const hoursVal = isNumericFormat ? Math.round(parseFloat(rawHoursText) * 100) / 100 : NaN;

  if (!parseIsoDate(dateVal)) {
    showError(formError, 'Please select a valid date.');
    entryDate.focus();
    return;
  }
  if (!Number.isFinite(hoursVal) || hoursVal <= 0 || hoursVal > 500) {
    showError(formError, 'Please choose or enter hours between 0.05 and 500 (e.g., 0.5, 1.5, 10).');
    entryHours.focus();
    return;
  }

  saveLessonBtn.disabled = true;
  saveAddAnotherBtn.disabled = true;
  const activeBtn = keepOpen && !editingSession ? saveAddAnotherBtn : saveLessonBtn;
  const originalLabel = activeBtn.textContent;
  activeBtn.textContent = 'Saving...';

  const studentName = activeStudentForLesson.name;
  let savedOffline = false;

  try {
    if (editingSession) {
      const targetId = editingSession.id;
      const payload = { date: dateVal, level: levelVal, hours: hoursVal, status: statusVal };

      try {
        if (navigator.onLine === false || isTempId(targetId)) {
          throw new Error('Failed to fetch');
        }
        const updated = await updateSessionRecord(currentUser.id, targetId, payload);
        Object.assign(editingSession, updated);
      } catch (err) {
        if (!isOfflineLikeError(err)) throw err;
        savedOffline = true;
        Object.assign(editingSession, payload);
        enqueueOfflineOp(currentUser.id, { type: 'update_session', sessionId: targetId, payload });
      }
    } else {
      const payload = {
        studentId: activeStudentForLesson.id,
        date: dateVal,
        student: studentName,
        level: levelVal,
        hours: hoursVal,
        status: statusVal
      };

      try {
        if (navigator.onLine === false || isTempId(activeStudentForLesson.id)) {
          throw new Error('Failed to fetch');
        }
        const created = await createSessionRecord(currentUser.id, payload);
        sessions.unshift(created);
      } catch (err) {
        if (!isOfflineLikeError(err)) throw err;
        savedOffline = true;
        const tempId = makeTempId('ses');
        sessions.unshift({
          id: tempId,
          studentId: activeStudentForLesson.id,
          date: dateVal,
          student: studentName,
          level: levelVal,
          hours: hoursVal,
          status: statusVal,
          createdAt: new Date().toISOString()
        });
        enqueueOfflineOp(currentUser.id, { type: 'create_session', tempId, payload });
      }
    }

    saveCloudCache(currentUser.id, students, sessions);
    updateSyncStatusText();

    if (filterFrom.value && dateVal < filterFrom.value) {
      filterFrom.value = dateVal;
    }
    if (filterTo.value && dateVal > filterTo.value) {
      filterTo.value = dateVal;
    }

    render();

    const filteredOutByName =
      filterStudent.value.trim() &&
      !studentName.toLowerCase().includes(filterStudent.value.trim().toLowerCase());

    if (keepOpen && !editingSession) {
      entryHours.value = '';
      syncQuickHourChips();
      entryHours.focus();
      showToast(
        savedOffline
          ? `Saved ${formatHours(hoursVal)} h offline — ready for next`
          : `Saved ${formatHours(hoursVal)} h — ready for next lesson`
      );
    } else {
      const wasEditing = Boolean(editingSession);
      closeDialog(logLessonDialog);
      activeStudentForLesson = null;
      editingSession = null;
      if (savedOffline) {
        showToast('Saved offline — will sync when online');
      } else if (wasEditing) {
        showToast('Session updated');
      } else {
        showToast(
          filteredOutByName
            ? 'Lesson saved! Clear student filter to view it.'
            : `Saved ${formatHours(hoursVal)} h for ${studentName}`
        );
      }
    }
  } catch (err) {
    showError(formError, err?.message || 'Could not save lesson.');
  } finally {
    saveLessonBtn.disabled = false;
    saveAddAnotherBtn.disabled = false;
    activeBtn.textContent = originalLabel;
  }
}

function handleSaveLesson(e) {
  e.preventDefault();
  saveLessonFromModal({ keepOpen: false });
}

// Per-Student Report Modal Actions
function updateStudentReportPreview() {
  if (!activeStudentForReport) return;
  const from = reportFromInput.value;
  const to = reportToInput.value;
  const activePreset = detectPreset(from, to);

  reportPresetBtns.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.reportPreset === activePreset);
  });

  const list = getSessionsForStudent(activeStudentForReport, from, to, 'asc');
  reportPreviewHours.textContent = `${formatHours(sumTaughtHours(list))} h`;
  reportPreviewCount.textContent = String(list.filter(isCompletedSession).length);

  const lang = getSelectedRadioValue(modalReportLangRadios, 'fr');
  renderPrintReport({ mode: 'student', student: activeStudentForReport }, from, to, lang);
}

function openStudentReportModal(student) {
  activeStudentForReport = student;
  reportStudentAvatar.textContent = getInitials(student.name);
  studentReportTitle.textContent = student.name;
  reportStudentSubtitle.textContent = student.level
    ? `Individual Report · ${student.level}`
    : 'Individual Student Report';

  reportFromInput.value = filterFrom.value;
  reportToInput.value = filterTo.value;
  setRadioValue(modalReportLangRadios, getSelectedRadioValue(reportLangRadios, 'fr'));

  updateStudentReportPreview();
  openDialog(studentReportDialog);
}

// Settings Modal (Teacher Profile + Monthly Goal)
function openSettingsModal() {
  settingTeacherName.value = teacherProfile.teacherName;
  settingTeacherNote.value = teacherProfile.teacherNote;
  settingMonthlyGoal.value = teacherProfile.monthlyGoal > 0 ? String(teacherProfile.monthlyGoal) : '';
  openDialog(settingsDialog);
  settingTeacherName.focus();
}

function handleSaveSettings(e) {
  e.preventDefault();
  const rawGoal = normalizeNumericText(settingMonthlyGoal.value);
  const parsedGoal = rawGoal ? parseFloat(rawGoal) : 0;

  teacherProfile = {
    teacherName: settingTeacherName.value.trim(),
    teacherNote: settingTeacherNote.value.trim(),
    monthlyGoal: Number.isFinite(parsedGoal) && parsedGoal > 0 ? Math.min(5000, Math.round(parsedGoal * 100) / 100) : 0
  };
  saveProfile(teacherProfile);
  syncProfileToCloud();
  closeDialog(settingsDialog);
  render();
  showToast('Report & goal settings saved');
}

// Delete Session
function openDeleteConfirm(session) {
  pendingDeleteId = session.id;
  deleteDialogDesc.textContent =
    `Remove ${session.student} (${formatHours(session.hours)} h on ${session.date})?`;
  if (typeof deleteDialog.showModal === 'function') {
    deleteDialog.showModal();
  } else if (window.confirm(deleteDialogDesc.textContent)) {
    confirmDelete();
  }
}

async function confirmDelete() {
  if (!pendingDeleteId || !currentUser) return;
  const idToDelete = pendingDeleteId;
  confirmDeleteBtn.disabled = true;
  confirmDeleteBtn.textContent = 'Deleting...';

  const applyLocalDelete = () => {
    sessions = sessions.filter((s) => s.id !== idToDelete);
    pendingDeleteId = null;
    saveCloudCache(currentUser.id, students, sessions);
  };

  try {
    if (navigator.onLine === false || isTempId(idToDelete)) {
      throw new Error('Failed to fetch');
    }
    await deleteSessionRecord(currentUser.id, idToDelete);
    applyLocalDelete();
    showToast('Session deleted');
  } catch (err) {
    if (isOfflineLikeError(err)) {
      applyLocalDelete();
      enqueueOfflineOp(currentUser.id, { type: 'delete_session', sessionId: idToDelete });
      updateSyncStatusText();
      showToast('Deleted offline — will sync when online');
    } else {
      showToast(err?.message || 'Could not delete session');
      confirmDeleteBtn.disabled = false;
      confirmDeleteBtn.textContent = uiDict.deleteBtn;
      return;
    }
  }

  closeDialog(deleteDialog);
  if (editingSession && editingSession.id === idToDelete) {
    closeDialog(logLessonDialog);
    editingSession = null;
    activeStudentForLesson = null;
  }
  render();
  confirmDeleteBtn.disabled = false;
  confirmDeleteBtn.textContent = uiDict.deleteBtn;
}

function applyDefaultFilters() {
  filterFrom.value = getMonthStartIso();
  filterTo.value = getTodayIso();
  filterStudent.value = '';
  clearError(exportError);
  render();
}

// Event Listeners — Auth, Language, Settings & Sync
authTabSignin.addEventListener('click', () => setAuthMode('signin'));
authTabSignup.addEventListener('click', () => setAuthMode('signup'));
authForm.addEventListener('submit', handleAuthSubmit);
signOutBtn.addEventListener('click', handleSignOut);
syncNowBtn.addEventListener('click', () => syncFromCloud({ silent: false }));

uiLangButtons.forEach((btn) => {
  btn.addEventListener('click', () => setUiLanguage(btn.dataset.uiLang));
});

openSettingsBtn.addEventListener('click', openSettingsModal);
summaryGoalBtn.addEventListener('click', openSettingsModal);
settingsForm.addEventListener('submit', handleSaveSettings);
closeSettingsBtn.addEventListener('click', () => closeDialog(settingsDialog));
cancelSettingsBtn.addEventListener('click', () => closeDialog(settingsDialog));
settingsDialog.addEventListener('click', (e) => {
  if (e.target === settingsDialog) closeDialog(settingsDialog);
});

// Event Listeners — Students & Sessions
toggleNewStudentBtn.addEventListener('click', () => {
  clearError(studentFormError);
  newStudentForm.hidden = !newStudentForm.hidden;
  if (!newStudentForm.hidden) newStudentName.focus();
});

cancelNewStudentBtn.addEventListener('click', () => {
  clearError(studentFormError);
  newStudentForm.hidden = true;
});

newStudentForm.addEventListener('submit', handleCreateStudent);
studentSearchInput.addEventListener('input', renderStudents);

entryDate.addEventListener('change', updateEntryWeekday);
entryPrevMonthBtn.addEventListener('click', () => {
  entryDate.value = getPrevMonthRange().to;
  updateEntryWeekday();
  entryDate.focus();
});
entryHours.addEventListener('input', syncQuickHourChips);

quickHoursBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    entryHours.value = btn.dataset.hours;
    syncQuickHourChips();
    clearError(formError);
  });
});

lessonForm.addEventListener('submit', handleSaveLesson);
saveAddAnotherBtn.addEventListener('click', () => saveLessonFromModal({ keepOpen: true }));
deleteSessionInModalBtn.addEventListener('click', () => {
  if (editingSession) {
    openDeleteConfirm(editingSession);
  }
});
closeLessonModalBtn.addEventListener('click', () => {
  editingSession = null;
  closeDialog(logLessonDialog);
});
cancelLessonBtn.addEventListener('click', () => {
  editingSession = null;
  closeDialog(logLessonDialog);
});
logLessonDialog.addEventListener('click', (e) => {
  if (e.target === logLessonDialog) {
    editingSession = null;
    closeDialog(logLessonDialog);
  }
});

// Student Report Modal Events
reportPresetBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = btn.dataset.reportPreset;
    if (preset === 'month') {
      reportFromInput.value = getMonthStartIso();
      reportToInput.value = getTodayIso();
    } else if (preset === 'week') {
      const w = getWeekRange();
      reportFromInput.value = w.from;
      reportToInput.value = w.to;
    } else if (preset === 'prev-month') {
      const pm = getPrevMonthRange();
      reportFromInput.value = pm.from;
      reportToInput.value = pm.to;
    } else if (preset === 'all') {
      reportFromInput.value = '';
      reportToInput.value = '';
    }
    updateStudentReportPreview();
  });
});

reportFromInput.addEventListener('change', updateStudentReportPreview);
reportToInput.addEventListener('change', updateStudentReportPreview);
modalReportLangRadios.forEach((r) => {
  r.addEventListener('change', updateStudentReportPreview);
});

closeReportModalBtn.addEventListener('click', () => {
  closeDialog(studentReportDialog);
  activeStudentForReport = null;
});

studentReportDialog.addEventListener('click', (e) => {
  if (e.target === studentReportDialog) {
    closeDialog(studentReportDialog);
    activeStudentForReport = null;
  }
});

modalExportXlsxBtn.addEventListener('click', () => {
  if (!activeStudentForReport) return;
  const lang = getSelectedRadioValue(modalReportLangRadios, 'fr');
  triggerExcelExport({ mode: 'student', student: activeStudentForReport }, reportFromInput.value, reportToInput.value, lang);
});

modalExportPdfBtn.addEventListener('click', () => {
  if (!activeStudentForReport) return;
  const lang = getSelectedRadioValue(modalReportLangRadios, 'fr');
  triggerPdfExport({ mode: 'student', student: activeStudentForReport }, reportFromInput.value, reportToInput.value, lang);
});

modalSharePdfBtn.addEventListener('click', () => {
  if (!activeStudentForReport) return;
  const lang = getSelectedRadioValue(modalReportLangRadios, 'fr');
  triggerPdfShare({ mode: 'student', student: activeStudentForReport }, reportFromInput.value, reportToInput.value, lang);
});

// Edit Student Modal Events
editStudentForm.addEventListener('submit', handleSaveStudentEdit);
closeEditStudentBtn.addEventListener('click', () => closeDialog(editStudentDialog));
cancelEditStudentBtn.addEventListener('click', () => closeDialog(editStudentDialog));
removeStudentBtn.addEventListener('click', handleRemoveStudent);
editStudentDialog.addEventListener('click', (e) => {
  if (e.target === editStudentDialog) closeDialog(editStudentDialog);
});

// Main Filter & Export Bar Events
presetBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = btn.dataset.preset;
    if (preset === 'month') {
      filterFrom.value = getMonthStartIso();
      filterTo.value = getTodayIso();
    } else if (preset === 'week') {
      const w = getWeekRange();
      filterFrom.value = w.from;
      filterTo.value = w.to;
    } else if (preset === 'prev-month') {
      const pm = getPrevMonthRange();
      filterFrom.value = pm.from;
      filterTo.value = pm.to;
    } else if (preset === 'all') {
      filterFrom.value = '';
      filterTo.value = '';
    }
    render();
  });
});

filterFrom.addEventListener('change', render);
filterTo.addEventListener('change', render);
filterStudent.addEventListener('input', () => {
  clearError(exportError);
  render();
});

exportStudentSelect.addEventListener('change', () => {
  clearError(exportError);
  renderPrintReport(
    resolveSelectedExportTarget(),
    filterFrom.value,
    filterTo.value,
    getSelectedRadioValue(reportLangRadios, 'fr')
  );
});

resetFiltersBtn.addEventListener('click', applyDefaultFilters);
showAllBtn.addEventListener('click', () => {
  filterFrom.value = '';
  filterTo.value = '';
  filterStudent.value = '';
  render();
});

reportLangRadios.forEach((radio) => {
  radio.addEventListener('change', () => {
    renderPrintReport(
      resolveSelectedExportTarget(),
      filterFrom.value,
      filterTo.value,
      getSelectedRadioValue(reportLangRadios, 'fr')
    );
  });
});

function ensureExportTargetSelected() {
  clearError(exportError);
  const target = resolveSelectedExportTarget();
  if (!target) {
    showError(
      exportError,
      'Please select a student or All Students in "Export Report For" first.'
    );
    exportStudentSelect.focus();
    return null;
  }
  return target;
}

exportXlsxBtn.addEventListener('click', () => {
  const target = ensureExportTargetSelected();
  if (!target) return;
  triggerExcelExport(target, filterFrom.value, filterTo.value, getSelectedRadioValue(reportLangRadios, 'fr'));
});

exportPdfBtn.addEventListener('click', () => {
  const target = ensureExportTargetSelected();
  if (!target) return;
  triggerPdfExport(target, filterFrom.value, filterTo.value, getSelectedRadioValue(reportLangRadios, 'fr'));
});

sharePdfBtn.addEventListener('click', () => {
  const target = ensureExportTargetSelected();
  if (!target) return;
  triggerPdfShare(target, filterFrom.value, filterTo.value, getSelectedRadioValue(reportLangRadios, 'fr'));
});

// Delete Session Events
cancelDeleteBtn.addEventListener('click', () => {
  pendingDeleteId = null;
  closeDialog(deleteDialog);
});

confirmDeleteBtn.addEventListener('click', confirmDelete);
deleteDialog.addEventListener('click', (e) => {
  if (e.target === deleteDialog) {
    pendingDeleteId = null;
    closeDialog(deleteDialog);
  }
});

// Backup Export / Restore (JSON)
backupExportBtn.addEventListener('click', () => {
  const payload = JSON.stringify(
    { version: 2, exportedAt: new Date().toISOString(), students, sessions },
    null,
    2
  );
  const blob = new Blob([payload], { type: 'application/json' });
  downloadBlob(blob, `classtime-backup-${getTodayIso()}.json`);
  showToast('Backup downloaded');
});

backupImportBtn.addEventListener('click', () => backupImportInput.click());

backupImportInput.addEventListener('change', async () => {
  const file = backupImportInput.files && backupImportInput.files[0];
  backupImportInput.value = '';
  if (!file || !currentUser) return;

  backupImportBtn.disabled = true;

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const rawSessions = Array.isArray(parsed)
      ? parsed
      : parsed && Array.isArray(parsed.sessions)
        ? parsed.sessions
        : null;

    if (!rawSessions) {
      showToast('Invalid backup file format');
      return;
    }

    const rawStudents = parsed && Array.isArray(parsed.students) ? parsed.students : [];
    const result = await importRecordsToCloud(
      currentUser.id,
      rawStudents.filter(isValidStudentRecord),
      rawSessions.filter(isValidSessionRecord),
      students,
      sessions
    );

    await syncFromCloud({ silent: true });
    showToast(
      `Imported ${result.sessionsAdded} new ${result.sessionsAdded === 1 ? 'session' : 'sessions'}`
    );
  } catch (err) {
    showToast(err?.message || 'Could not import backup file');
  } finally {
    backupImportBtn.disabled = false;
  }
});

// Online / Offline Auto-Sync & PWA Install Prompt
window.addEventListener('online', () => {
  if (currentUser) syncFromCloud({ silent: true });
});

window.addEventListener('offline', () => {
  updateSyncStatusText();
});

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  installBtn.hidden = false;
});

installBtn.addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  installBtn.hidden = true;
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  installBtn.hidden = true;
});

if (
  'serviceWorker' in navigator &&
  (location.protocol === 'https:' ||
    location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Initialize App & Auth Session
async function initApp() {
  initThemePicker();
  setUiLanguage(currentUiLang, { syncCloud: false });
  applyDefaultFilters();
  setAppScreen('loading');

  const { supabase, configured, allowSignup } = await initSupabase();
  signupAllowed = allowSignup;
  authTabs.hidden = !signupAllowed;

  if (!configured || !supabase) {
    setAppScreen('setup');
    return;
  }

  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;

    if (data.session && data.session.user) {
      await enterSignedInState(data.session.user);
    } else {
      enterSignedOutState();
    }
  } catch (err) {
    if (isOfflineLikeError(err)) {
      enterSignedOutState();
    } else {
      enterSignedOutState();
      showError(authError, err?.message || 'Could not connect to Supabase.');
    }
  }

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      enterSignedOutState();
      return;
    }

    if (session && session.user) {
      const sameUser = currentUser && currentUser.id === session.user.id;
      currentUser = session.user;
      userEmailBadge.textContent = session.user.email || 'Signed in';

      if (!sameUser || appMain.hidden) {
        setTimeout(() => {
          enterSignedInState(session.user);
        }, 0);
      }
    }
  });
}

initApp();
