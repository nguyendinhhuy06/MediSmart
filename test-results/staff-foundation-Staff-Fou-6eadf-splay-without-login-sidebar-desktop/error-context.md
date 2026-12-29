# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: staff-foundation.spec.js >> Staff Foundation & Public Queue Display >> Cross-role guard, legacy cashier redirect, and public queue-display without login/sidebar
- Location: tests\e2e\staff-foundation.spec.js:66:3

# Error details

```
Error: Cannot find DEFAULT_SEED_PASSWORDS in frontend/js/api.js
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - banner [ref=e2]:
    - link "MediSmart Clinic – Bảng gọi số công khai" [ref=e3] [cursor=pointer]:
      - /url: ../../index.html
    - generic [ref=e5]:
      - generic [ref=e6]: Cập nhật lúc 21:14:07
      - generic [ref=e7] [cursor=pointer]:
        - checkbox "Âm thanh gọi số" [ref=e8]
        - generic [ref=e9]: Âm thanh gọi số
      - button "Toàn màn hình" [ref=e10] [cursor=pointer]
  - main [ref=e11]:
    - strong [ref=e14]: Hiện chưa có bệnh nhân nào trong hàng chờ hôm nay.
```

# Test source

```ts
  1  | import fs from 'node:fs';
  2  | import path from 'node:path';
  3  | import { fileURLToPath } from 'node:url';
  4  | 
  5  | const __dirname = path.dirname(fileURLToPath(import.meta.url));
  6  | const API_JS_PATH = path.resolve(__dirname, '../../frontend/js/api.js');
  7  | 
  8  | /**
  9  |  * Đọc mật khẩu seed trực tiếp từ api.js (DEFAULT_SEED_PASSWORDS), không hardcode ở test.
  10 |  */
  11 | export function readSeedPasswordsFromCode() {
  12 |   const src = fs.readFileSync(API_JS_PATH, 'utf8');
  13 |   const match = src.match(/const\s+DEFAULT_SEED_PASSWORDS\s*=\s*\{([\s\S]*?)\};/);
  14 |   if (!match) {
> 15 |     throw new Error('Cannot find DEFAULT_SEED_PASSWORDS in frontend/js/api.js');
     |           ^ Error: Cannot find DEFAULT_SEED_PASSWORDS in frontend/js/api.js
  16 |   }
  17 |   const map = {};
  18 |   for (const line of match[1].split('\n')) {
  19 |     const m = line.match(/(\w+)\s*:\s*'([^']+)'/);
  20 |     if (m) map[m[1]] = m[2];
  21 |   }
  22 |   return map;
  23 | }
  24 | 
  25 | export async function clearMockStorage(page) {
  26 |   await page.evaluate(() => {
  27 |     Object.keys(localStorage)
  28 |       .filter((k) => k.startsWith('medismart_'))
  29 |       .forEach((k) => localStorage.removeItem(k));
  30 |     Object.keys(sessionStorage)
  31 |       .filter((k) => k.startsWith('medismart_'))
  32 |       .forEach((k) => sessionStorage.removeItem(k));
  33 |   });
  34 | }
  35 | 
  36 | export async function loginAsRole(page, role, { clearStorage = true } = {}) {
  37 |   const passwords = readSeedPasswordsFromCode();
  38 |   const emailMap = {
  39 |     admin: 'admin@medismart.vn',
  40 |     doctor: 'doctor@medismart.vn',
  41 |     receptionist: 'receptionist@medismart.vn',
  42 |     patient: 'patient@medismart.vn',
  43 |     pharmacist: 'pharmacist@medismart.vn',
  44 |     cashier: 'cashier@medismart.vn',
  45 |   };
  46 |   const email = emailMap[role];
  47 |   const password = passwords[role];
  48 |   if (!email || !password) {
  49 |     throw new Error(`Missing seed credentials for role: ${role}`);
  50 |   }
  51 | 
  52 |   await page.goto('/pages/auth/login.html', { waitUntil: 'domcontentloaded' });
  53 |   if (clearStorage) {
  54 |     await clearMockStorage(page);
  55 |   } else {
  56 |     await page.evaluate(() => {
  57 |       localStorage.removeItem('medismart_token');
  58 |       localStorage.removeItem('medismart_user');
  59 |     });
  60 |   }
  61 |   await page.fill('#account', email);
  62 |   await page.fill('#password', password);
  63 |   await page.click('#loginBtn');
  64 |   await page.waitForFunction(() => Boolean(localStorage.getItem('medismart_token')), { timeout: 10000 });
  65 |   await page.waitForURL((url) => !url.pathname.includes('/auth/login'), { timeout: 10000 });
  66 | }
  67 | 
  68 | export function attachErrorCollectors(page) {
  69 |   const consoleErrors = [];
  70 |   const failedRequests = [];
  71 | 
  72 |   page.on('console', (msg) => {
  73 |     if (msg.type() === 'error') {
  74 |       consoleErrors.push(msg.text());
  75 |     }
  76 |   });
  77 |   page.on('pageerror', (err) => {
  78 |     consoleErrors.push(err.message);
  79 |   });
  80 |   page.on('requestfailed', (req) => {
  81 |     failedRequests.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`);
  82 |   });
  83 | 
  84 |   return { consoleErrors, failedRequests };
  85 | }
  86 | 
```