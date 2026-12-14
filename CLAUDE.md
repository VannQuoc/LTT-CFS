@AGENTS.md

## Riêng cho Claude Code

Mọi luật dự án nằm trong `AGENTS.md` ở trên; phần này chỉ ghi những gì riêng của Claude Code.

- **Skill:** gọi bằng `/tên` (ví dụ `/handoff-start`). Thư mục `.claude/skills/` là bản sao sinh tự động từ `.agents/skills/`; muốn sửa skill thì sửa bản gốc rồi chạy `node tools/agent-kit/skills.mjs sync`. Skill chỉ dành cho Claude (nếu có) để thẳng trong `.claude/skills/`, không có dòng "agent-kit: bản sinh tự động".
- **Skill và plugin frontend riêng của Claude:** plugin `frontend-design` (Anthropic) bật trong `.claude/settings.json`, cài một lần mỗi clone (`docs/process/mcp.md` mục 2); skill Vercel `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines` chép sẵn trong `.claude/skills/` (nguồn: `.claude/skills/third-party.md`). Khi mâu thuẫn, luật dự án và Plan 2 (token, font, checklist chống "AI slop") thắng.
- **Caveman** (D-008): plugin bật sẵn, chỉ rút gọn lời nói trong chat, vẫn trả lời bằng ngôn ngữ của người dùng; code, commit, PR, tài liệu, `docs/ai` viết câu đầy đủ. Không chạy `/caveman-compress` trên `AGENTS.md`, `CLAUDE.md`, `docs/` hay skill. Tắt trên máy mình: `claude plugin disable caveman@caveman --scope local`.
- **Subagent:** `.claude/agents/reviewer.md` (chỉ đọc, nạp sẵn skill `review-pr`), `.claude/agents/qa.md`. Reviewer chéo model thật sự là Codex (mục 8 của AGENTS.md); subagent `reviewer` chỉ dùng để tự soát trước khi nhờ Codex.
- **Hook** (`.claude/settings.json`, script `tools/agent-kit/hooks.mjs`): `SessionStart` nạp lời nhắc và mục ACTIVE_TASK của nhánh; `Stop` nhắc chạy `/handoff-end` một lần mỗi phiên nếu đã đổi code mà chưa cập nhật `docs/ai`; `PreCompact` báo trước khi nén ngữ cảnh. Tắt lời nhắc Stop tạm thời: đặt `AGENT_KIT_STOP=off`.
- **MCP** khai báo ở `.mcp.json`; lần đầu Claude hỏi duyệt từng server. `postgres` tắt sẵn trong `.claude/settings.json` (`disabledMcpjsonServers`); bật bằng `/mcp` khi đã có DB dev cục bộ.
- **Gọi Codex ngay trong phiên** bằng plugin chính thức `openai/codex-plugin-cc`: `/codex:review --base main` và `/codex:adversarial-review` (chỉ đọc), `/codex:rescue` (giao việc cho Codex, có thể sửa code; chỉ dùng trong worktree riêng). Để **tắt** review gate của plugin (dễ thành vòng lặp và tốn hạn mức). Cài đặt: `docs/process/mcp.md` mục 5.
- **Không** dùng `codex mcp-server`: lệnh này đã bị gỡ từ Codex 0.154.0.
- **Điều phối Codex bằng `codex exec` (luật của chủ dự án, bắt buộc):** giữ **một phiên Codex chạy dài** và giao mọi việc mới vào chính phiên đó bằng `codex exec ... resume <session-id> -` với lời giao việc ngắn, chỉ ghi phần mới. Không mở phiên mới cho từng việc, vì mỗi phiên mới đọc lại repo từ đầu và tốn gấp nhiều lần token. Chỉ mở phiên mới khi ngữ cảnh quá dài hoặc chuyển hẳn sang mảng khác. Ghi session id đang dùng vào dòng "Lệnh tiếp tục" của mục nhánh trong `docs/ai/ACTIVE_TASK.md`. Đặt `AGENT_KIT_STOP=off` trước khi gọi.
