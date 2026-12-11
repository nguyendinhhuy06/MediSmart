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

const {
  toVnDateStr,
  aggregateVisitsReport,
  aggregateAppointmentsReport,
  aggregateRevenueReport,
  aggregateInventoryReport,
} = await import('../frontend/js/utils/reports.js');
const { api } = await import('../frontend/js/api.js');

// 1. Timezone boundary check (23:59 & 00:00 VN time even when TZ=America/New_York)
// 2026-12-08T17:30:00Z is 2026-12-09 00:30 in Asia/Ho_Chi_Minh
assert.equal(toVnDateStr('2026-12-08T17:30:00.000Z'), '2026-12-09');
// 2026-12-08T16:59:00Z is 2026-12-08 23:59 in Asia/Ho_Chi_Minh
assert.equal(toVnDateStr('2026-12-08T16:59:00.000Z'), '2026-12-08');

// 2. Empty period & division by zero (no NaN / Infinity)
const emptyVisits = aggregateVisitsReport({ appointments: [], from: '2020-01-01', to: '2020-01-31' });
assert.equal(emptyVisits.totalVisits, 0);
const emptyAppts = aggregateAppointmentsReport({ appointments: [], from: '2020-01-01', to: '2020-01-31' });
assert.equal(emptyAppts.total, 0);
assert.equal(emptyAppts.cancelRate, null);
assert.equal(emptyAppts.noShowRate, null);

// 3. Cross-month / cross-year + 1-day + inactive specialty/doctor + group sum === total
const boundaryAppts = [
  { id: 1, date: '2025-12-31', specialtyId: 5, doctorId: 7, status: 'completed' },
  { id: 2, date: '2025-12-31', specialtyId: 5, doctorId: 7, status: 'completed' },
  { id: 3, date: '2026-01-01', specialtyId: 5, doctorId: 7, status: 'completed' },
  { id: 4, date: '2026-01-01', specialtyId: 1, doctorId: 1, status: 'cancelled' },
  { id: 5, date: '2026-01-01', specialtyId: 1, doctorId: 1, status: 'no_show' },
];
const crossVisits = aggregateVisitsReport({
  appointments: boundaryAppts,
  specialties: [{ id: 5, name: 'Răng Hàm Mặt', status: 'inactive' }, { id: 1, name: 'Nội tổng quát', status: 'active' }],
  doctors: [{ id: 7, name: 'BS. Lê Minh Tuấn', status: 'inactive' }],
  from: '2025-12-30',
  to: '2026-01-02',
  groupBy: 'day',
});
assert.equal(crossVisits.totalVisits, 3);
assert.equal(crossVisits.bySpecialty.reduce((s, x) => s + x.count, 0), crossVisits.totalVisits);
assert.equal(crossVisits.byDoctor.reduce((s, x) => s + x.count, 0), crossVisits.totalVisits);
assert.ok(crossVisits.bySpecialty[0].name.includes('(đã ngừng)'));
assert.ok(crossVisits.byDoctor[0].name.includes('(đã ngừng)'));

const crossAppts = aggregateAppointmentsReport({
  appointments: boundaryAppts,
  from: '2025-12-30',
  to: '2026-01-02',
});
assert.equal(crossAppts.total, 5);
assert.equal(crossAppts.cancelRate, 20.0);
assert.equal(crossAppts.noShowRate, 20.0);

// 4. Revenue: paid only, minus refunds, preserves historical invoice price
const rev = aggregateRevenueReport({
  invoices: [
    { id: 1, specialtyId: 1, status: 'paid', total: 500000, refundAmount: 0, paidAt: '2026-01-01T09:00:00+07:00', items: [{ name: 'Khám', category: 'service', price: 500000, quantity: 1 }] },
    { id: 2, specialtyId: 1, status: 'paid', total: 400000, refundAmount: 100000, paidAt: '2026-01-01T10:00:00+07:00', items: [{ name: 'Khám', category: 'service', price: 400000, quantity: 1 }] },
    { id: 3, specialtyId: 1, status: 'pending', total: 300000, createdAt: '2026-01-01T11:00:00+07:00' },
  ],
  specialties: [{ id: 1, name: 'Nội tổng quát', status: 'active' }],
  from: '2026-01-01',
  to: '2026-01-01',
});
assert.equal(rev.totalRevenue, 800000);
assert.equal(rev.totalRefunded, 100000);
assert.equal(rev.unpaid.count, 1);
assert.equal(rev.unpaid.totalAmount, 300000);
assert.equal(rev.bySpecialty.reduce((s, x) => s + x.amount, 0), rev.totalRevenue);

// 5. Inventory aggregation
const invRpt = aggregateInventoryReport([
  { stock: 10, minStock: 50, expiryDate: '2026-12-20' },
  { stock: 100, minStock: 50, expiryDate: '2026-12-01' },
], '2026-12-08');
assert.equal(invRpt.belowMinStock, 1);
assert.equal(invRpt.expiring30, 1);
assert.equal(invRpt.expired, 1);

// 6. API integration: non-admin 403, admin matches /dashboard/overview, privacy scan
const apiSrc = fs.readFileSync('frontend/js/api.js', 'utf8');
const patientPwd = apiSrc.match(/patient\s*:\s*'([^']+)'/)[1];
const adminPwd = apiSrc.match(/admin\s*:\s*'([^']+)'/)[1];

const patLogin = await api.post('/auth/login', { username: 'patient@medismart.vn', password: patientPwd });
localStorage.setItem('medismart_token', patLogin.data.token);
localStorage.setItem('medismart_user', JSON.stringify(patLogin.data.user));
await assert.rejects(() => api.get('/reports/visits'), /quyền/);

const admLogin = await api.post('/auth/login', { username: 'admin@medismart.vn', password: adminPwd });
localStorage.setItem('medismart_token', admLogin.data.token);
localStorage.setItem('medismart_user', JSON.stringify(admLogin.data.user));

const todayStr = toVnDateStr();
const [dashOv, rptTodayVisits, rptTodayAppts, rptTodayRev, rptInv] = await Promise.all([
  api.get('/dashboard/overview'),
  api.get(`/reports/visits?from=${todayStr}&to=${todayStr}`),
  api.get(`/reports/appointments?from=${todayStr}&to=${todayStr}`),
  api.get(`/reports/revenue?from=${todayStr}&to=${todayStr}`),
  api.get('/reports/inventory'),
]);

assert.equal(dashOv.data.todayAppointments.value, rptTodayAppts.data.total, 'Dashboard todayAppointments must match /reports/appointments');
assert.equal(dashOv.data.completedVisits.value, rptTodayVisits.data.totalVisits, 'Dashboard completedVisits must match /reports/visits');
assert.equal(dashOv.data.todayRevenue.value, rptTodayRev.data.totalRevenue, 'Dashboard todayRevenue must match /reports/revenue');

const combinedJson = JSON.stringify([rptTodayVisits.data, rptTodayAppts.data, rptTodayRev.data, rptInv.data]);
for (const forbidden of ['patientName', 'patientId', 'diagnosis', 'prescription', 'conclusion', 'symptoms']) {
  assert.equal(combinedJson.includes(`"${forbidden}"`), false, `Report response must not contain ${forbidden}`);
}

console.log('ALL_REPORTS_NODE_TESTS_PASSED');
