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
    removeItem: (k) => ssStore.delete(k),
    clear: () => ssStore.clear(),
    key: (i) => Array.from(ssStore.keys())[i] ?? null,
    get length() { return ssStore.size; }
};

globalThis.window = {
    location: { pathname: '/pages/reception/sos.html', href: 'http://localhost:3000/pages/reception/sos.html' }
};

const { api } = await import('../frontend/js/api.js');

async function loginAs(username, password) {
    const res = await api.post('/auth/login', { username, password });
    assert.equal(res.success, true);
    localStorage.setItem('medismart_token', res.data.token);
    localStorage.setItem('medismart_user', JSON.stringify(res.data.user));
}

// 1. Role guard
await loginAs('patient@medismart.vn', 'patient123');
await assert.rejects(() => api.get('/sos'), (err) => err && err.statusCode === 403);

await loginAs('receptionist@medismart.vn', 'recep123');

// 2. List & summary
const listRes = await api.get('/sos');
assert.equal(listRes.success, true);
assert.ok(listRes.data.length >= 4);
assert.ok(listRes.summary.unhandledCount >= 3);

// 3. Filter by status & priority
const newOnly = await api.get('/sos?status=new');
assert.ok(newOnly.data.every(s => s.status === 'new'));
const critOnly = await api.get('/sos?priority=critical');
assert.ok(critOnly.data.every(s => s.priority === 'critical'));

// 4. Create new SOS & test valid/invalid transitions
const createdRes = await api.post('/sos', {
    patientName: 'Võ Thị Hoa',
    phone: '0907778899',
    location: 'Quận 7, TP.HCM',
    description: 'Khó thở nhẹ, choáng váng',
    priority: 'high'
});
assert.equal(createdRes.success, true);
const sos = createdRes.data;
assert.equal(sos.status, 'new');

// Delete is forbidden
await assert.rejects(() => api.delete(`/sos/${sos.id}`), (err) => err && err.statusCode === 405);

// Invalid direct jump new -> completed blocked (409)
await assert.rejects(
    () => api.patch(`/sos/${sos.id}/status`, { toStatus: 'completed' }),
    (err) => err && err.statusCode === 409
);

// Valid: new -> contacting
const s1 = await api.patch(`/sos/${sos.id}/status`, { toStatus: 'contacting', note: 'Đang gọi điện' });
assert.equal(s1.data.status, 'contacting');
assert.ok(s1.data.assignedStaffName);
assert.equal(s1.data.history.length, 2);
assert.equal(s1.data.notes.length, 1);

// Add note
const n1 = await api.post(`/sos/${sos.id}/notes`, { text: 'Người nhà xác nhận đang ở nhà' });
assert.equal(n1.data.notes.length, 2);
assert.equal(n1.data.history.length, 3);

// Valid: contacting -> confirmed -> dispatched -> completed
const s2 = await api.patch(`/sos/${sos.id}/status`, { toStatus: 'confirmed' });
assert.equal(s2.data.status, 'confirmed');
const s3 = await api.patch(`/sos/${sos.id}/status`, { toStatus: 'dispatched' });
assert.equal(s3.data.status, 'dispatched');
const s4 = await api.patch(`/sos/${sos.id}/status`, { toStatus: 'completed', note: 'Hoàn tất hỗ trợ' });
assert.equal(s4.data.status, 'completed');

// Completed cannot transition further
await assert.rejects(
    () => api.patch(`/sos/${sos.id}/status`, { toStatus: 'contacting' }),
    (err) => err && err.statusCode === 409
);

console.log('PASS reception-sos.test.mjs');
