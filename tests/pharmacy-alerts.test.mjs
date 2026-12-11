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
    location: { pathname: '/pages/pharmacy/alerts.html', href: 'http://localhost:3000/pages/pharmacy/alerts.html' }
};

const { api } = await import('../frontend/js/api.js');

async function loginAs(username, password) {
    const res = await api.post('/auth/login', { username, password });
    assert.equal(res.success, true);
    localStorage.setItem('medismart_token', res.data.token);
    localStorage.setItem('medismart_user', JSON.stringify(res.data.user));
}

// 1. Role guard
await loginAs('doctor@medismart.vn', 'doctor123');
await assert.rejects(() => api.get('/pharmacy/alerts'), (err) => err && err.statusCode === 403);

await loginAs('pharmacist@medismart.vn', 'pharm123');

// 2. Dynamic generation + no duplicates across repeated calls
const res1 = await api.get('/pharmacy/alerts');
const res2 = await api.get('/pharmacy/alerts');
assert.equal(res1.data.length, res2.data.length, 'Reloading must not duplicate alerts');
const keys = new Set(res1.data.map(a => a.key));
assert.equal(keys.size, res1.data.length, 'Alert keys must be unique');

assert.ok(res1.data.some(a => a.type === 'expired'));
assert.ok(res1.data.some(a => a.type === 'expiring_soon'));
assert.ok(res1.data.some(a => a.type === 'low_stock'));
assert.ok(res1.data.some(a => a.type === 'batch_issue'));
assert.ok(res1.data.some(a => a.type === 'rx_unavailable'));

// 3. Cannot resolve expired alert while batch is still exportable (409)
const expAlert = res1.data.find(a => a.type === 'expired' && !a.exportLocked);
assert.ok(expAlert);

await assert.rejects(
    () => api.patch(`/pharmacy/alerts/${encodeURIComponent(expAlert.key)}`, { action: 'resolve' }),
    (err) => err && err.statusCode === 409
);

// Acknowledge & add note
const ack = await api.patch(`/pharmacy/alerts/${encodeURIComponent(expAlert.key)}`, { action: 'acknowledge', note: 'Đang kiểm tra lô' });
assert.equal(ack.data.status, 'acknowledged');
assert.equal(ack.data.notes.length, 1);

// Lock batch -> then resolve succeeds
await api.post(`/pharmacy/batches/${expAlert.batchId}/lock-export`, {});
const resolved = await api.patch(`/pharmacy/alerts/${encodeURIComponent(expAlert.key)}`, { action: 'resolve', note: 'Đã khóa xuất chờ hủy' });
assert.equal(resolved.data.status, 'resolved');

console.log('PASS pharmacy-alerts.test.mjs');
