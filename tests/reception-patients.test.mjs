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

const { api } = await import('../frontend/js/api.js');
const apiSrc = fs.readFileSync('frontend/js/api.js', 'utf8');
const adminPwd = apiSrc.match(/admin\s*:\s*'([^']+)'/)[1];
const recepPwd = apiSrc.match(/receptionist\s*:\s*'([^']+)'/)[1];
const patPwd = apiSrc.match(/patient\s*:\s*'([^']+)'/)[1];

function setSession(loginRes) {
  localStorage.setItem('medismart_token', loginRes.data.token);
  localStorage.setItem('medismart_user', JSON.stringify(loginRes.data.user));
}

// 1. Admin & Patient are blocked (403) from reception patient endpoints
setSession(await api.post('/auth/login', { username: 'admin@medismart.vn', password: adminPwd }));
await assert.rejects(() => api.get('/patients'), /quyền/);
await assert.rejects(() => api.post('/patients', { fullName: 'X', phone: '0911111111', dob: '1990-01-01', gender: 'Nam' }), (err) => err.statusCode === 403);

// 2. Receptionist search priority (exact code / phone first)
setSession(await api.post('/auth/login', { username: 'receptionist@medismart.vn', password: recepPwd }));
const byPhone = await api.get('/patients?q=0912345678');
assert.equal(byPhone.data[0].code, 'BN-001');

// 3. Duplicate phone warning -> 409; forceCreate requires reason
await assert.rejects(
  () => api.post('/patients', { fullName: 'Khách Mới', phone: '0912345678', dob: '1992-05-05', gender: 'Nữ' }),
  (err) => err.statusCode === 409 && Array.isArray(err.duplicates) && err.duplicates.length >= 1
);
await assert.rejects(
  () => api.post('/patients', { fullName: 'Khách Mới', phone: '0912345678', dob: '1992-05-05', gender: 'Nữ', forceCreate: true }),
  /lý do/
);

const createdRes = await api.post('/patients', {
  fullName: 'Nguyễn Thị Mới',
  phone: '0907778899',
  dob: '1993-04-12',
  gender: 'Nữ',
  allergies: ['Tôm cua'],
  chronicDiseases: ['Hen phế quản'],
});
const newPat = createdRes.data;
assert.ok(newPat.code.startsWith('BN-'));
assert.equal(newPat.allergies[0].source, 'lễ tân nhập');

// 4. Editing identity requires reason
await assert.rejects(() => api.patch(`/patients/${newPat.id}`, { fullName: 'Nguyễn Thị Đổi Tên' }), /lý do/);
await api.patch(`/patients/${newPat.id}`, { fullName: 'Nguyễn Thị Đổi Tên', reason: 'Sửa theo CCCD' });

// 5. Create portal account -> temp password 1-time -> login -> mustChangePassword -> sees synced profile
const portalRes = await api.post(`/patients/${newPat.id}/portal-account`, {});
assert.ok(portalRes.tempPassword.length >= 8);
const auditRaw = localStorage.getItem('medismart_mock_audit_logs') || '';
assert.equal(auditRaw.includes(portalRes.tempPassword), false, 'Temp password must not enter audit log');

const patLogin = await api.post('/auth/login', { username: portalRes.data.email, password: portalRes.tempPassword });
assert.equal(patLogin.data.user.mustChangePassword, true);
assert.equal(patLogin.data.user.patientId, newPat.id);
setSession(patLogin);

// Must change password before accessing /patients/me
await assert.rejects(() => api.get('/patients/me'), (e) => e.mustChangePassword === true);
await api.patch('/auth/password', {
  currentPassword: portalRes.tempPassword,
  newPassword: 'PatientNew99',
  confirmPassword: 'PatientNew99',
});
setSession({ data: { token: patLogin.data.token, user: { ...patLogin.data.user, mustChangePassword: false } } });

const meRes = await api.get('/patients/me');
assert.equal(meRes.data.fullName, 'Nguyễn Thị Đổi Tên');
assert.ok(meRes.data.allergies.some((a) => a.name === 'Tôm cua' && a.source === 'lễ tân nhập'));

// 6. Reception edits BN-001 allergy -> Patient Portal profile/records sees it
setSession(await api.post('/auth/login', { username: 'receptionist@medismart.vn', password: recepPwd }));
await api.patch('/patients/1', { allergies: ['Penicillin', 'Dị ứng Lễ tân Nhập'] });

setSession(await api.post('/auth/login', { username: 'patient@medismart.vn', password: patPwd }));
const bn1Profile = await api.get('/patients/me');
assert.ok(bn1Profile.data.allergies.some((a) => a.name === 'Dị ứng Lễ tân Nhập'));

// 7. Self-register with existing patient phone links to existing patient
const patNoAccount = await (async () => {
  setSession(await api.post('/auth/login', { username: 'receptionist@medismart.vn', password: recepPwd }));
  const r = await api.post('/patients', { fullName: 'Trần Tự Đăng Ký', phone: '0906665544', dob: '1991-09-09', gender: 'Nam' });
  return r.data;
})();
const regRes = await api.post('/auth/register', {
  username: 'tudaangk',
  full_name: 'Trần Tự Đăng Ký',
  date_of_birth: '1991-09-09',
  gender: 'Nam',
  phone: '0906665544',
  password: 'Password123',
});
assert.equal(regRes.data.patientId, patNoAccount.id);
assert.equal(regRes.data.patientCode, patNoAccount.code);

console.log('ALL_RECEPTION_PATIENTS_NODE_TESTS_PASSED');
