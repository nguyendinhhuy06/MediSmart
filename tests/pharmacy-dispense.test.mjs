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
    location: { pathname: '/pages/pharmacy/dispense.html', href: 'http://localhost:3000/pages/pharmacy/dispense.html' }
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
await assert.rejects(() => api.get('/pharmacy/dispenses'), (err) => err && err.statusCode === 403);

await loginAs('pharmacist@medismart.vn', 'pharm123');

const listRes = await api.get('/pharmacy/dispenses');
assert.equal(listRes.success, true);
const rx901 = listRes.data.find(r => r.code === 'DT-2026-901');
const rx903 = listRes.data.find(r => r.code === 'DT-2026-903');
assert.ok(rx901 && rx903);

// 2. Inactive medicine & expired batch blocked + transaction rollback (stock unchanged)
const batchesBeforeFail = JSON.parse(localStorage.getItem('medismart_mock_batches') || '[]');
const med1Batch = rx901.items[0].fefoBatches[0];

// Inactive medicine 204 in DT-2026-903
await assert.rejects(
    () => api.post(`/pharmacy/dispenses/${rx903.id}/dispense`, {
        items: [{ medicineId: 204, batchId: 6304, quantity: 1 }]
    }),
    (err) => err && err.statusCode === 409
);

// Expired batch 104 in DT-2026-903
const expBatch104 = batchesBeforeFail.find(b => Number(b.medicineId) === 104);
await assert.rejects(
    () => api.post(`/pharmacy/dispenses/${rx903.id}/dispense`, {
        items: [{ medicineId: 104, batchId: expBatch104.id, quantity: 1 }]
    }),
    (err) => err && err.statusCode === 409
);

// 3. Atomic transaction test: 1 valid item + 1 invalid over-prescribed item -> NEITHER deducts stock
await assert.rejects(
    () => api.post(`/pharmacy/dispenses/${rx901.id}/dispense`, {
        items: [
            { medicineId: 1, batchId: med1Batch.id, quantity: 5 },
            { medicineId: 103, batchId: rx901.items[1].fefoBatches[0].id, quantity: 999 }
        ]
    }),
    (err) => err && err.statusCode === 400
);
const batchesAfterFail = JSON.parse(localStorage.getItem('medismart_mock_batches') || '[]');
assert.equal(
    batchesAfterFail.find(b => Number(b.id) === Number(med1Batch.id)).quantity,
    med1Batch.quantity,
    'Failed transaction must NOT deduct batch stock'
);

// 4. Insufficient stock blocked (409)
const lowBatches = JSON.parse(localStorage.getItem('medismart_mock_batches') || '[]');
const origQty = med1Batch.quantity;
const targetIdx = lowBatches.findIndex(b => Number(b.id) === Number(med1Batch.id));
lowBatches[targetIdx].quantity = 5;
localStorage.setItem('medismart_mock_batches', JSON.stringify(lowBatches));
await assert.rejects(
    () => api.post(`/pharmacy/dispenses/${rx901.id}/dispense`, {
        items: [{ medicineId: 1, batchId: med1Batch.id, quantity: 10 }],
        idempotencyKey: 'test-insufficient'
    }),
    (err) => err && err.statusCode === 409
);
lowBatches[targetIdx].quantity = origQty;
localStorage.setItem('medismart_mock_batches', JSON.stringify(lowBatches));

// 5. Partial dispense -> status 'partially_dispensed', original prescribedQty unchanged, batch stock reduced
const partRes = await api.post(`/pharmacy/dispenses/${rx901.id}/dispense`, {
    items: [{ medicineId: 1, batchId: med1Batch.id, quantity: 10 }],
    note: 'Cấp trước 10 viên Paracetamol',
    idempotencyKey: 'idem-part-1'
});
assert.equal(partRes.data.dispenseStatus, 'partially_dispensed');
assert.equal(partRes.data.items[0].prescribedQty, 15);
assert.equal(partRes.data.items[0].dispensedQty, 10);
assert.equal(partRes.data.items[0].remainingQty, 5);
assert.equal(partRes.data.dispenseHistory.length, 1);

const batchAfterPart = JSON.parse(localStorage.getItem('medismart_mock_batches') || '[]')
    .find(b => Number(b.id) === Number(med1Batch.id));
assert.equal(batchAfterPart.quantity, med1Batch.quantity - 10);

// 6. Duplicate transaction with same idempotencyKey does NOT double-deduct
const dupRes = await api.post(`/pharmacy/dispenses/${rx901.id}/dispense`, {
    items: [{ medicineId: 1, batchId: med1Batch.id, quantity: 10 }],
    idempotencyKey: 'idem-part-1'
});
assert.equal(dupRes.data.items[0].dispensedQty, 10);
const batchAfterDup = JSON.parse(localStorage.getItem('medismart_mock_batches') || '[]')
    .find(b => Number(b.id) === Number(med1Batch.id));
assert.equal(batchAfterDup.quantity, med1Batch.quantity - 10);

// 7. Complete remaining items -> 'dispensed', syncs with dashboard, blocks further dispense
const item2Batch = rx901.items[1].fefoBatches[0];
const compRes = await api.post(`/pharmacy/dispenses/${rx901.id}/dispense`, {
    items: [
        { medicineId: 1, batchId: med1Batch.id, quantity: 5 },
        { medicineId: 103, batchId: item2Batch.id, quantity: 5 }
    ],
    note: 'Cấp đủ phần còn lại',
    idempotencyKey: 'idem-comp-2'
});
assert.equal(compRes.data.dispenseStatus, 'dispensed');
assert.equal(compRes.data.dispenseHistory.length, 2);

await assert.rejects(
    () => api.post(`/pharmacy/dispenses/${rx901.id}/dispense`, {
        items: [{ medicineId: 1, batchId: med1Batch.id, quantity: 1 }]
    }),
    (err) => err && err.statusCode === 409
);

const dashAfter = (await api.get('/pharmacy/dashboard')).data;
assert.ok(dashAfter.stats.dispensedTodayCount >= 1);

console.log('PASS pharmacy-dispense.test.mjs');
