import assert from 'node:assert/strict';
import fs from 'node:fs';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
  key: (i) => Array.from(store.keys())[i] ?? null,
  get length() { return store.size; },
};
globalThis.sessionStorage = {
  _s: new Map(),
  getItem: (k) => (globalThis.sessionStorage._s.has(k) ? globalThis.sessionStorage._s.get(k) : null),
  setItem: (k, v) => globalThis.sessionStorage._s.set(k, String(v)),
  removeItem: (k) => globalThis.sessionStorage._s.delete(k),
  clear: () => globalThis.sessionStorage._s.clear(),
};

const { api } = await import('../frontend/js/api.js');
const { toVnDateStr, addDaysVn } = await import('../frontend/js/utils/reports.js');

const apiSrc = fs.readFileSync('frontend/js/api.js', 'utf8');
const recepPwd = apiSrc.match(/receptionist\s*:\s*'([^']+)'/)[1];

function setSession(res) {
  localStorage.setItem('medismart_token', res.data.token);
  localStorage.setItem('medismart_user', JSON.stringify(res.data.user));
}

const today = toVnDateStr();
const tomorrow = addDaysVn(today, 1);

setSession(await api.post('/auth/login', { username: 'receptionist@medismart.vn', password: recepPwd }));

// 1. Create 2 today confirmed appointments and 1 tomorrow confirmed appointment
const a1 = (await api.post('/appointments', { patientId: 1, doctorId: 1, date: today, time: '16:00', reason: 'Q1', status: 'confirmed' })).data;
const a2 = (await api.post('/appointments', { patientId: 2, doctorId: 1, date: today, time: '16:30', reason: 'Q2', status: 'confirmed' })).data;
const aTom = (await api.post('/appointments', { patientId: 3, doctorId: 1, date: tomorrow, time: '09:00', reason: 'Tomorrow', status: 'confirmed' })).data;

// 2. Check-in blocked for tomorrow; allowed for today; duplicate check-in blocked
await assert.rejects(() => api.post('/queue/check-in', { appointmentId: aTom.id }), (e) => e.statusCode === 409);

const t1 = (await api.post('/queue/check-in', { appointmentId: a1.id, priority: 'normal' })).data;
assert.match(t1.ticketCode, /^A\d{3}$/);
await assert.rejects(() => api.post('/queue/check-in', { appointmentId: a1.id }), (e) => e.statusCode === 409);

const t2 = (await api.post('/queue/check-in', { appointmentId: a2.id, priority: 'elderly' })).data;
assert.notEqual(t2.ticketCode, t1.ticketCode);
assert.equal(t2.priorityLabel, 'Người cao tuổi');

// 3. Reorder requires reason and writes audit log
await assert.rejects(() => api.patch('/queue/reorder', { doctorId: 1, orderedIds: [t2.id, t1.id] }), (e) => e.statusCode === 400);
await api.patch('/queue/reorder', { doctorId: 1, orderedIds: [t2.id, t1.id], reason: 'Ưu tiên người cao tuổi' });
const auditRaw = localStorage.getItem('medismart_mock_audit_logs') || '';
assert.ok(auditRaw.includes('REORDER_QUEUE'));
assert.ok(auditRaw.includes('Ưu tiên người cao tuổi'));

// 4. Call ticket -> updates public display & patient portal status; public display masks all PII
await api.patch(`/queue/${t2.id}/status`, { action: 'call' });

localStorage.removeItem('medismart_token');
localStorage.removeItem('medismart_user');
const pubRes = await api.get('/queue/display');
const pubJson = JSON.stringify(pubRes.data);
assert.ok(pubJson.includes(t2.ticketCode));
assert.equal(pubJson.includes('Nguyễn Văn Hùng'), false, 'Public display must NOT contain full patient name');
assert.equal(pubJson.includes('0987654321'), false, 'Public display must NOT contain phone');
assert.equal(pubJson.includes('BN-002'), false, 'Public display must NOT contain patient code');

// 5. Portal /queue/status reads same queue store
setSession(await api.post('/auth/login', { username: 'receptionist@medismart.vn', password: recepPwd }));
const portalQ = await api.get(`/queue/status?appointmentId=${a1.id}`);
assert.equal(portalQ.data.ticketCode, t1.ticketCode);
assert.equal(portalQ.data.currentTicketCode, t2.ticketCode);

// 6. Skip requires 3 calls or reason; requeue restores waiting
await assert.rejects(() => api.patch(`/queue/${t1.id}/status`, { action: 'skip' }), (e) => e.statusCode === 409);
await api.patch(`/queue/${t1.id}/status`, { action: 'skip', reason: 'Khách ra ngoài' });
const requeued = (await api.patch(`/queue/${t1.id}/status`, { action: 'requeue' })).data;
assert.equal(requeued.status, 'waiting');

console.log('ALL_RECEPTION_QUEUE_NODE_TESTS_PASSED');
