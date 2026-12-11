import assert from 'node:assert/strict';

const lsStore = new Map();
const ssStore = new Map();

globalThis.localStorage = {
    getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
    setItem: (k, v) => lsStore.set(k, String(v)),
    removeItem: (k) => lsStore.delete(k),
    clear: () => lsStore.clear(),
    key: (i) => Array.from(lsStore.keys())[i] ?? null,
    get length() { return lsStore.size; }
};

globalThis.sessionStorage = {
    getItem: (k) => (ssStore.has(k) ? ssStore.get(k) : null),
    setItem: (k, v) => ssStore.set(k, String(v)),
    removeItem: (k) => lsStore.delete(k),
    clear: () => lsStore.clear(),
    key: (i) => Array.from(ssStore.keys())[i] ?? null,
    get length() { return ssStore.size; }
};

globalThis.window = {
    location: { pathname: '/pages/doctor/queue.html', href: 'http://localhost:3000/pages/doctor/queue.html' }
};

const { api } = await import('../frontend/js/api.js');

async function loginAs(username, password) {
    const res = await api.post('/auth/login', { username, password });
    assert.equal(res.success, true);
    localStorage.setItem('medismart_token', res.data.token);
    localStorage.setItem('medismart_user', JSON.stringify(res.data.user));
}

await loginAs('doctor@medismart.vn', 'doctor123');

// 1. Enriched doctor queue
const qRes = await api.get('/doctor/queue');
assert.equal(qRes.success, true);
assert.ok(qRes.data.tickets.length > 0);
const first = qRes.data.tickets.find(t => t.status === 'waiting') || qRes.data.tickets[0];
assert.ok(first.patientCode);
assert.ok(first.checkedInAt);
assert.equal(typeof first.waitMinutes, 'number');

// 2. Doctor cannot reorder queue (403)
await assert.rejects(
    () => api.patch('/queue/reorder', { doctorId: 1, orderedIds: [first.id] }),
    (err) => err && err.statusCode === 403
);

// 3. Call & start updates queue + removes from public display waiting list
await api.post(`/doctor/queue/${first.id}/call`, { confirmSwitch: true });
await api.post(`/doctor/queue/${first.id}/start`, { confirmSwitch: true });

const dispRes = await api.get('/queue/display');
const docBoard = dispRes.data.boards.find(b => Number(b.doctorId) === 1);
assert.ok(!docBoard.next.some(n => n.ticketCode === first.ticketCode), 'Started patient must not stay in public waiting list');

// 4. Mark done updates status + dashboard without creating duplicates
const beforeDash = (await api.get('/doctor/dashboard')).data;
const doneRes = await api.post(`/doctor/queue/${first.id}/done`, {});
assert.equal(doneRes.data.status, 'done');

// Idempotent repeated done call does not duplicate
await api.post(`/doctor/queue/${first.id}/done`, {});
const afterQ = (await api.get('/doctor/queue')).data;
assert.equal(afterQ.tickets.filter(t => Number(t.id) === Number(first.id)).length, 1);

const afterDash = (await api.get('/doctor/dashboard')).data;
assert.ok(afterDash.todayStats.completedCount >= beforeDash.todayStats.completedCount);

// 5. Skip requires reason when callCount < 3
const waitingTicket = afterQ.tickets.find(t => t.status === 'waiting');
if (waitingTicket) {
    await assert.rejects(
        () => api.post(`/doctor/queue/${waitingTicket.id}/skip`, { reason: '' }),
        (err) => err && err.statusCode === 409
    );
    const skipRes = await api.post(`/doctor/queue/${waitingTicket.id}/skip`, { reason: 'Bệnh nhân hẹn lại chiều' });
    assert.equal(skipRes.data.status, 'skipped');
    assert.equal(skipRes.data.skipReason, 'Bệnh nhân hẹn lại chiều');
}

console.log('PASS doctor-queue.test.mjs');
