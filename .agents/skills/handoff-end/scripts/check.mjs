#!/usr/bin/env node
// Trạng thái bàn giao cuối phiên cho skill handoff-end.
// Chạy từ bất kỳ đâu trong repo: node .agents/skills/handoff-end/scripts/check.mjs [--agent claude|codex]

import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const lib = (p) => import(pathToFileURL(join(root, 'tools/agent-kit', p)).href);
const { activeSection, handoffStatus } = await lib('lib/handoff.mjs');
const { nowVN } = await lib('lib/repo.mjs');
const { checkAll } = await lib('ai-docs.mjs');

const agentArg = process.argv.includes('--agent') ? process.argv[process.argv.indexOf('--agent') + 1] : null;
const agent = agentArg ?? (process.env.CODEX_HOME || process.env.CODEX_SANDBOX ? 'codex' : 'claude');
const status = handoffStatus(root, null);
const out = [];

out.push(`Nhánh: ${status.branch}`);
out.push(`Thay đổi chưa commit so với HEAD (${status.changed.length} file):`);
out.push(status.changed.length ? status.changed.map((f) => `  ${f}`).join('\n') : '  (không có)');
out.push(`docs/ai/WORKLOG.md đã sửa: ${status.worklogUpdated ? 'có' : 'CHƯA'} · docs/ai/ACTIVE_TASK.md đã sửa: ${status.activeUpdated ? 'có' : 'CHƯA'}`);
out.push('(Thay đổi đã commit trong phiên không hiện ở đây; nếu đã commit code mà chưa ghi docs/ai thì vẫn phải ghi.)');

const problems = checkAll(root);
out.push(problems.length ? `ai-docs check: ${problems.length} lỗi\n${problems.map((p) => `  ${p}`).join('\n')}` : 'ai-docs check: đạt');

out.push(`\nMục ACTIVE_TASK hiện tại của nhánh:\n${activeSection(root, status.branch, 40) ?? '(chưa có mục)'}`);

out.push(`\nKhung entry WORKLOG (chèn lên ĐẦU, ngay dưới phần mở đầu):\n
## ${nowVN()} · ${agent} · ${status.branch}
- **Task**:
- **Đã làm**:
- **Kiểm tra**:
- **Quyết định**:
- **Tiếp theo**:
- **Rủi ro**: `);
out.push(`\nNhớ cập nhật "- **Cập nhật**: ${nowVN()}" trong mục ACTIVE_TASK. Bỏ dòng Quyết định/Rủi ro nếu không có.`);
console.log(out.join('\n'));
