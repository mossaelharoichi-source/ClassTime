import { getSupabase } from './supabase.js';

export const VALID_SESSION_STATUSES = ['completed', 'absent', 'cancelled'];

function normalizeStatus(status) {
  return VALID_SESSION_STATUSES.includes(status) ? status : 'completed';
}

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
    status: normalizeStatus(row.status),
    createdAt: row.created_at
  };
}

function requireClient() {
  const sb = getSupabase();
  if (!sb) throw new Error('Supabase client is not configured.');
  return sb;
}

export async function fetchCloudData() {
  const supabase = requireClient();
  const [studentsRes, sessionsRes] = await Promise.all([
    supabase
      .from('students')
      .select('id, name, level, created_at')
      .order('name', { ascending: true }),
    supabase
      .from('sessions')
      .select('id, student_id, date, student_name, level, hours, status, created_at')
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
  const supabase = requireClient();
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
  const supabase = requireClient();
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
  const supabase = requireClient();
  const { error } = await supabase
    .from('students')
    .delete()
    .eq('id', studentId)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function createSessionRecord(userId, { studentId, date, student, level, hours, status }) {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('sessions')
    .insert({
      user_id: userId,
      student_id: studentId || null,
      date,
      student_name: student,
      level,
      hours,
      status: normalizeStatus(status)
    })
    .select('id, student_id, date, student_name, level, hours, status, created_at')
    .single();

  if (error) throw error;
  return mapSessionRow(data);
}

export async function updateSessionRecord(userId, sessionId, { date, level, hours, status }) {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('sessions')
    .update({
      date,
      level,
      hours,
      status: normalizeStatus(status)
    })
    .eq('id', sessionId)
    .eq('user_id', userId)
    .select('id, student_id, date, student_name, level, hours, status, created_at')
    .single();

  if (error) throw error;
  return mapSessionRow(data);
}

export async function deleteSessionRecord(userId, sessionId) {
  const supabase = requireClient();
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
  const supabase = requireClient();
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
    if (cleanHours <= 0 || cleanHours > 500) continue;

    sessionsToInsert.push({
      user_id: userId,
      student_id: matchedStudent ? matchedStudent.id : null,
      date: item.date,
      student_name: cleanName,
      level: String(item.level || '').trim().slice(0, 100),
      hours: cleanHours,
      status: normalizeStatus(item.status),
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
