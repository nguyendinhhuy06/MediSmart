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
    location: { pathname: '/pages/pharmacy/dashboard.html', href: 'http://localhost:3000/pages/pharmacy/dashboard.html' }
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
await assert.rejects(() => api.get('/pharmacy/dashboard'), (err) => err && err.statusCode === 403);

// 2. Pharmacist baseline
await loginAs('pharmacist@medismart.vn', 'pharm123');
const base = (await api.get('/pharmacy/dashboard')).data;
assert.ok(base.stats.totalMedicineTypes > 0);
assert.ok(base.stats.totalBatches > 0);
assert.ok(base.charts.monthlyImportExport.length > 0);
assert.ok(base.charts.topExportedCategories.length > 0);

// 3. Dynamic update: add expired batch & out-of-stock medicine & pending prescription
const todayVn = toVnDateStr();
const batches = JSON.parse(localStorage.getItem('medismart_mock_batches') || '[]');
batches.push({
    id: 99101,
    batchCode: 'LO-TEST-EXP',
    medicineId: 1,
    medicineName: 'Paracetamol 500mg',
    quantity: 50,
    expiryDate: addDaysVn(todayVn, -5)
});
localStorage.setItem('medismart_mock_batches', JSON.stringify(batches));

const meds = JSON.parse(localStorage.getItem('medismart_mock_medicines') || '[]');
meds.push({
    id: 99102,
    code: 'TH-TEST-OOS',
    name: 'Thuốc Test Hết Hàng',
    category: 'Kháng sinh',
    unit: 'Viên',
    stock: 0,
    minStock: 20,
    status: 'active'
});
localStorage.setItem('medismart_mock_medicines', JSON.stringify(meds));

const rxs = JSON.parse(localStorage.getItem('medismart_mock_prescriptions') || '[]');
rxs.push({
    id: 99103,
    code: 'DT-TEST-PEND',
    patientName: 'Nguyễn Test Chờ Cấp',
    doctorName: 'PGS.TS Nguyễn Văn Minh',
    status: 'active',
    dispenseStatus: 'pending',
    bypassedWarnings: true,
    bypassWarningReason: 'Test kiểm tra',
    medicines: [{ id: 1, name: 'Paracetamol 500mg', quantity: 10 }],
    createdAt: new Date().toISOString()
});
localStorage.setItem('medismart_mock_prescriptions', JSON.stringify(rxs));

const updated = (await api.get('/pharmacy/dashboard')).data;
assert.equal(updated.stats.expiredCount, base.stats.expiredCount + 1);
assert.equal(updated.stats.totalBatches, base.stats.totalBatches + 1);
assert.equal(updated.stats.totalStockQuantity, base.stats.totalStockQuantity + 50);
assert.equal(updated.stats.outOfStockCount, base.stats.outOfStockCount + 1);
assert.equal(updated.stats.pendingPrescriptionsCount, base.stats.pendingPrescriptionsCount + 1);
assert.ok(updated.attention.problematicPrescriptionsList.some(p => p.code === 'DT-TEST-PEND'));

console.log('PASS pharmacy-dashboard.test.mjs');
