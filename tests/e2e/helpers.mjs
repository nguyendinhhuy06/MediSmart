import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API_JS_PATH = path.resolve(__dirname, '../../frontend/js/api.js');

/**
 * Đọc mật khẩu seed trực tiếp từ api.js (DEFAULT_SEED_PASSWORDS), không hardcode ở test.
 */
export function readSeedPasswordsFromCode() {
  const src = fs.readFileSync(API_JS_PATH, 'utf8');
  const match = src.match(/const\s+DEFAULT_SEED_PASSWORDS\s*=\s*\{([\s\S]*?)\};/);
  if (!match) {
    throw new Error('Cannot find DEFAULT_SEED_PASSWORDS in frontend/js/api.js');
  }
  const map = {};
  for (const line of match[1].split('\n')) {
    const m = line.match(/(\w+)\s*:\s*'([^']+)'/);
    if (m) map[m[1]] = m[2];
  }
  return map;
}

export async function clearMockStorage(page) {
  await page.evaluate(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('medismart_'))
      .forEach((k) => localStorage.removeItem(k));
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith('medismart_'))
      .forEach((k) => sessionStorage.removeItem(k));
  });
}

export async function loginAsRole(page, role, { clearStorage = true } = {}) {
  const passwords = readSeedPasswordsFromCode();
  const emailMap = {
    admin: 'admin@medismart.vn',
    doctor: 'doctor@medismart.vn',
    receptionist: 'receptionist@medismart.vn',
    patient: 'patient@medismart.vn',
    pharmacist: 'pharmacist@medismart.vn',
    cashier: 'cashier@medismart.vn',
  };
  const email = emailMap[role];
  const password = passwords[role];
  if (!email || !password) {
    throw new Error(`Missing seed credentials for role: ${role}`);
  }

  await page.goto('/pages/auth/login.html', { waitUntil: 'domcontentloaded' });
  if (clearStorage) {
    await clearMockStorage(page);
  } else {
    await page.evaluate(() => {
      localStorage.removeItem('medismart_token');
      localStorage.removeItem('medismart_user');
    });
  }
  await page.fill('#account', email);
  await page.fill('#password', password);
  await page.click('#loginBtn');
  await page.waitForFunction(() => Boolean(localStorage.getItem('medismart_token')), { timeout: 10000 });
  await page.waitForURL((url) => !url.pathname.includes('/auth/login'), { timeout: 10000 });
}

export function attachErrorCollectors(page) {
  const consoleErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    consoleErrors.push(err.message);
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`);
  });

  return { consoleErrors, failedRequests };
}
