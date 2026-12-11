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
    location: { pathname: '/pages/pharmacy/batches.html', href: 'http://localhost:3000/pages/pharmacy/batches.html' }
};

const { api } = await import('../frontend/js/api.js');
const { toVnDateStr, addDaysVn } = await import('../frontend/js/utils/reports.js');

async function loginAs(username, password) {
    const res = await api.post('/auth/login', { username, password });
    assert.equal(res.success, true);
    localStorage.setItem('medismart_token', res.data.token);
    localStorage.setItem('medismart_user', JSON.stringify(res.data.user));
}

// 1. Role guard
await loginAs('doctor@medismart.vn', 'doctor123');
await assert.rejects(() => api.get('/pharmacy/batches'), (err) => err && err.statusCode === 403);

await loginAs('pharmacist@medismart.vn', 'pharm123');
const todayVn = toVnDateStr();

// 2. FEFO sorting check
const listRes = await api.get('/pharmacy/batches');
assert.equal(listRes.success, true);
const activeInStock = listRes.data.filter(b => b.status !== 'expired' && b.quantity > 0);
for (let i = 1; i < activeInStock.length; i++) {
    assert.ok(
        String(activeInStock[i - 1].expiryDate) <= String(activeInStock[i].expiryDate),
        'FEFO must order nearest expiryDate first'
    );
}

// 3. Import validation rules
const validExp = addDaysVn(todayVn, 180);

// Reject expired batch
await assert.rejects(
    () => api.post('/pharmacy/batches', {
        medicineId: 1,
        batchCode: 'LO-EXP-TEST',
        supplier: 'NCC A',
        importedAt: todayVn,
        expiryDate: addDaysVn(todayVn, -1),
        initialQuantity: 50,
        importPrice: 2000
    }),
    (err) => err && err.statusCode === 400
);

// Reject expiry <= importedAt
await assert.rejects(
    () => api.post('/pharmacy/batches', {
        medicineId: 1,
        batchCode: 'LO-BAD-DATE',
        supplier: 'NCC A',
        importedAt: addDaysVn(todayVn, 10),
        expiryDate: addDaysVn(todayVn, 5),
        initialQuantity: 50,
        importPrice: 2000
    }),
    (err) => err && err.statusCode === 400
);

// Reject quantity <= 0
await assert.rejects(
    () => api.post('/pharmacy/batches', {
        medicineId: 1,
        batchCode: 'LO-ZERO-QTY',
        supplier: 'NCC A',
        importedAt: todayVn,
        expiryDate: validExp,
        initialQuantity: 0,
        importPrice: 2000
    }),
    (err) => err && err.statusCode === 400
);

// Valid import updates medicine stock
const medsBefore = (await api.get('/medicines?includeInactive=1')).data;
const med1Before = medsBefore.find(m => Number(m.id) === 1);

const impRes = await api.post('/pharmacy/batches', {
    medicineId: 1,
    batchCode: 'LO-VALID-2026',
    supplier: 'Công ty Dược Test',
    importedAt: todayVn,
    expiryDate: validExp,
    initialQuantity: 120,
    importPrice: 2500
});
assert.equal(impRes.success, true);
assert.equal(impRes.data.quantity, 120);
assert.equal(impRes.data.initialQuantity, 120);
assert.equal(impRes.data.exportedQuantity, 0);

const medsAfter = (await api.get('/medicines?includeInactive=1')).data;
const med1After = medsAfter.find(m => Number(m.id) === 1);
assert.equal(med1After.stock, med1Before.stock + 120);

// Duplicate batchCode for same medicine blocked (409)
await assert.rejects(
    () => api.post('/pharmacy/batches', {
        medicineId: 1,
        batchCode: 'LO-VALID-2026',
        supplier: 'Công ty Dược Test',
        importedAt: todayVn,
        expiryDate: validExp,
        initialQuantity: 10,
        importPrice: 2500
    }),
    (err) => err && err.statusCode === 409
);

// Direct stock edit blocked (405)
await assert.rejects(
    () => api.patch(`/pharmacy/batches/${impRes.data.id}`, { quantity: 999 }),
    (err) => err && (err.statusCode === 403 || err.statusCode === 405)
);

console.log('PASS pharmacy-batches.test.mjs');
