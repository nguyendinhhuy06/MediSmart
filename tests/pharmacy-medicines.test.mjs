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
    location: { pathname: '/pages/pharmacy/medicines.html', href: 'http://localhost:3000/pages/pharmacy/medicines.html' }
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
await assert.rejects(
    () => api.post('/medicines', { name: 'Test', activeIngredient: 'X', strength: '10mg' }),
    (err) => err && err.statusCode === 403
);

// 2. Pharmacist list & seed richness
await loginAs('pharmacist@medismart.vn', 'pharm123');
const allRes = await api.get('/medicines?includeInactive=1');
assert.ok(allRes.data.some(m => m.status === 'active'));
assert.ok(allRes.data.some(m => m.status === 'inactive'), 'Has inactive seed medicine');
assert.ok(allRes.data.some(m => m.allergyWarning), 'Has allergyWarning medicine');
const paraCount = allRes.data.filter(m => m.activeIngredient === 'Paracetamol').length;
assert.ok(paraCount >= 2, 'Has multiple strengths of Paracetamol');

// Default GET /medicines (doctor prescribing) MUST exclude inactive
const activeOnly = await api.get('/medicines');
assert.ok(activeOnly.data.every(m => m.status !== 'inactive'));

// 3. Create medicine (auto code)
const createdRes = await api.post('/medicines', {
    name: 'Cetirizine 10mg Test',
    activeIngredient: 'Cetirizine',
    strength: '10mg',
    dosageForm: 'Viên nén',
    unit: 'Viên',
    route: 'Đường uống',
    category: 'Dị ứng',
    price: 3000,
    allergyWarning: 'Thận trọng người dị ứng kháng histamin'
});
assert.equal(createdRes.success, true);
const med = createdRes.data;
assert.match(med.code, /^TH-\d+/);

// 4. Edit cannot change code (400)
await assert.rejects(
    () => api.patch(`/medicines/${med.id}`, { code: 'TH-FAKE', name: 'New' }),
    (err) => err && err.statusCode === 400
);
const updatedRes = await api.patch(`/medicines/${med.id}`, { strength: '20mg' });
assert.equal(updatedRes.data.strength, '20mg');
assert.equal(updatedRes.data.code, med.code);

// 5. Cannot hard-delete medicine with existing transactions/batches/prescriptions (409)
await assert.rejects(
    () => api.delete('/medicines/1'),
    (err) => err && err.statusCode === 409
);

// 6. Deactivate medicine -> disappears from active prescribing list, old prescriptions remain intact
const rxsBefore = JSON.parse(localStorage.getItem('medismart_mock_prescriptions') || '[]');
await api.patch(`/medicines/${med.id}/status`, { status: 'inactive', reason: 'Ngừng sử dụng test' });
const activeAfter = await api.get('/medicines');
assert.ok(!activeAfter.data.some(m => Number(m.id) === Number(med.id)));
const rxsAfter = JSON.parse(localStorage.getItem('medismart_mock_prescriptions') || '[]');
assert.equal(rxsAfter.length, rxsBefore.length);

console.log('PASS pharmacy-medicines.test.mjs');
