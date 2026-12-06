import {
  createStudentRecord,
  updateStudentRecord,
  deleteStudentRecord,
  createSessionRecord,
  updateSessionRecord,
  deleteSessionRecord
} from './store.js';

const CACHE_PREFIX = 'classtime_cloud_cache_';
const QUEUE_PREFIX = 'classtime_offline_queue_';

export function isOfflineLikeError(err) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('err_internet_disconnected')
  );
}

export function loadCloudCache(userId) {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.students) && Array.isArray(parsed.sessions)) {
      return { students: parsed.students, sessions: parsed.sessions };
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

export function saveCloudCache(userId, students, sessions) {
  try {
    localStorage.setItem(
      `${CACHE_PREFIX}${userId}`,
      JSON.stringify({ students, sessions, updatedAt: new Date().toISOString() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOfflineQueue(userId) {
  try {
    const raw = localStorage.getItem(`${QUEUE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(userId, queue) {
  try {
    localStorage.setItem(`${QUEUE_PREFIX}${userId}`, JSON.stringify(queue));
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueOfflineOp(userId, op) {
  const queue = loadOfflineQueue(userId);
  queue.push({ ...op, queuedAt: new Date().toISOString() });
  saveOfflineQueue(userId, queue);
  return queue.length;
}

export function makeTempId(prefix) {
  return `offline_${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function isTempId(id) {
  return typeof id === 'string' && id.startsWith('offline_');
}

export async function flushOfflineQueue(userId) {
  const queue = loadOfflineQueue(userId);
  if (queue.length === 0) return { processed: 0, remaining: 0 };

  const idMap = new Map();
  let processed = 0;

  for (let i = 0; i < queue.length; i++) {
    const op = queue[i];
    try {
      if (op.type === 'create_student') {
        const created = await createStudentRecord(userId, op.payload);
        if (op.tempId) idMap.set(op.tempId, created.id);
      } else if (op.type === 'update_student') {
        const targetId = idMap.get(op.studentId) || op.studentId;
        await updateStudentRecord(userId, targetId, op.payload);
      } else if (op.type === 'delete_student') {
        const targetId = idMap.get(op.studentId) || op.studentId;
        if (!isTempId(targetId)) {
          await deleteStudentRecord(userId, targetId);
        }
      } else if (op.type === 'create_session') {
        const resolvedStudentId = op.payload.studentId
          ? idMap.get(op.payload.studentId) || op.payload.studentId
          : null;
        const created = await createSessionRecord(userId, {
          ...op.payload,
          studentId: resolvedStudentId && !isTempId(resolvedStudentId) ? resolvedStudentId : null
        });
        if (op.tempId) idMap.set(op.tempId, created.id);
      } else if (op.type === 'update_session') {
        const targetId = idMap.get(op.sessionId) || op.sessionId;
        if (!isTempId(targetId)) {
          await updateSessionRecord(userId, targetId, op.payload);
        }
      } else if (op.type === 'delete_session') {
        const targetId = idMap.get(op.sessionId) || op.sessionId;
        if (!isTempId(targetId)) {
          await deleteSessionRecord(userId, targetId);
        }
      }
      processed += 1;
    } catch (err) {
      if (isOfflineLikeError(err)) {
        const remaining = queue.slice(i);
        saveOfflineQueue(userId, remaining);
        return { processed, remaining: remaining.length, pausedOffline: true };
      }
      // Skip non-transient conflict error (e.g. duplicate deleted row) and keep syncing rest
      processed += 1;
    }
  }

  saveOfflineQueue(userId, []);
  return { processed, remaining: 0 };
}
