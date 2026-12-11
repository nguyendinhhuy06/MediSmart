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

const { checkPrescriptionSafety } = await import('../frontend/js/utils/doctor-clinical.js');
const { api } = await import('../frontend/js/api.js');

const apiSrc = fs.readFileSync('frontend/js/api.js', 'utf8');
const docPwd = apiSrc.match(/doctor\s*:\s*'([^']+)'/)[1];
const patPwd = apiSrc.match(/patient\s*:\s*'([^']+)'/)[1];

function setSession(res) {
  localStorage.setItem('medismart_token', res.data.token);
  localStorage.setItem('medismart_user', JSON.stringify(res.data.user));
}

// 1. Prescription safety unit tests
const penAllergy = checkPrescriptionSafety({
  medicines: [{ id: 2, name: 'Amoxicillin 500mg' }],
  allergies: [{ name: 'Dị ứng kháng sinh nhóm Penicillin' }],
});
assert.equal(penAllergy.hasWarnings, true);
assert.equal(penAllergy.allergyMatches.length, 1);

const dupIng = checkPrescriptionSafety({
  medicines: [
    { id: 1, name: 'Paracetamol 500mg' },
    { id: 99, name: 'Hapacol 650mg', genericName: 'Paracetamol' },
  ],
  allergies: [],
});
assert.equal(dupIng.hasWarnings, true);
assert.equal(dupIng.duplicateIngredients.length, 1);

const safeRx = checkPrescriptionSafety({
  medicines: [{ id: 3, name: 'Omeprazole 20mg' }],
  allergies: [{ name: 'Dị ứng kháng sinh nhóm Penicillin' }],
});
assert.equal(safeRx.hasWarnings, false);

// 2. Doctor A (doctorId 1) cannot access Doctor B (doctorId 2) queue ticket (403)
setSession(await api.post('/auth/login', { username: 'doctor@medismart.vn', password: docPwd }));
const docQueue = await api.get('/doctor/queue');
assert.equal(docQueue.data.doctorId, 1);
assert.ok(docQueue.data.tickets.every((t) => Number(t.doctorId) === 1));
// Seeded ticket 7003 belongs to doctorId 2 -> must fail 403
await assert.rejects(() => api.post('/doctor/queue/7003/call', {}), (e) => e.statusCode === 403);

// 3. Open exam for ticket 7001 (appointmentId 9000, patient 1 with Penicillin allergy)
await api.post('/doctor/queue/7001/call', {});
await api.post('/doctor/queue/7001/start', {});
const examRes = await api.post('/exams', { appointmentId: 9000 });
const exam = examRes.data.exam;

// 4. Prescription API blocks Penicillin match without reason (409), allows with bypassWarningReason
await assert.rejects(
  () => api.post('/prescriptions', { examId: exam.id, medicines: [{ id: 2, name: 'Amoxicillin 500mg', quantity: 10 }] }),
  (e) => e.statusCode === 409 && e.safety.allergyMatches.length === 1
);
const rxRes = await api.post('/prescriptions', {
  examId: exam.id,
  medicines: [{ id: 2, name: 'Amoxicillin 500mg', quantity: 10 }],
  bypassWarningReason: 'Đã test phản ứng âm tính',
});
assert.equal(rxRes.data.bypassedWarnings, true);
assert.equal(rxRes.data.dispenseStatus, 'pending');

// 5. Save draft & complete exam -> locks exam, rejects PATCH, allows addendum
await api.patch(`/exams/${exam.id}`, {
  diagnosis: 'Viêm họng cấp (J02.9)',
  conclusion: 'Viêm họng cấp nhẹ, theo dõi tại nhà',
});
const completed = await api.post(`/exams/${exam.id}/complete`, {});
assert.equal(completed.data.examStatus, 'confirmed');

await assert.rejects(() => api.patch(`/exams/${exam.id}`, { diagnosis: 'Sửa lén' }), (e) => e.statusCode === 409);
const added = await api.post(`/exams/${exam.id}/addendum`, {
  reason: 'Bổ sung xét nghiệm',
  content: 'CRP trong giới hạn bình thường',
});
assert.equal(added.data.addendums.length, 1);
assert.equal(added.data.diagnosis, 'Viêm họng cấp (J02.9)');

// 6. Patient history view logs VIEW_RECORD without medical content
await api.get('/patients/1/records');
const auditRaw = localStorage.getItem('medismart_mock_audit_logs') || '';
assert.ok(auditRaw.includes('VIEW_RECORD'));

// 7. Cross-page reload simulation: Patient Portal /records sees the completed exam & prescription
setSession(await api.post('/auth/login', { username: 'patient@medismart.vn', password: patPwd }));
const patRecords = await api.get('/records?patientId=1');
assert.ok(patRecords.data.records.some((r) => r.code === exam.code && r.prescription?.code === rxRes.data.code));

console.log('ALL_DOCTOR_NODE_TESTS_PASSED');
