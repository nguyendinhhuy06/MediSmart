import assert from 'node:assert/strict';

// Minimal browser storage shim for ES module import in Node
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
  computeAuditDiff,
  maskSensitiveSnapshotForDisplay,
  sanitizeAuditSnapshot,
  ensureSeededAuditLogs,
  writeAudit,
  writeAccessLog,
} = await import('../frontend/js/utils/audit.js');
const { api } = await import('../frontend/js/api.js');

// 1. computeAuditDiff: only changed fields + mask sensitive fields
const diff = computeAuditDiff(
  { name: 'Khám Nội', price: 300000, password: 'old', diagnosis: 'secret' },
  { name: 'Khám Nội', price: 450000, password: 'new', diagnosis: 'secret2' }
);
assert.equal(diff.length, 3, 'Unchanged name must be excluded');
assert.deepEqual(diff.find((d) => d.field === 'price'), {
  field: 'price',
  sensitive: false,
  before: 300000,
  after: 450000,
});
assert.equal(diff.find((d) => d.field === 'password').after, 'đã thay đổi');
assert.equal(diff.find((d) => d.field === 'diagnosis').after, 'đã thay đổi');

// 2. maskSensitiveSnapshotForDisplay & sanitizeAuditSnapshot
const sanitized = sanitizeAuditSnapshot({
  fullName: 'Test',
  passwordHash: 'abc',
  tempPassword: 'xyz',
  diagnosis: 'Viêm họng',
  prescription: 'Thuốc A',
});
assert.equal(sanitized.fullName, 'Test');
assert.equal('passwordHash' in sanitized, false);
assert.equal('tempPassword' in sanitized, false);
assert.equal('diagnosis' in sanitized, false);
assert.equal('prescription' in sanitized, false);

const maskedOld = maskSensitiveSnapshotForDisplay({ price: 100000, passwordHash: 'leaked', diagnosis: 'leaked' });
assert.equal(maskedOld.price, 100000);
assert.equal(maskedOld.passwordHash, 'đã thay đổi');
assert.equal(maskedOld.diagnosis, 'đã thay đổi');

// 3. Seed & privacy scan (>= 30 records, no secrets or medical content)
const seeded = ensureSeededAuditLogs();
assert.ok(seeded.length >= 30, `Expected >= 30 seeded logs, got ${seeded.length}`);

// Simulate auth access logs + locked user attempt + failed login + logout
const apiSrc = await import('node:fs').then((fs) => fs.readFileSync('frontend/js/api.js', 'utf8'));
const adminPwd = apiSrc.match(/admin\s*:\s*'([^']+)'/)[1];
const loginRes = await api.post('/auth/login', { username: 'admin@medismart.vn', password: adminPwd });
localStorage.setItem('medismart_token', loginRes.data.token);
localStorage.setItem('medismart_user', JSON.stringify(loginRes.data.user));

await assert.rejects(
  () => api.post('/auth/login', { username: 'admin@medismart.vn', password: 'WrongPassword123' }),
  /không chính xác/
);
await api.post('/auth/logout', {});

// Scan all stored logs for forbidden keys/values
const allStoredRaw = localStorage.getItem('medismart_mock_audit_logs');
const forbiddenKeys = ['passwordHash', 'passwordSalt', 'tempPassword', 'diagnosis', 'prescription', 'conclusion', 'symptoms'];
for (const fk of forbiddenKeys) {
  assert.equal(allStoredRaw.includes(`"${fk}"`), false, `Stored logs must not contain key ${fk}`);
}
assert.equal(allStoredRaw.includes(adminPwd), false, 'Stored logs must never contain plaintext password');
assert.equal(allStoredRaw.includes('WrongPassword123'), false, 'Stored logs must never contain failed password');

// 4. GET /audit-logs filtering, pagination, sorting, name resolution
const page1 = await api.get('/audit-logs?type=changes&page=1&pageSize=10');
assert.equal(page1.data.items.length, 10);
assert.ok(page1.data.total >= 20);
for (let i = 1; i < page1.data.items.length; i++) {
  assert.ok(
    new Date(page1.data.items[i - 1].timestamp).getTime() >= new Date(page1.data.items[i].timestamp).getTime(),
    'Logs must be sorted newest first'
  );
}

const byEntity = await api.get('/audit-logs?type=changes&entity=service&page=1&pageSize=20');
assert.ok(byEntity.data.items.length >= 1);
assert.ok(byEntity.data.items.every((x) => x.entity === 'service'));

const byGroup = await api.get('/audit-logs?type=changes&actionGroup=pricing&page=1&pageSize=20');
assert.ok(byGroup.data.items.every((x) => x.actionGroup === 'pricing'));

const byQuery = await api.get('/audit-logs?type=changes&q=999&page=1&pageSize=20');
const deletedRef = byQuery.data.items.find((x) => String(x.entityId) === '999');
assert.ok(deletedRef, 'Expected deleted entity reference');
assert.ok(deletedRef.entityLabel.includes('(đã xóa)'), `Expected (đã xóa), got: ${deletedRef.entityLabel}`);
assert.equal(String(deletedRef.entityLabel).includes('undefined'), false);

// Check locked actor & discontinued service labels
const allChanges = await api.get('/audit-logs?type=changes&page=1&pageSize=50');
const lockedRef = allChanges.data.items.find((x) => x.entity === 'user' && Number(x.entityId) === 6);
if (lockedRef) {
  assert.ok(!String(lockedRef.entityLabel).includes('undefined'));
}
const accessLogs = await api.get('/audit-logs?type=access&page=1&pageSize=20');
assert.ok(accessLogs.data.items.some((x) => x.action === 'LOGIN_SUCCESS'));
assert.ok(accessLogs.data.items.some((x) => x.action === 'LOGIN_FAILED'));
assert.ok(accessLogs.data.items.some((x) => x.action === 'LOGOUT'));

console.log('ALL_AUDIT_NODE_TESTS_PASSED');
