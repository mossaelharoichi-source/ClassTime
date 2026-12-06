import { supabase } from './supabase.js';

const LEGACY_SESSIONS_KEY = 'classtime_sessions_v1';
const LEGACY_STUDENTS_KEY = 'classtime_students_v1';
const MIGRATED_PREFIX = 'classtime_migrated_';

function isValidIsoDateString(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function isValidStudentRecord(item) {
  return (
    item &&
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    item.name.trim().length > 0
  );
}

export function isValidSessionRecord(item) {
  return (
    item &&
    typeof item.id === 'string' &&
    typeof item.date === 'string' &&
    isValidIsoDateString(item.date) &&
    typeof item.student === 'string' &&
    item.student.trim().length > 0 &&
    typeof item.hours === 'number' &&
    Number.isFinite(item.hours) &&
    item.hours > 0
  );
}

function mapStudentRow(row) {
  return {
    id: row.id,
    name: row.name,
    level: row.level || '',
    createdAt: row.created_at
  };
}

function mapSessionRow(row) {
  return {
    id: row.id,
    studentId: row.student_id || '',
    date: row.date,
    student: row.student_name,
    level: row.level || '',
    hours: Number(row.hours),
    createdAt: row.created_at
  };
}

function loadLegacyArray(key, validator) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(validator) : [];
  } catch {
    return [];
  }
}

export function getLegacyLocalData(userId) {
  try {
    if (localStorage.getItem(`${MIGRATED_PREFIX}${userId}`) === '1') {
      return { students: [], sessions: [] };
    }
  } catch {
    return { students: [], sessions: [] };
  }

  const sessions = loadLegacyArray(LEGACY_SESSIONS_KEY, isValidSessionRecord);
  let students = loadLegacyArray(LEGACY_STUDENTS_KEY, isValidStudentRecord);

  if (students.length === 0 && sessions.length > 0) {
    const byLower = new Map();
    for (const s of sessions) {
      const key = s.student.trim().toLowerCase();
      if (!byLower.has(key)) {
        byLower.set(key, {
          id: s.studentId || `stu_${key}`,
          name: s.student.trim(),
          level: (s.level || '').trim(),
          createdAt: s.createdAt || new Date().toISOString()
        });
      }
    }
    students = Array.from(byLower.values());
  }

  return { students, sessions };
}

export function markLegacyMigrated(userId) {
  try {
    localStorage.setItem(`${MIGRATED_PREFIX}${userId}`, '1');
  } catch {
    // Ignore storage restriction errors
  }
}

export async function fetchCloudData() {
  const [studentsRes, sessionsRes] = await Promise.all([
    supabase
      .from('students')
      .select('id, name, level, created_at')
      .order('name', { ascending: true }),
    supabase
      .from('sessions')
      .select('id, student_id, date, student_name, level, hours, created_at')
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
  ]);

  if (studentsRes.error) throw studentsRes.error;
  if (sessionsRes.error) throw sessionsRes.error;

  return {
    students: (studentsRes.data || []).map(mapStudentRow),
    sessions: (sessionsRes.data || []).map(mapSessionRow)
  };
}

export async function createStudentRecord(userId, { name, level }) {
  const { data, error } = await supabase
    .from('students')
    .insert({ user_id: userId, name, level })
    .select('id, name, level, created_at')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error(`"${name}" already exists in your students list.`);
    }
    throw error;
  }

  return mapStudentRow(data);
}

export async function updateStudentRecord(userId, studentId, { name, level, oldName }) {
  const { data, error } = await supabase
    .from('students')
    .update({ name, level })
    .eq('id', studentId)
    .eq('user_id', userId)
    .select('id, name, level, created_at')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error(`Another student named "${name}" already exists.`);
    }
    throw error;
  }

  if (oldName !== name) {
    const { error: byIdError } = await supabase
      .from('sessions')
      .update({ student_name: name })
      .eq('user_id', userId)
      .eq('student_id', studentId);
    if (byIdError) throw byIdError;

    const { error: legacyNameError } = await supabase
      .from('sessions')
      .update({ student_name: name, student_id: studentId })
      .eq('user_id', userId)
      .is('student_id', null)
      .ilike('student_name', oldName);
    if (legacyNameError) throw legacyNameError;
  }

  return mapStudentRow(data);
}

export async function deleteStudentRecord(userId, studentId) {
  const { error } = await supabase
    .from('students')
    .delete()
    .eq('id', studentId)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function createSessionRecord(userId, { studentId, date, student, level, hours }) {
  const { data, error } = await supabase
    .from('sessions')
    .insert({
      user_id: userId,
      student_id: studentId || null,
      date,
      student_name: student,
      level,
      hours
    })
    .select('id, student_id, date, student_name, level, hours, created_at')
    .single();

  if (error) throw error;
  return mapSessionRow(data);
}

export async function deleteSessionRecord(userId, sessionId) {
  const { error } = await supabase
    .from('sessions')
    .delete()
    .eq('id', sessionId)
    .eq('user_id', userId);

  if (error) throw error;
}

function sessionFingerprint(item) {
  const name = String(item.student || '').trim().toLowerCase();
  const hrs = Math.round(Number(item.hours) * 100);
  return `${item.date}|${name}|${hrs}|${item.createdAt || ''}`;
}

export async function importRecordsToCloud(
  userId,
  rawStudents,
  rawSessions,
  existingStudents,
  existingSessions
) {
  const studentByKey = new Map();
  for (const st of existingStudents) {
    studentByKey.set(st.name.trim().toLowerCase(), st);
  }

  const studentsToInsert = [];
  const queuedStudentKeys = new Set();

  for (const st of rawStudents.filter(isValidStudentRecord)) {
    const cleanName = st.name.trim().slice(0, 100);
    const key = cleanName.toLowerCase();
    if (!studentByKey.has(key) && !queuedStudentKeys.has(key)) {
      queuedStudentKeys.add(key);
      studentsToInsert.push({
        user_id: userId,
        name: cleanName,
        level: String(st.level || '').trim().slice(0, 100),
        ...(st.createdAt ? { created_at: st.createdAt } : {})
      });
    }
  }

  const validSessions = rawSessions.filter(isValidSessionRecord);
  for (const item of validSessions) {
    const cleanName = item.student.trim().slice(0, 100);
    const key = cleanName.toLowerCase();
    if (!studentByKey.has(key) && !queuedStudentKeys.has(key)) {
      queuedStudentKeys.add(key);
      studentsToInsert.push({
        user_id: userId,
        name: cleanName,
        level: String(item.level || '').trim().slice(0, 100),
        ...(item.createdAt ? { created_at: item.createdAt } : {})
      });
    }
  }

  if (studentsToInsert.length > 0) {
    const { data, error } = await supabase
      .from('students')
      .insert(studentsToInsert)
      .select('id, name, level, created_at');
    if (error) throw error;

    for (const row of data || []) {
      const mapped = mapStudentRow(row);
      studentByKey.set(mapped.name.trim().toLowerCase(), mapped);
    }
  }

  const existingIds = new Set(existingSessions.map((s) => s.id));
  const existingPrints = new Set(existingSessions.map(sessionFingerprint));
  const sessionsToInsert = [];

  for (const item of validSessions) {
    const fp = sessionFingerprint(item);
    if (existingIds.has(item.id) || existingPrints.has(fp)) continue;
    existingPrints.add(fp);

    const cleanName = item.student.trim().slice(0, 100);
    const matchedStudent = studentByKey.get(cleanName.toLowerCase());
    const cleanHours = Math.round(Number(item.hours) * 100) / 100;
    if (cleanHours <= 0 || cleanHours > 24) continue;

    sessionsToInsert.push({
      user_id: userId,
      student_id: matchedStudent ? matchedStudent.id : null,
      date: item.date,
      student_name: cleanName,
      level: String(item.level || '').trim().slice(0, 100),
      hours: cleanHours,
      ...(item.createdAt ? { created_at: item.createdAt } : {})
    });
  }

  const chunkSize = 200;
  for (let i = 0; i < sessionsToInsert.length; i += chunkSize) {
    const chunk = sessionsToInsert.slice(i, i + chunkSize);
    const { error } = await supabase.from('sessions').insert(chunk);
    if (error) throw error;
  }

  return {
    studentsAdded: studentsToInsert.length,
    sessionsAdded: sessionsToInsert.length
  };
}
