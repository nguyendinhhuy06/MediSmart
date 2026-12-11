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
    location: { pathname: '/pages/doctor/exam.html', href: 'http://localhost:3000/pages/doctor/exam.html' }
};

const { checkPrescriptionSafety, checkVitalSignsWarnings } = await import('../frontend/js/utils/doctor-clinical.js');
const { api } = await import('../frontend/js/api.js');

// 1. Prescription safety: discontinued + missing + allergy + duplicate
const catalog = [
    { id: 1, name: 'Amoxicillin 500mg', genericName: 'Amoxicillin', status: 'active', stock: 100 },
    { id: 2, name: 'Cefalexin 500mg', genericName: 'Cefalexin', status: 'inactive', stock: 20 },
    { id: 3, name: 'Paracetamol 500mg', genericName: 'Paracetamol', status: 'active', stock: 200 }
];
const safety = checkPrescriptionSafety({
    medicines: [
        { id: 1, name: 'Amoxicillin 500mg' },
        { id: 2, name: 'Cefalexin 500mg' },
        { id: 999, name: 'Thuốc Ngoài Danh Mục' },
        { id: 3, name: 'Paracetamol 500mg' },
        { id: 3, name: 'Panadol 500mg', genericName: 'Paracetamol' }
    ],
    allergies: ['Penicillin'],
    drugCatalog: catalog
});
assert.equal(safety.hasWarnings, true);
assert.equal(safety.allergyMatches.length, 1);
assert.equal(safety.discontinuedMedicines.length, 1);
assert.equal(safety.missingFromCatalog.length, 1);
assert.equal(safety.duplicateIngredients.length, 1);

// 2. Vitals warnings including height
const vWarn = checkVitalSignsWarnings({ height: 25, temperature: 39.2 });
assert.ok(vWarn.length >= 2);

// 3. Exam draft persistence + service ordering + complete without deducting medicine stock
const loginRes = await api.post('/auth/login', { username: 'doctor@medismart.vn', password: 'doctor123' });
localStorage.setItem('medismart_token', loginRes.data.token);
localStorage.setItem('medismart_user', JSON.stringify(loginRes.data.user));

const medsBefore = (await api.get('/medicines')).data;
const stockMapBefore = new Map(medsBefore.map(m => [m.id, m.stock]));

const qRes = await api.get('/doctor/queue');
const ticket = qRes.data.tickets.find(t => t.appointmentId);
assert.ok(ticket);

const examRes = await api.post('/exams', { appointmentId: ticket.appointmentId });
const exam = examRes.data.exam;

const patchRes = await api.patch(`/exams/${exam.id}`, {
    symptomOnset: '2 ngày trước',
    medicalHistory: 'Không tiền sử ngoại khoa',
    vitalSigns: { pulse: 78, systolic: 120, diastolic: 80, temperature: 37.0, spO2: 98, weight: 65, height: 170 },
    clinicalExam: { general: 'Tỉnh táo', cardiovascular: 'Đều' },
    diagnosis: 'Viêm họng cấp (J02.9)',
    secondaryDiagnosis: 'Không',
    clinicalNotes: 'Theo dõi thêm',
    orderedServices: [{ serviceId: 1, name: 'Xét nghiệm máu', price: 180000, quantity: 1 }],
    servicesTotal: 180000,
    conclusion: 'Viêm họng cấp nhẹ'
});
assert.equal(patchRes.data.symptomOnset, '2 ngày trước');
assert.equal(patchRes.data.servicesTotal, 180000);
assert.equal(patchRes.data.vitalSigns.height, 170);

const completeRes = await api.post(`/exams/${exam.id}/complete`, {});
assert.equal(completeRes.data.examStatus, 'confirmed');

// Stock must NOT be deducted by doctor exam
const medsAfter = (await api.get('/medicines')).data;
for (const m of medsAfter) {
    assert.equal(m.stock, stockMapBefore.get(m.id), `Stock of ${m.name} must remain unchanged`);
}

console.log('PASS doctor-exam.test.mjs');
