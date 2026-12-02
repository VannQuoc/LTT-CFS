#!/usr/bin/env node
// Kiểm tra vai B không sửa test mà vai A đã viết trong commit spec.
//   node .agents/skills/spec-first/scripts/verify-tests-unchanged.mjs <spec-sha> [--head <ref>]
// Lấy mọi file test do commit spec thêm hoặc sửa, rồi so nội dung tại spec-sha với nội dung tại HEAD (hoặc --head).
// Thoát 0 nếu không đổi, 1 nếu có file test bị sửa hay bị xoá.

import { execFileSync } from 'node:child_process';

const TEST_RE = /(^|\/)(__tests__|tests?|e2e)\/|\.(test|spec|e2e)\.[cm]?[jt]sx?$/;

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

const args = process.argv.slice(2);
const spec = args.find((a) => !a.startsWith('--'));
const head = args.includes('--head') ? args[args.indexOf('--head') + 1] : 'HEAD';
if (!spec) {
  console.error('Dùng: verify-tests-unchanged.mjs <spec-sha> [--head <ref>]');
  process.exit(2);
}

let files;
try {
  git(['cat-file', '-e', `${spec}^{commit}`]);
  files = git(['diff-tree', '--no-commit-id', '--name-only', '-r', '--diff-filter=AM', spec]).split('\n').filter((f) => f && TEST_RE.test(f));
} catch {
  console.error(`Không tìm thấy commit "${spec}".`);
  process.exit(2);
}

if (!files.length) {
  console.log(`Commit ${spec} không thêm hay sửa file test nào (theo mẫu tên test). Kiểm tra lại Spec SHA.`);
  process.exit(1);
}

const changed = [];
for (const f of files) {
  try {
    const diff = git(['diff', '--name-status', spec, head, '--', f]).trim();
    if (diff) changed.push(diff.replace(/\s+/, ' '));
  } catch (err) {
    changed.push(`lỗi khi so ${f}: ${err.message}`);
  }
}

console.log(`Spec ${spec}: ${files.length} file test.`);
if (changed.length) {
  console.log('Các file test của spec đã bị sửa hoặc xoá (cần chủ dự án duyệt):');
  for (const c of changed) console.log(`  ${c}`);
  process.exit(1);
}
console.log(`Không file test nào của spec bị sửa giữa ${spec} và ${head}.`);
