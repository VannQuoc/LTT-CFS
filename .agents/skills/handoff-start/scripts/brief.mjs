#!/usr/bin/env node
// In gói ngữ cảnh đầu phiên theo đúng thứ tự của skill handoff-start.
// Chạy từ bất kỳ đâu trong repo: node .agents/skills/handoff-start/scripts/brief.mjs

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const lib = (p) => import(pathToFileURL(join(root, 'tools/agent-kit/lib', p)).href);
const { activeSection, decisionTitles, latestWorklog } = await lib('handoff.mjs');
const { git } = await lib('repo.mjs');

const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], root) ?? '(không rõ)';
const out = [];
const h = (t) => out.push(`\n===== ${t} =====`);

out.push(`Nhánh: ${branch} · Thư mục: ${root}`);

h('1. docs/ai/CONTEXT.md');
const ctx = join(root, 'docs/ai/CONTEXT.md');
out.push(existsSync(ctx) ? readFileSync(ctx, 'utf8').trim() : '(thiếu file)');

h(`2. ACTIVE_TASK, mục của nhánh ${branch}`);
out.push(activeSection(root, branch, 60) ?? '(chưa có mục cho nhánh này; việc mới thì tạo mục theo mẫu đầu file docs/ai/ACTIVE_TASK.md)');

h('3. WORKLOG, 3 entry mới nhất');
const entries = latestWorklog(root, 3);
out.push(entries.length ? entries.join('\n\n') : '(chưa có entry)');

h('4. DECISIONS, tiêu đề (đọc chi tiết khi đụng vùng liên quan)');
const titles = decisionTitles(root);
out.push(titles.length ? titles.map((t) => `- ${t}`).join('\n') : '(chưa có quyết định)');

h('5. git status');
out.push(git(['status', '--short', '--branch'], root) ?? '(lỗi git)');

h('6. git log -n 5 --stat');
out.push(git(['log', '-n', '5', '--stat', '--format=%h %ad %an%n    %s', '--date=format:%Y-%m-%d %H:%M'], root) ?? '(lỗi git)');

out.push('\nTiếp theo: tóm tắt task trong đúng 5 dòng (task · đã xong · làm ngay · ràng buộc · chưa rõ) rồi mới sửa file.');
console.log(out.join('\n'));
