# Vai của agent: skill, MCP, plugin theo vai

> Vai theo Plan 5 §4.1. Vai chỉ gợi ý cách làm và bộ công cụ; quyền thực tế do sandbox và quyền công cụ của agent quyết định (reviewer chạy ở chế độ chỉ đọc).
> Mọi agent dùng chung bộ lõi trong `.agents/skills/`; phần dưới đây là phần **thêm** theo vai.

## 1. Ma trận

| Vai | Ai (mặc định) | Skill | MCP dùng nhiều | Thêm cho Claude | Thêm cho Codex |
|---|---|---|---|---|---|
| Điều phối | Claude (project chat) | `write-feature-rfc`, `write-task-spec`, `owner-question` | Context7 | — | — |
| Implementer backend | Codex (mặc định), Claude | `handoff-start`, `handoff-end`, `spec-first` (vai B); từ P0: `new-endpoint`, `new-event`, `db-migration`, `config-key`, `feature-toggle`, `env-var`, `realtime-feature` | Serena, Context7, Postgres (DB dev) | — | vai mặc định của phiên |
| Implementer frontend | Claude (mặc định), Codex | `handoff-start`, `handoff-end`; từ P0: `ui-component`, `ui-screen`, `e2e-flow` | Serena, Context7, Playwright | Claude: plugin `frontend-design` (bật ở cấp dự án), skill `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines` (`.claude/skills/third-party.md`) | — |
| Reviewer | Model **khác** implementer | `review-pr`, `cross-review` | Serena (đọc), Context7 | subagent `.claude/agents/reviewer.md` | vai `reviewer` trong `.codex/config.toml` (sandbox chỉ đọc) |
| QA | Claude hoặc Codex | `spec-first` (vai A), từ P0: `write-tests`, `e2e-flow`, `perf-check` | Playwright, Postgres (DB dev) | subagent `.claude/agents/qa.md` | vai `qa` trong `.codex/config.toml` |

## 2. Cách bật bộ công cụ theo vai

- **Skill** nạp theo Progressive Disclosure: lúc khởi động agent chỉ đọc `name` và `description` của mọi skill (khoảng 100 token mỗi skill); thân skill chỉ nạp khi yêu cầu khớp hoặc được gọi rõ. Vì vậy để tất cả skill dùng chung ở một chỗ không tốn ngữ cảnh đáng kể; không cần chia thư mục theo vai. Skill có tác động lớn (`cross-review`, `parallel-worktree`) tắt tự gọi, chỉ chạy khi gọi rõ.
- **Plugin và skill bên thứ ba cấp dự án** (commit, cả nhóm dùng): khai báo plugin trong `.claude/settings.json`, chép skill vào `.claude/skills/` kèm nguồn và commit ở `third-party.md`; thêm hay nâng phiên bản qua PR như thư viện.
- **Plugin cấp người dùng** (chỉ máy mình, không commit): cài bằng `/plugin install` khi chỉ mình cần. Không plugin hay skill nào được chứa luật trái `AGENTS.md`; luật dự án luôn thắng.
- **Subagent/vai**: Claude giao việc cho subagent `reviewer` hoặc `qa`; Codex dùng vai `reviewer`, `qa` khai báo trong `.codex/config.toml` (file vai ở `.codex/agents/`).
- **MCP** cùng một bộ cho mọi vai (`.mcp.json`, `.codex/config.toml`); vai khác nhau chỉ ở việc dùng MCP nào nhiều. Postgres tắt sẵn, bật khi có DB dev.

## 3. Thêm skill cho một vai

1. Có task thật cần nó (Plan 7 §4), có lệnh chạy được và ví dụ trong service mẫu vàng.
2. Viết ở `.agents/skills/<tên>/`, theo luật ở `AGENTS.md` mục 9; chạy `node tools/agent-kit/skills.mjs sync` và `node tools/agent-kit/check.mjs`.
3. Cập nhật bảng ở mục 1 và danh sách skill ở `AGENTS.md` mục 9.
4. Thử với cả hai agent (Plan 7 §5) trước khi dùng thật.
