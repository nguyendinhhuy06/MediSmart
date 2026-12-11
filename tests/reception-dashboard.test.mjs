import assert from 'node:assert/strict';

// Mock localStorage & sessionStorage before importing api.js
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
    location: { pathname: '/pages/reception/dashboard.html', href: 'http://localhost:3000/pages/reception/dashboard.html' }
};

const { api } = await import('../frontend/js/api.js');
const { toVnDateStr } = await import('../frontend/js/utils/reports.js');

async function loginAs(account, password) {
    const res = await api.post('/auth/login', { username: account, password });
    assert.equal(res.success, true);
    localStorage.setItem('medismart_token', res.data.token);
    localStorage.setItem('medismart_user', JSON.stringify(res.data.user));
}

// 1. Role guard: non-receptionist gets 403
await loginAs('admin@medismart.vn', 'admin123');
await assert.rejects(
    () => api.get('/reception/dashboard'),
    (err) => err && err.statusCode === 403
);

// 2. Receptionist login & baseline dashboard
await loginAs('receptionist@medismart.vn', 'recep123');
const baseRes = await api.get('/reception/dashboard');
assert.equal(baseRes.success, true);
const base = baseRes.data;
const todayVn = toVnDateStr();
assert.equal(base.today, todayVn);
assert.ok(base.overview.totalTodayAppointments >= 0);
assert.ok(Array.isArray(base.weeklyRevenue.series));
assert.equal(base.weeklyRevenue.series.length, 7);

// 3. Invoice change updates revenue & unpaid count
const invoices = JSON.parse(localStorage.getItem('medismart_mock_invoices') || '[]');
const addedPaidAmount = 350000;
invoices.push({
    id: 99901,
    code: 'INV-TEST-PAID',
    patientId: 1,
    specialtyId: 1,
    doctorId: 1,
    total: addedPaidAmount,
    status: 'paid',
    paidAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    items: [{ name: 'Khám nội tổng quát', price: addedPaidAmount, quantity: 1 }]
});
invoices.push({
    id: 99902,
    code: 'INV-TEST-UNPAID',
    patientId: 1,
    specialtyId: 1,
    doctorId: 1,
    total: 200000,
    status: 'pending',
    createdAt: new Date().toISOString(),
    items: [{ name: 'Xét nghiệm máu', price: 200000, quantity: 1 }]
});
localStorage.setItem('medismart_mock_invoices', JSON.stringify(invoices));

const afterInv = (await api.get('/reception/dashboard')).data;
assert.equal(afterInv.overview.todayRevenue, base.overview.todayRevenue + addedPaidAmount);
assert.equal(afterInv.overview.paidInvoicesCount, base.overview.paidInvoicesCount + 1);
assert.equal(afterInv.overview.unpaidInvoicesCount, base.overview.unpaidInvoicesCount + 1);

// 4. Check-in a confirmed today appointment updates checkedInCount & waitingQueueCount
const appts = JSON.parse(localStorage.getItem('medismart_mock_appointments') || '[]');
const newApptId = 99801;
appts.push({
    id: newApptId,
    code: 'APT-TEST-CHK',
    patientId: 1,
    patientName: 'Nguyễn Test Checkin',
    patientPhone: '0901112233',
    doctorId: 1,
    doctorName: 'PGS.TS Nguyễn Văn Minh',
    specialtyId: 1,
    specialty: 'Nội tổng quát',
    date: todayVn,
    time: '15:00',
    status: 'confirmed',
    reason: 'Kiểm tra sức khỏe',
    serviceName: 'Khám tổng quát',
    fee: 300000,
    createdAt: new Date().toISOString()
});
localStorage.setItem('medismart_mock_appointments', JSON.stringify(appts));

const beforeCheckin = (await api.get('/reception/dashboard')).data;
const checkinRes = await api.post('/queue/check-in', { appointmentId: newApptId });
assert.equal(checkinRes.success, true);
const createdTicket = checkinRes.data;

const afterCheckin = (await api.get('/reception/dashboard')).data;
assert.equal(afterCheckin.overview.checkedInCount, beforeCheckin.overview.checkedInCount + 1);
assert.equal(afterCheckin.overview.waitingQueueCount, beforeCheckin.overview.waitingQueueCount + 1);

// 5. Calling queue ticket updates calledTickets
const callRes = await api.patch(`/queue/${createdTicket.id}/status`, { action: 'call' });
assert.equal(callRes.success, true);

const afterCall = (await api.get('/reception/dashboard')).data;
assert.ok(
    afterCall.queueSummary.calledTickets.some(t => Number(t.id) === Number(createdTicket.id)),
    'Ticket just called must appear in queueSummary.calledTickets'
);

// 6. Creating SOS updates sosRequests list
const sosRes = await api.post('/sos', {
    callerName: 'Phạm Khẩn Cấp',
    phone: '0919998887',
    location: 'Quận 5, TP.HCM',
    description: 'Ngất xỉu đột ngột',
    priority: 'critical'
});
assert.equal(sosRes.success, true);

const afterSos = (await api.get('/reception/dashboard')).data;
assert.equal(afterSos.sosRequests.length, afterCall.sosRequests.length + 1);
assert.equal(afterSos.sosRequests[0].callerName, 'Phạm Khẩn Cấp');
assert.equal(afterSos.sosRequests[0].status, 'new');

console.log('PASS reception-dashboard.test.mjs');
