# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: common-pages.spec.js >> Part B - Common checks across all Patient & Admin pages >> Auth guard blocks unauthenticated and cross-role access
- Location: tests\e2e\common-pages.spec.js:125:3

# Error details

```
Error: Cannot find DEFAULT_SEED_PASSWORDS in frontend/js/api.js
```

# Page snapshot

```yaml
- generic [ref=f2e2]:
  - generic [ref=f2e3]:
    - generic [ref=f2e4]:
      - link "MediSmart MediSmart" [ref=f2e5] [cursor=pointer]:
        - /url: ../../index.html
        - img "MediSmart" [ref=f2e7]
        - generic [ref=f2e8]: MediSmart
      - generic [ref=f2e9]: SaaS v2.0
    - generic [ref=f2e10]:
      - heading "Giải pháp Y tế số & Quản lý phòng khám toàn diện" [level=2] [ref=f2e11]
      - paragraph [ref=f2e12]: Nền tảng kết nối bác sĩ, nhân viên y tế và bệnh nhân trên cùng một hệ thống đồng bộ, an toàn và tích hợp trợ lý AI thông minh.
      - list [ref=f2e13]:
        - listitem [ref=f2e14]:
          - generic [ref=f2e19]:
            - heading "Điều phối lịch khám thông minh" [level=4] [ref=f2e20]
            - paragraph [ref=f2e21]: Tối ưu hóa thời gian chờ, xếp hàng tự động và nhắc lịch hẹn.
        - listitem [ref=f2e22]:
          - generic [ref=f2e27]:
            - heading "Hồ sơ bệnh án điện tử chuẩn bảo mật" [level=4] [ref=f2e28]
            - paragraph [ref=f2e29]: Lưu trữ liên tục, phân quyền chặt chẽ theo tiêu chuẩn y khoa.
        - listitem [ref=f2e30]:
          - generic [ref=f2e34]:
            - heading "Trợ lý AI hỗ trợ sàng lọc sức khỏe" [level=4] [ref=f2e35]
            - paragraph [ref=f2e36]: Cảnh báo sớm dấu hiệu bất thường và hỗ trợ tư vấn 24/7.
    - generic [ref=f2e37]:
      - generic [ref=f2e38]: Mã hóa SSL/TLS 256-bit
      - generic [ref=f2e42]: •
      - generic [ref=f2e43]: Tuân thủ bảo mật dữ liệu Y tế
  - generic [ref=f2e48]:
    - generic [ref=f2e49]:
      - heading "Đăng nhập hệ thống" [level=1] [ref=f2e50]
      - paragraph [ref=f2e51]: Chào mừng bạn quay trở lại! Vui lòng nhập thông tin để truy cập.
    - generic [ref=f2e52]:
      - generic [ref=f2e53]:
        - generic [ref=f2e54]: Username hoặc Email *
        - textbox "Username hoặc Email *" [ref=f2e55]:
          - /placeholder: Nhập username hoặc name@example.com
      - generic [ref=f2e56]:
        - generic [ref=f2e57]: Mật khẩu *
        - generic [ref=f2e58]:
          - textbox "Mật khẩu *" [ref=f2e59]:
            - /placeholder: Nhập mật khẩu của bạn
          - button "Hiện hoặc ẩn mật khẩu" [ref=f2e60] [cursor=pointer]
      - generic [ref=f2e64]:
        - generic [ref=f2e65] [cursor=pointer]:
          - checkbox "Ghi nhớ đăng nhập" [ref=f2e66]
          - generic [ref=f2e67]: Ghi nhớ đăng nhập
        - link "Quên mật khẩu?" [ref=f2e68] [cursor=pointer]:
          - /url: forgot-password.html
      - button "Đăng nhập" [ref=f2e69] [cursor=pointer]
    - generic [ref=f2e71]:
      - text: Chưa có tài khoản?
      - link "Đăng ký tài khoản bệnh nhân" [ref=f2e72] [cursor=pointer]:
        - /url: register.html
    - group [ref=f2e73]:
      - generic "Tài khoản Demo (môi trường dev)" [ref=f2e74] [cursor=pointer]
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