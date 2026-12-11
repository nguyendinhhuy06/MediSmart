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
    location: { pathname: '/pages/reception/invoices.html', href: 'http://localhost:3000/pages/reception/invoices.html' }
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
await assert.rejects(() => api.get('/invoices'), (err) => err && err.statusCode === 403);

await loginAs('receptionist@medismart.vn', 'recep123');

// 2. Seeded diverse invoices
const allRes = await api.get('/invoices');
assert.equal(allRes.success, true);
const list = allRes.data;
assert.ok(list.some(i => i.status === 'unpaid'), 'Has unpaid seed invoice');
assert.ok(list.some(i => i.status === 'partially_paid'), 'Has partially_paid seed invoice');
assert.ok(list.some(i => i.status === 'paid'), 'Has paid seed invoice');
assert.ok(list.some(i => i.items.length >= 3), 'Has multi-service seed invoice');
assert.ok(list.some(i => i.payments.length >= 2), 'Has multi-payment seed invoice');

// 3. Filters
const partialRes = await api.get('/invoices?status=partially_paid');
assert.ok(partialRes.data.every(i => i.status === 'partially_paid'));

const transferRes = await api.get('/invoices?method=transfer');
assert.ok(transferRes.data.every(i => i.payments.some(p => p.method === 'transfer')));

// 4. Create invoice + duplicate appointmentId guard
const createRes = await api.post('/invoices', {
    patientId: 1,
    appointmentId: 99100,
    appointmentCode: 'APT-99100',
    items: [
        { serviceId: 1, name: 'Khám Nội tổng quát', unitPrice: 300000, quantity: 1 },
        { serviceId: null, name: 'Phí vật tư', unitPrice: 50000, quantity: 2 }
    ]
});
assert.equal(createRes.success, true);
const inv = createRes.data;
assert.equal(inv.total, 400000);
assert.equal(inv.paidAmount, 0);
assert.equal(inv.remainingAmount, 400000);
assert.equal(inv.status, 'unpaid');

// Duplicate appointmentId must fail with 409
await assert.rejects(
    () => api.post('/invoices', {
        patientId: 1,
        appointmentId: 99100,
        items: [{ name: 'Khám lại', unitPrice: 100000, quantity: 1 }]
    }),
    (err) => err && err.statusCode === 409
);

// 5. Payment validation rules
// Negative amount rejected
await assert.rejects(
    () => api.post(`/invoices/${inv.id}/payments`, { amount: -50000, method: 'cash' }),
    (err) => err && err.statusCode === 400
);

// Zero amount rejected
await assert.rejects(
    () => api.post(`/invoices/${inv.id}/payments`, { amount: 0, method: 'cash' }),
    (err) => err && err.statusCode === 400
);

// Overpayment rejected
await assert.rejects(
    () => api.post(`/invoices/${inv.id}/payments`, { amount: 450000, method: 'cash' }),
    (err) => err && err.statusCode === 400
);

// Partial payment (cash)
const p1 = await api.post(`/invoices/${inv.id}/payments`, {
    amount: 150000,
    method: 'cash',
    note: 'Đợt 1',
    idempotencyKey: 'idem-1'
});
assert.equal(p1.data.status, 'partially_paid');
assert.equal(p1.data.total, 400000); // total immutable
assert.equal(p1.data.paidAmount, 150000);
assert.equal(p1.data.remainingAmount, 250000);
assert.equal(p1.data.payments.length, 1);

// Idempotency key prevents duplicate charge
const p1Dup = await api.post(`/invoices/${inv.id}/payments`, {
    amount: 150000,
    method: 'cash',
    note: 'Đợt 1',
    idempotencyKey: 'idem-1'
});
assert.equal(p1Dup.data.paidAmount, 150000);
assert.equal(p1Dup.data.payments.length, 1);

// Second payment (transfer) completes invoice
const p2 = await api.post(`/invoices/${inv.id}/payments`, {
    amount: 250000,
    method: 'transfer',
    note: 'Đợt 2',
    idempotencyKey: 'idem-2'
});
assert.equal(p2.data.status, 'paid');
assert.equal(p2.data.total, 400000);
assert.equal(p2.data.paidAmount, 400000);
assert.equal(p2.data.remainingAmount, 0);
assert.equal(p2.data.payments.length, 2);
assert.ok(p2.data.paidAt);

// Cannot pay already paid invoice
await assert.rejects(
    () => api.post(`/invoices/${inv.id}/payments`, { amount: 10000, method: 'cash' }),
    (err) => err && err.statusCode === 409
);

// Persistence check
const fetched = await api.get(`/invoices/${inv.id}`);
assert.equal(fetched.data.status, 'paid');
assert.equal(fetched.data.payments.length, 2);

console.log('PASS reception-invoices.test.mjs');
