#!/usr/bin/env node
// Nạp bí mật bootstrap từ máy quản trị (Windows hoặc Linux) lên VPS qua SSH.
// Giá trị nhập ẩn, chỉ đi qua stdin của phiên SSH: không vào tham số dòng lệnh,
// không vào file tạm trên máy này, không in ra màn hình.
//
// Dùng: node ops/scripts/load-secrets.mjs [ssh-host]   (mặc định: ltt-vps-ts)
// Trên VPS: /etc/ltt/bootstrap-secrets thuộc root, mode 0700; mỗi file mode 0600.
import { spawn } from 'node:child_process';
import { stdin, stdout } from 'node:process';

const host = process.argv[2] ?? 'ltt-vps-ts';
if (!/^[A-Za-z0-9._@-]+$/u.test(host)) {
  console.error('Tên host SSH không hợp lệ.');
  process.exit(2);
}

// Instance Grafana Cloud không phải bí mật (ops/env/production.env).
const grafanaInstance = '1948323';

const secrets = [
  {
    name: 'tunnel_token',
    hint: 'Cloudflare Zero Trust → Networks → Tunnels → ltt-prod → chuỗi dài sau "--token".',
    check: (v) => /^[A-Za-z0-9_=+/.-]{100,}$/u.test(v),
  },
  {
    name: 'b2_key_id',
    hint: 'Backblaze → Application Keys → keyID của key chỉ dùng bucket ltt-pgbackrest-meomeo.',
    check: (v) => /^[0-9a-f]{20,32}$/iu.test(v),
  },
  {
    name: 'b2_application_key',
    hint: 'Backblaze → applicationKey (chỉ hiện một lần khi tạo key).',
    check: (v) => /^[A-Za-z0-9+/]{20,}$/u.test(v),
  },
  {
    name: 'grafana_otlp_auth',
    hint: 'Grafana Cloud → Access Policies → token có quyền ghi metrics, logs, traces (bắt đầu bằng glc_).',
    check: (v) => /^glc_[A-Za-z0-9_=+/-]+$/u.test(v),
    transform: (v) =>
      Buffer.from(`${grafanaInstance}:${v}`, 'utf8').toString('base64'),
  },
  {
    name: 'telegram_bot_token',
    hint: 'Telegram → @BotFather → token của bot cảnh báo, dạng 123456:ABC...',
    check: (v) => /^\d{5,}:[A-Za-z0-9_-]{30,}$/u.test(v),
  },
];

function readHidden(prompt) {
  return new Promise((resolve, reject) => {
    stdout.write(prompt);
    if (!stdin.isTTY) {
      reject(new Error('Cần chạy trong cửa sổ terminal tương tác.'));
      return;
    }
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === '\u0003') {
          stdin.setRawMode(false);
          stdout.write('\n');
          process.exit(130);
        } else if (char === '\r' || char === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          stdout.write('\n');
          resolve(value.trim());
          return;
        } else if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1);
        } else {
          value += char;
        }
      }
    };
    stdin.on('data', onData);
  });
}

console.log(
  `Nạp bí mật lên ${host}. Dán từng giá trị rồi Enter (chữ không hiện ra).`,
);
console.log('Để trống và Enter để bỏ qua một mục (giữ file cũ nếu đã có).\n');

const values = [];
for (const secret of secrets) {
  console.log(`• ${secret.name}: ${secret.hint}`);
  for (;;) {
    const raw = await readHidden('  Giá trị: ');
    if (!raw) {
      console.log('  Bỏ qua.\n');
      break;
    }
    if (!secret.check(raw)) {
      console.log(
        '  Định dạng không giống mong đợi, dán lại (hoặc Enter trống để bỏ qua).',
      );
      continue;
    }
    const value = secret.transform ? secret.transform(raw) : raw;
    values.push([secret.name, Buffer.from(value, 'utf8').toString('base64')]);
    console.log('  Đã nhận.\n');
    break;
  }
}

if (values.length === 0) {
  console.log('Không có gì để nạp.');
  process.exit(0);
}

// Script chạy trên VPS bằng root. Bỏ mọi dòng trước BEGIN: nếu sudo không hỏi mật
// khẩu thì dòng mật khẩu rơi vào đây và bị bỏ, không ghi ra đâu.
const remote = [
  'set -eu',
  'umask 077',
  'dir=/etc/ltt/bootstrap-secrets',
  'install -d -m 0755 -o root -g root /etc/ltt',
  'install -d -m 0700 -o root -g root "$dir"',
  'while IFS= read -r line; do [ "$line" = BEGIN ] && break; done',
  'while IFS=" " read -r name data; do',
  '  [ "$name" = END ] && break',
  '  case "$name" in tunnel_token|b2_key_id|b2_application_key|grafana_otlp_auth|telegram_bot_token) ;; *) echo "Bỏ tên lạ" >&2; exit 1;; esac',
  '  printf %s "$data" | base64 -d > "$dir/.$name.tmp"',
  '  chown root:root "$dir/.$name.tmp"',
  '  chmod 0600 "$dir/.$name.tmp"',
  '  mv -f "$dir/.$name.tmp" "$dir/$name"',
  '  echo "Đã ghi $name"',
  'done',
  'echo "Các file hiện có (chỉ tên, quyền, kích thước):"',
  'ls -l "$dir" | tail -n +2 | awk \'{print "  " $1, $5, $9}\'',
].join('\n');

// Script gửi dạng base64 để không phải lo dấu nháy khi qua SSH và shell từ xa.
const encoded = Buffer.from(remote, 'utf8').toString('base64');
const asRoot = (script) =>
  `sudo -S -p "" bash -c 'eval "$(printf %s ${script} | base64 -d)"'`;

function runSsh(command, input) {
  return new Promise((resolve) => {
    const child = spawn('ssh', [host, command], {
      stdio: ['pipe', 'inherit', 'inherit'],
    });
    child.stdin.end(input);
    child.on('exit', (code) => resolve(code ?? 1));
    child.on('error', () => resolve(127));
  });
}

// User deploy thường có sudo không mật khẩu: thử trước, chỉ hỏi mật khẩu khi cần.
console.log(`Đang kết nối ${host}...`);
let sudoPassword = '';
if ((await runSsh('sudo -n true 2>/dev/null', '')) !== 0) {
  sudoPassword = await readHidden(`Mật khẩu sudo của user trên ${host}: `);
}

// Thử quyền root trước, chỉ gửi mật khẩu. Lỗi thì dừng, chưa gửi bí mật nào.
const probe = Buffer.from('cat >/dev/null; true', 'utf8').toString('base64');
if ((await runSsh(asRoot(probe), `${sudoPassword}\n`)) !== 0) {
  console.error(
    'Không vào được quyền root trên VPS (sai mật khẩu sudo hoặc SSH lỗi). Chưa gửi bí mật nào.',
  );
  process.exit(1);
}

const payload =
  `${sudoPassword}\nBEGIN\n` +
  values.map(([name, data]) => `${name} ${data}\n`).join('') +
  'END\n';

const code = await runSsh(asRoot(encoded), payload);
if (code === 0) console.log('\nXong. Bí mật đã nằm trên VPS.');
else
  console.error(
    `\nSSH kết thúc với mã ${code}. Không có giá trị nào được in ra.`,
  );
process.exit(code);
