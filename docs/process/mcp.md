# MCP và công cụ cho agent: cài đặt và xử lý lỗi

> Bộ MCP giống nhau cho Claude Code (`.mcp.json`) và Codex (`.codex/config.toml`); `node tools/agent-kit/check.mjs` báo lỗi nếu hai file lệch.
> Mọi server stdio khởi động qua `node tools/agent-kit/mcp-launch.mjs <server>` để chạy giống nhau trên Windows và Linux, với phiên bản ghim (D-002).
> Riêng Codex chạy lệnh hook và MCP ở thư mục của phiên (có thể là thư mục con) và không có biến chỉ gốc dự án, nên `.codex/hooks.json` và `.codex/config.toml` gọi script qua một đoạn `node -e` tìm gốc bằng `git rev-parse --show-toplevel`. Đoạn này sinh từ `tools/agent-kit/lib/bootstrap.mjs`; đừng sửa tay, `check.mjs` báo lỗi nếu lệch.
> Luật **khi nào** dùng MCP nào: `AGENTS.md` mục 10. Kiểm tra máy: `node tools/agent-kit/doctor.mjs`.

## 1. Bộ MCP

| Server | Dùng để | Chạy thế nào | Cần gì trên máy |
|---|---|---|---|
| `serena` | Tìm symbol, định nghĩa, tham chiếu trong code qua language server (Serena 2.x: công cụ `serena_repl` với các hàm `lsp.*`, `fs.*`) | stdio, `serena start-mcp-server --context=claude-code\|codex --project-from-cwd` | `uv`, rồi `uv tool install -p 3.13 serena-agent==2.1.0`; Node cho language server TypeScript |
| `context7` | Tài liệu đúng phiên bản của thư viện | HTTP `https://mcp.context7.com/mcp` | Biến môi trường `CONTEXT7_API_KEY` (khoá miễn phí ở context7.com) |
| `playwright` | Mở trình duyệt, chụp và thử UI đang chạy | stdio, `npx -y @playwright/mcp@0.0.86` | Node ≥ 20 |
| `postgres` | Xem schema, `EXPLAIN` trên DB dev cục bộ | stdio, `uvx postgres-mcp==0.3.0 --access-mode=restricted` | `uv`; biến `LTT_AGENT_DATABASE_URI`; **tắt sẵn**, bật từ P0 |

**Không dùng:**
- `@modelcontextprotocol/server-postgres`: đã archive, và chế độ chỉ đọc bị vượt bằng `COMMIT;` (D-003).
- Beads (`bd`): hoãn, xem `docs/plan/07-agent-kit.md` §7.
- `codex mcp-server`: đã bị gỡ từ Codex 0.154.0.

## 2. Cài một lần trên mỗi máy

1. **Node 22 trở lên** (máy chủ dự án đang có Node 26).
2. **uv** (cho Serena và Postgres MCP). Windows PowerShell: `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`; Linux/macOS: `curl -LsSf https://astral.sh/uv/install.sh | sh`. Xem https://docs.astral.sh/uv/getting-started/installation/.
3. **Serena:** `uv tool install -p 3.13 serena-agent==2.1.0`. Không cần `serena setup claude-code` hay `serena setup codex`: repo đã khai báo sẵn. Repo lớn thì chạy `serena project index` ở gốc repo một lần cho nhanh.
4. **Context7:** tạo khoá rồi đặt biến môi trường người dùng `CONTEXT7_API_KEY` (Windows: `setx CONTEXT7_API_KEY "<khoá>"`, mở lại terminal). Không ghi khoá vào file nào trong repo.
5. **Codex:** mở `codex` ở gốc repo lần đầu và chọn trust thư mục. Không trust thì Codex bỏ qua `AGENTS.md`, `.codex/config.toml` và hook của dự án. Sau đó duyệt hook một lần bằng `/hooks` (Codex hỏi lại khi file hook đổi).
6. **Claude Code:** lần đầu mở repo, Claude hỏi duyệt các server trong `.mcp.json`; duyệt `serena`, `context7`, `playwright`.
   Plugin dự án khai báo trong `.claude/settings.json` (`enabledPlugins`) chỉ bật, không tự tải về; mỗi clone chạy một lần, ở gốc repo:

   ```
   claude plugin marketplace add anthropics/claude-plugins-official      # chỉ cần nếu máy chưa từng mở phiên Claude tương tác
   claude plugin marketplace add "JuliusBrussee/caveman#v5.1.0" --scope project
   claude plugin install frontend-design@claude-plugins-official --scope project
   claude plugin install caveman@caveman --scope project
   ```

   rồi `/reload-plugins` hoặc mở phiên mới. Khai báo `extraKnownMarketplaces` trong file chưa đủ để tải marketplace caveman (đã thử trên máy chủ dự án), nên phải `marketplace add`. Các lệnh trên giữ nguyên `.claude/settings.json` (file đã ở đúng định dạng Claude ghi); nếu `git status` báo file đổi thì đừng commit, chạy `git checkout -- .claude/settings.json`. Tắt plugin chỉ trên máy mình: `claude plugin disable <plugin> --scope local` (ghi vào `.claude/settings.local.json`, không commit). Skill bên thứ ba chép sẵn trong `.claude/skills/` (nguồn và commit: `.claude/skills/third-party.md`).
7. **Merge driver cho docs/ai** (một lần mỗi clone): `node tools/agent-kit/ai-docs.mjs install-driver`.
8. Chạy `node tools/agent-kit/doctor.mjs`; mọi dòng `THIẾU` phải hết trước khi giao task thật.

## 3. Bật Postgres MCP (từ P0, khi có DB dev)

1. Tạo role chỉ đọc trên DB dev của service cần xem (không bao giờ trên staging hay production):

   ```sql
   CREATE ROLE agent_ro LOGIN PASSWORD '<mật khẩu dev>';
   GRANT CONNECT ON DATABASE content TO agent_ro;
   GRANT USAGE ON SCHEMA public TO agent_ro;
   GRANT SELECT ON ALL TABLES IN SCHEMA public TO agent_ro;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO agent_ro;
   ```

2. Đặt `LTT_AGENT_DATABASE_URI=postgresql://agent_ro:<mật khẩu dev>@localhost:5432/content` (biến môi trường của máy, không ghi vào repo).
3. Claude: `/mcp` → bật `postgres`. Codex: thêm vào `~/.codex/config.toml` của máy mình `[mcp_servers.postgres]` với `enabled = true`.
4. `mcp-launch.mjs` chỉ chấp nhận host localhost và role tên `agent_ro` (hoặc `agent_ro_<tên>`, ví dụ `agent_ro_content`), để agent không nối nhầm DB thật hay dùng tài khoản quyền rộng. Restricted mode chỉ chặn ghi, không giới hạn đọc, nên role phải thật sự chỉ được cấp `SELECT`.

## 4. Thêm hoặc đổi một MCP server

1. Cần thật cho task, có lý do một dòng (như thêm thư viện, Plan 5 §4.5).
2. Ghim phiên bản trong `tools/agent-kit/mcp-launch.mjs`; khai báo ở **cả** `.mcp.json` và `.codex/config.toml`.
3. Khoá bí mật chỉ đi qua biến môi trường (`${VAR:-}` trong `.mcp.json`, `env_http_headers` hoặc `env_vars` trong `.codex/config.toml`).
4. Viết luật dùng vào `AGENTS.md` mục 10; chạy `node tools/agent-kit/check.mjs`.

## 5. Plugin Codex cho Claude Code (tuỳ chọn, cấp người dùng)

Cài trong Claude Code:

```
/plugin marketplace add openai/codex-plugin-cc
/plugin install codex@openai-codex
/reload-plugins
/codex:setup
```

Cần Codex CLI đã đăng nhập (`codex login`) và Node ≥ 18.18. Lệnh dùng trong dự án: `/codex:review --base main`, `/codex:adversarial-review --base main <trọng tâm>` (chỉ đọc), `/codex:status`, `/codex:result`. `/codex:rescue` có thể sửa code, chỉ dùng trong worktree riêng. Giữ review gate **tắt** (`/codex:setup --disable-review-gate`).

## 6. Xử lý lỗi thường gặp

| Triệu chứng | Nguyên nhân hay gặp | Cách xử lý |
|---|---|---|
| `mcp-launch: không chạy được "serena"` | Chưa cài uv hoặc Serena | Mục 2 bước 2–3 |
| Serena chạy nhưng không thấy symbol | Mở agent không ở gốc repo/worktree; chưa có code TypeScript | Mở lại agent ở gốc; từ P0 mới có code |
| Context7 báo 401/429 | Thiếu hoặc sai `CONTEXT7_API_KEY`, hết hạn mức gói miễn phí | Đặt lại khoá; hết hạn mức thì đọc tài liệu chính thức và ghi vào PR |
| Codex không thấy MCP, skill, AGENTS.md | Thư mục chưa trust | Mục 2 bước 5; `doctor.mjs` báo dòng "Codex trust" |
| Codex không chạy hook | Chưa duyệt hook bằng `/hooks`, hoặc file hook vừa đổi | Duyệt lại trong `/hooks` |
| Claude không thấy skill dùng chung | Bản sao `.claude/skills` cũ | `node tools/agent-kit/skills.mjs sync` |
| Server `postgres` báo lỗi khi khởi động | Chưa đặt `LTT_AGENT_DATABASE_URI` hoặc trỏ host không phải localhost | Mục 3; khi chưa cần thì để tắt |
