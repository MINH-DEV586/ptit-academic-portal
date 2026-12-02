const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcryptjs');

const file = path.resolve(__dirname, '..', '.env');
const accounts = {};
const credentials = [];
for (const [id, role] of [['SV2022001', 'STUDENT'], ['ACADEMIC', 'ACADEMIC_ADMIN'], ['FINANCE', 'FINANCE_ADMIN'], ['ADMIN', 'SYSTEM_ADMIN']]) {
  const password = randomBytes(15).toString('base64url');
  accounts[id] = { role, passwordHash: bcrypt.hashSync(password, 12) };
  credentials.push({ id, password });
}
try {
  fs.writeFileSync(file, [
    'JWT_SECRET=' + randomBytes(32).toString('hex'),
    "AUTH_ACCOUNTS_JSON='" + JSON.stringify(accounts) + "'",
    '',
  ].join('\n'), { flag: 'wx', mode: 0o600 });
  console.log('Tài khoản demo vừa tạo. Lưu mật khẩu để đăng nhập.');
  console.table(credentials);
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.error('Đã có .env. Hãy cấu hình tài khoản trong file đó hoặc lưu nó ở nơi khác rồi chạy lại.');
  process.exitCode = 1;
}
