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

const { ROLES, SIDEBAR_MENU_CONFIG, normalizeRole } = await import('../frontend/js/utils/constants.js');
const { api } = await import('../frontend/js/api.js');
const { parseVndValue } = await import('../frontend/js/components/money-input.js');
const { buildAllergyBannerHtml } = await import('../frontend/js/components/allergy-banner.js');
const { renderQueueTicketBadge } = await import('../frontend/js/components/queue-ticket-badge.js');
const { filterPatientsList } = await import('../frontend/js/components/patient-picker.js');

// 1. Role merge checks (cashier -> receptionist)
assert.equal('cashier' in ROLES, false, 'cashier must be removed from ROLES');
assert.equal(ROLES.receptionist, 'Lễ tân / Thu ngân');
assert.equal(normalizeRole('cashier'), 'receptionist');
assert.equal(normalizeRole('receptionist'), 'receptionist');

const sidebarJson = JSON.stringify(SIDEBAR_MENU_CONFIG);
assert.equal(sidebarJson.includes('"cashier"'), false, 'SIDEBAR_MENU_CONFIG must not reference cashier');

// 2. Legacy cashier account compatibility + login
localStorage.setItem('medismart_mock_users', JSON.stringify([
  { id: 5, fullName: 'Phạm Thị Thu Ngân', email: 'cashier@medismart.vn', phone: '0902000005', role: 'cashier', status: 'active' }
]));
const usersRes = await api.get('/users');
assert.equal(usersRes.data[0].role, 'receptionist', 'Legacy cashier user must migrate to receptionist');

const apiSrc = fs.readFileSync('frontend/js/api.js', 'utf8');
const cashierPwd = apiSrc.match(/cashier\s*:\s*'([^']+)'/)[1];
const loginRes = await api.post('/auth/login', { username: 'cashier@medismart.vn', password: cashierPwd });
assert.equal(loginRes.data.user.role, 'receptionist');

// 3. Shared components unit checks
assert.equal(parseVndValue('-5000').valid, false);
assert.equal(parseVndValue('').valid, false);
assert.equal(parseVndValue('abc').valid, false);
assert.equal(parseVndValue('350.000').value, 350000);

const bannerHtml = buildAllergyBannerHtml({ allergies: ['Penicillin'], chronicDiseases: ['Tăng huyết áp'] });
assert.ok(bannerHtml.includes('Penicillin'));
assert.ok(bannerHtml.includes('Tăng huyết áp'));

const ticketHtml = renderQueueTicketBadge(5, 'called');
assert.ok(ticketHtml.includes('STT 05'));
assert.ok(ticketHtml.includes('Đang gọi'));

const filteredPatients = filterPatientsList([
  { id: 1, code: 'BN-001', fullName: 'Trần Thị Mai', phone: '0912345678' },
  { id: 2, code: 'BN-002', fullName: 'Nguyễn Văn Hùng', phone: '0987654321' },
], '091234');
assert.equal(filteredPatients.length, 1);
assert.equal(filteredPatients[0].code, 'BN-001');

console.log('ALL_STAFF_FOUNDATION_NODE_TESTS_PASSED');
