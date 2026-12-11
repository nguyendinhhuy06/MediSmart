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
    location: { pathname: '/pages/doctor/history.html', href: 'http://localhost:3000/pages/doctor/history.html' }
};

const { api } = await import('../frontend/js/api.js');

async function loginAs(username, password) {
    const res = await api.post('/auth/login', { username, password });
    assert.equal(res.success, true);
    localStorage.setItem('medismart_token', res.data.token);
    localStorage.setItem('medismart_user', JSON.stringify(res.data.user));
}

// 1. Role guard
await loginAs('receptionist@medismart.vn', 'recep123');
await assert.rejects(() => api.get('/doctor/history'), (err) => err && err.statusCode === 403);

// 2. Doctor history list & scope
await loginAs('doctor@medismart.vn', 'doctor123');
const allRes = await api.get('/doctor/history');
assert.equal(allRes.success, true);
assert.ok(allRes.data.records.length > 0);

// Unauthorized patientId blocked 403
await assert.rejects(() => api.get('/doctor/history?patientId=9999'), (err) => err && err.statusCode === 403);

// 3. Filters: q & date range
const firstRec = allRes.data.records[0];
const byCode = await api.get(`/doctor/history?q=${encodeURIComponent(firstRec.code)}`);
assert.ok(byCode.data.records.some(r => r.code === firstRec.code));

const emptyRange = await api.get('/doctor/history?from=2099-01-01&to=2099-01-02');
assert.equal(emptyRange.data.records.length, 0);

// 4. Cannot delete medical record (405) & cannot edit confirmed record (409)
await assert.rejects(() => api.delete(`/exams/${firstRec.id}`), (err) => err && err.statusCode === 405);
await assert.rejects(() => api.delete(`/records/${firstRec.id}`), (err) => err && err.statusCode === 405);

const confirmedOwn = allRes.data.records.find(r => r.examStatus === 'confirmed' && Number(r.doctorId) === 1);
if (confirmedOwn) {
    await assert.rejects(
        () => api.patch(`/exams/${confirmedOwn.id}`, { diagnosis: 'Sửa trái phép' }),
        (err) => err && err.statusCode === 409
    );
}

console.log('PASS doctor-history.test.mjs');
