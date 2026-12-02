#!/usr/bin/env node
// Hook dùng chung cho Claude Code (.claude/settings.json) và Codex (.codex/hooks.json).
//   node tools/agent-kit/hooks.mjs <session-start|stop|pre-compact|post-compact> --agent <claude|codex>
// Đọc JSON sự kiện từ stdin, in JSON phản hồi ra stdout theo định dạng hook chung của hai agent.
// Nguyên tắc: hook là lời nhắc có cưỡng chế nhẹ, không bao giờ làm hỏng phiên. Lỗi nội bộ thì im lặng thoát 0.
//   - session-start: nạp lời nhắc chạy handoff-start và mục ACTIVE_TASK của nhánh hiện tại vào ngữ cảnh.
//   - stop: nếu phiên đã đổi code mà chưa cập nhật WORKLOG.md + ACTIVE_TASK.md thì chặn dừng MỘT lần mỗi phiên
//           để nhắc chạy handoff-end. Tắt bằng biến môi trường AGENT_KIT_STOP=off.
//   - pre-compact: báo cho người dùng biết nếu chưa ghi bàn giao trước khi nén ngữ cảnh.
//   - post-compact / session-start sau khi nén: nhắc agent ghi bàn giao trước khi làm tiếp.

import { readFileSync } from 'node:fs';
import { activeSection, handoffStatus, loadState, saveState, startState } from './lib/handoff.mjs';
import { nowVN, repoRoot } from './lib/repo.mjs';

function readInput() {
  try {
    const raw = readFileSync(0, 'utf8');
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function skillCall(agent, name) {
  return agent === 'codex' ? `$${name}` : `/${name}`;
}

function contextText(root, agent, status, { compacted }) {
  const lines = [];
  if (compacted) {
    lines.push(`Ngữ cảnh vừa được nén. ${status.needsHandoff ? `Phiên này đã đổi ${status.code.length} file nhưng docs/ai chưa ghi bàn giao: chạy ${skillCall(agent, 'handoff-end')} trước khi làm tiếp.` : 'Đọc lại mục ACTIVE_TASK bên dưới trước khi làm tiếp.'}`);
  } else {
    lines.push(`LTT Confession agent kit: trước khi làm việc, chạy ${skillCall(agent, 'handoff-start')} (đọc CONTEXT → ACTIVE_TASK → 3 entry WORKLOG → DECISIONS → git). Trước khi dừng phiên hoặc khi ngữ cảnh đầy khoảng 60–70%, chạy ${skillCall(agent, 'handoff-end')}.`);
  }
  const section = activeSection(root, status.branch);
  lines.push(section ? `Mục ACTIVE_TASK của nhánh ${status.branch}:\n${section}` : `ACTIVE_TASK chưa có mục cho nhánh ${status.branch}. Nếu nhận việc mới, tạo mục theo mẫu trong docs/ai/ACTIVE_TASK.md.`);
  lines.push(`Giờ Việt Nam: ${nowVN()}.`);
  return lines.join('\n\n');
}

function out(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

function main(argv) {
  const event = argv[2];
  const agent = argv.includes('--agent') ? argv[argv.indexOf('--agent') + 1] : 'claude';
  const input = readInput();
  const root = repoRoot(input.cwd || process.cwd());
  const sessionId = input.session_id || input.sessionId || '';
  let state = loadState(root, sessionId);

  if (event === 'session-start') {
    const compacted = input.source === 'compact';
    if (!state) {
      state = startState(root);
      saveState(root, sessionId, state);
    }
    const status = handoffStatus(root, state);
    out({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: contextText(root, agent, status, { compacted }) } });
    return;
  }

  if (event === 'post-compact') {
    const status = handoffStatus(root, state);
    out({ hookSpecificOutput: { hookEventName: 'PostCompact', additionalContext: contextText(root, agent, status, { compacted: true }) } });
    return;
  }

  if (event === 'pre-compact') {
    const status = handoffStatus(root, state);
    if (status.needsHandoff) {
      out({ systemMessage: `Sắp nén ngữ cảnh khi phiên đã đổi ${status.code.length} file mà docs/ai chưa ghi bàn giao. Sau khi nén, agent sẽ được nhắc chạy ${skillCall(agent, 'handoff-end')}.` });
    }
    return;
  }

  if (event === 'stop') {
    if ((process.env.AGENT_KIT_STOP ?? '').toLowerCase() === 'off') return;
    if (input.stop_hook_active === true) return;
    if (state?.remindedAt) return; // chỉ nhắc một lần mỗi phiên, tránh vòng lặp và tránh ép ghi sau mỗi lượt
    const status = handoffStatus(root, state);
    if (!status.needsHandoff) return;
    const next = state ?? startState(root);
    next.remindedAt = nowVN();
    saveState(root, sessionId, next);
    const missing = [!status.worklogUpdated && 'WORKLOG.md', !status.activeUpdated && 'ACTIVE_TASK.md'].filter(Boolean).join(' và ');
    out({
      decision: 'block',
      reason: `Phiên này đã đổi ${status.code.length} file (${status.code.slice(0, 5).join(', ')}${status.code.length > 5 ? ', …' : ''}) nhưng chưa cập nhật docs/ai/${missing}. Nếu đang kết thúc phiên, dừng giữa chừng hoặc sắp chuyển agent: chạy ${skillCall(agent, 'handoff-end')}. Nếu còn làm tiếp ngay trong phiên này: trả lời một dòng "còn làm tiếp, sẽ chạy handoff-end khi dừng" rồi dừng. Lời nhắc này chỉ hiện một lần mỗi phiên.`,
    });
    return;
  }

  process.stderr.write(`agent-kit hooks: không biết sự kiện "${event}".\n`);
}

try {
  main(process.argv);
} catch (err) {
  process.stderr.write(`agent-kit hooks: bỏ qua lỗi nội bộ: ${err?.message ?? err}\n`);
}
process.exitCode = 0;
