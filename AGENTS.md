# AGENTS.md — LTT Confession

> Luật chung cho mọi AI agent làm trong repo này (Codex CLI đọc trực tiếp; Claude Code đọc qua `CLAUDE.md`).
> Kit phiên bản **1.0** (02/12/2026). Đổi luật qua PR, chủ dự án duyệt (Plan 5 §4.5). Chi tiết thiết kế kit: `docs/plan/07-agent-kit.md`.

## 1. Dự án

LTT Confession là mạng xã hội confession cho học sinh THPT Lý Tự Trọng: đăng bài (có ẩn danh), bình luận, nhóm, chat, thông báo.
Kiến trúc microservices Node.js + TypeScript, web Next.js, PostgreSQL, NATS, Valkey, chạy Docker Swarm trên một VPS Linux.
Bộ plan v0.5 đã duyệt nằm ở `docs/plan/` và là nguồn sự thật về kiến trúc, quy ước, lộ trình.

**Trạng thái hiện tại:** đã dựng monorepo và package nền ở P0 (`docs/plan/05-roadmap.md`). Kiểm tra cây thư mục và bảng lệnh trước khi dùng các thành phần dự kiến ở các bước sau.

## 2. Bắt đầu và kết thúc phiên

- **Đầu phiên:** chạy skill `handoff-start` (Codex `$handoff-start`, Claude `/handoff-start`). Skill in đúng thứ tự: `docs/ai/CONTEXT.md` → mục của nhánh trong `docs/ai/ACTIVE_TASK.md` → 3 entry mới nhất của `docs/ai/WORKLOG.md` → tiêu đề `docs/ai/DECISIONS.md` → `git status`, `git log -n 5 --stat`. Tóm tắt hiểu biết về task trong 5 dòng rồi mới làm.
- **Khi làm task con trong một thư mục có `AGENTS.md` riêng** (service, `apps/web`, `packages/contracts`, từ P0): đọc file đó trước khi sửa.
- **Cuối phiên, khi dừng giữa chừng, trước khi chuyển agent, hoặc khi ngữ cảnh đầy khoảng 60–70%:** chạy `handoff-end`. Hook sẽ nhắc nếu quên, nhưng đừng chờ hook.

## 3. Bản đồ repo

```
AGENTS.md  CLAUDE.md          luật cho agent (file này; CLAUDE.md import file này)
.agents/skills/<tên>/         skill dùng chung, BẢN GỐC (Codex đọc trực tiếp)
.claude/skills/<tên>/         bản sao sinh tự động cho Claude Code; không sửa tay
.claude/agents/  .codex/agents/   vai subagent (reviewer, qa)
.mcp.json  .codex/config.toml     MCP cho Claude / Codex (cùng một bộ server)
.claude/settings.json  .codex/hooks.json   hook dùng chung tools/agent-kit/hooks.mjs
docs/ai/                      bộ nhớ dự án: CONTEXT, ACTIVE_TASK, WORKLOG, DECISIONS
docs/plan/                    bộ plan đã duyệt (01–07, ra-soat, reviews/)
docs/process/                 orchestration.md, agent-roles.md, mcp.md, handoff-template.md
docs/tasks/readme.md          hàng đợi task P0 → P3 cho agent (thứ tự, phụ thuộc, trạng thái)
tools/agent-kit/              script của kit (Node, không phụ thuộc thư viện ngoài)
apps/ services/ packages/ ops/   code sản phẩm và hạ tầng (từ P0, cấu trúc ở Plan 3 §2)
docs/adr/  docs/architecture/  docs/conventions/   (từ P0, Plan 7 §2)
```

## 4. Lệnh

| Việc | Lệnh |
|---|---|
| Chạy pnpm đúng bản trong package.json | `npx -y pnpm@10.32.1 --version` |
| Cài phụ thuộc theo lockfile | `npx -y pnpm@10.32.1 install --frozen-lockfile` |
| Lint, kiểm tra kiểu, unit test, build các package | `npx -y pnpm@10.32.1 turbo run lint typecheck test build` |
| Kiểm tra kiến trúc và test bị tắt hoặc chạy riêng | `npx -y pnpm@10.32.1 test:arch` |
| Test tích hợp NATS (cần Docker) | `npx -y pnpm@10.32.1 turbo run build && npx -y pnpm@10.32.1 --filter @ltt/service-kit test:integration` |
| Test tích hợp PostgreSQL (cần Docker, build trước) | `npx -y pnpm@10.32.1 --filter @ltt/sample --filter @ltt/settings test:integration` |
| Kiểm tra registry | `npx -y pnpm@10.32.1 contracts:check` |
| Kiểm tra cổng Swarm và hồ sơ M/L | `node tools/check-stack.mjs` (thêm `--render` khi có Docker CLI) |
| Thử cấp stream/consumer, KV và quyền NATS (cần Docker) | `node tools/check-nats.mjs` |
| Build/chạy smoke test native (cần Docker) | `docker build -f ops/images/native-smoke.dockerfile -t ltt-native-smoke:0.0.0 .` rồi `docker run --rm --network none ltt-native-smoke:0.0.0` |
| Kiểm tra deploy agent (Python 3.12+) | `python -B -m unittest discover -s ops/deploy` và `bash ops/deploy/test-lock.sh` (Linux) |
| Dựng và xác minh VPS Linux, chạy bootstrap, dùng settings-cli | Theo `ops/runbooks/bootstrap.md`, chạy qua console hoặc SSH Tailscale theo từng bước |
| Xem trạng thái hoặc quay lui bản phát hành trên VPS | `sudo -H -u deploy bash /opt/ltt/ops/deploy/deploy.sh status` hoặc `rollback`. Xem `ops/runbooks/release.md` |
| Sinh service từ mẫu vàng | `node tools/generators/new-service.mjs <tên-service>` |
| Sinh mẫu env và danh mục sau khi build | `node tools/env-artifacts.mjs` (thêm đối số `tên-service=đường/dẫn/dist/env.js` cho từng service có schema) |
| Kiểm tra toàn bộ kit (CI chạy lệnh này) | `node tools/agent-kit/check.mjs` |
| Test script của kit | `node --test "tools/agent-kit/test/*.test.mjs"` |
| Máy đã đủ công cụ, MCP, trust chưa | `node tools/agent-kit/doctor.mjs` |
| Sinh lại bản sao skill cho Claude sau khi sửa `.agents/skills` | `node tools/agent-kit/skills.mjs sync` |
| Kiểm tra định dạng `docs/ai` | `node tools/agent-kit/ai-docs.mjs check` |
| Gộp tự động `docs/ai` khi rebase/merge xung đột | `node tools/agent-kit/ai-docs.mjs resolve` |

Theo Plan 6 §3, dùng bộ lọc `--filter="...[origin/main]"` cho các lệnh Turbo khi chỉ kiểm tra package bị ảnh hưởng. Kiểm tra tương thích DTO/sự kiện và sinh client sẽ bổ sung khi có hợp đồng tương ứng.

## 5. Quy tắc bất biến

Mỗi dòng là tóm tắt; chi tiết ở tài liệu được trỏ tới. Tài liệu và code mâu thuẫn thì dừng lại hỏi, không tự chọn.

- Không đọc DB của service khác; giao tiếp qua `packages/contracts` (HTTP) hoặc sự kiện NATS (Plan 1, Plan 3 §2).
- Sự kiện đi qua outbox; consumer idempotent, bỏ qua sự kiện cũ hơn trạng thái đang có (Plan 4 §6).
- Contracts chỉ thêm, không phá; đổi kiểu phá vỡ cần chủ dự án duyệt (Plan 5 §4.7).
- Phân lớp `domain` / `application` / `infrastructure` / `http`; `domain` không import hạ tầng (Plan 3 §2.1).
- Tính năng mới dùng điểm mở rộng (registry), không thêm `if` theo loại vào lõi.
- Mọi endpoint khai báo cờ quyền; kiểm tra quyền đúng không gian và quyền sở hữu tài nguyên.
- Không hardcode tham số vận hành: con số, ngưỡng, thời hạn là khoá config; công tắc hành vi là khoá tính năng; bí mật là biến môi trường (Plan 3 §13.1).
- Chỉ đọc biến môi trường qua `env.ts` của service; không dùng `process.env` ở chỗ khác.
- Không lộ danh tính người đăng ẩn danh ở bất kỳ đâu (API, sự kiện realtime, thông báo đẩy, log); không log dữ liệu nhạy cảm; vị trí không vào DB hay log.
- UI dùng design token, đúng bộ font ở Plan 2 §3.2, một bộ icon, theo checklist chống "AI slop" (Plan 2 §2).
- Hồ sơ máy M/L chỉ khác giới hạn tài nguyên và tham số số học; không khác cách cài đặt, bảo mật, test, quy trình deploy (Plan 1 §4.4).
- Định danh kỹ thuật dùng tiếng Anh: đường dẫn trang, đường API, tên file và thư mục, định danh code, khoá config/tính năng, sự kiện, mã lỗi, tên nhánh. Chữ hiển thị cho người dùng, comment, tài liệu, commit viết tiếng Việt (D-025).
- Repo chạy được trên Windows lẫn Linux: LF, tên file chữ thường, **không symlink**, script công cụ viết bằng Node (Plan 1 §4.4 mục 4).

## 6. Không được làm

- Sửa file sinh tự động bằng tay (gồm `.claude/skills/*` có dòng "agent-kit: bản sinh tự động"); xung đột thì sinh lại.
- Tắt, xoá, `.skip`/`.only` test hoặc nới assertion để CI xanh; hạ ngưỡng coverage hay ngân sách hiệu năng (Plan 6 §5).
- Thêm thư viện ngoài danh sách được phép mà không hỏi; đổi phiên bản MCP ghim trong `tools/agent-kit/mcp-launch.mjs` mà không qua PR.
- Commit bí mật, đặt bí mật vào registry hay vào file cấu hình MCP; in giá trị biến môi trường bí mật.
- Chạy migration phá vỡ; đổi config, tính năng hay dữ liệu trên production; trỏ Postgres MCP vào bất kỳ DB nào ngoài DB dev cục bộ.
- Tự merge vào `main`, tự duyệt PR, tự ký tag phát hành.
- Refactor ngược một quyết định trong `docs/ai/DECISIONS.md` hay ADR chỉ vì code "trông lạ"; muốn đổi thì đề xuất (skill `owner-question`).
- Hai agent sửa cùng một working tree cùng lúc (mục 8).

## 7. Khi nào phải dừng lại và hỏi

Theo Plan 5 §4.10: yêu cầu mơ hồ hoặc mâu thuẫn plan/ADR; cần sửa ngoài thư mục được phép, thêm thư viện, đổi hợp đồng kiểu phá vỡ, đổi schema bảng có dữ liệu; test chỉ xanh khi nới hay xoá test; phát hiện lỗ hổng bảo mật, rò danh tính ẩn danh, lộ dữ liệu. Cùng một lỗi sau 3 lần thử hoặc vượt gấp đôi ước lượng: dừng, ghi bàn giao, gắn nhãn `blocked` (Plan 5 §4.8). Dùng skill `owner-question` để viết câu hỏi.

## 8. Claude và Codex làm chung

Chi tiết: `docs/process/orchestration.md` (mô hình phối hợp) và `docs/process/agent-roles.md` (vai, skill, MCP theo vai).

- **Một agent ghi, một working tree.** Không bao giờ để hai agent sửa cùng một thư mục làm việc cùng lúc. Làm song song thì mỗi agent một git worktree và một nhánh (skill `parallel-worktree`). Reviewer đọc ở checkout sạch tại đúng SHA của PR.
- **Nhánh:** `feat/<service>/<số-issue>-<short-english-name>` (hoặc `fix/`, `docs/`, `chore/`). **Commit:** Conventional Commits, mô tả tiếng Việt, một ý mỗi commit.
- **Review luôn chéo model:** Claude viết thì Codex review và ngược lại (skill `cross-review`, `review-pr`). Tối đa 2 vòng trao đổi, chưa thống nhất thì đưa vào hàng đợi quyết định.
- **Spec-first khi cần:** agent A commit spec + test đang fail; agent B làm cho test xanh và không được sửa test trong commit spec nếu chủ dự án chưa duyệt (skill `spec-first`).
- **Nguồn sự thật:** việc cần làm và tiến độ ở GitHub Issues + Projects; thảo luận thay đổi ở PR; trạng thái phiên ở `docs/ai/`; quyết định kiến trúc ở ADR (Plan 5 §4.2).

## 9. Skill

- Bản gốc ở `.agents/skills/<tên>/SKILL.md`. Claude dùng bản sao `.claude/skills/<tên>/`. Sửa ở bản gốc rồi chạy `node tools/agent-kit/skills.mjs sync`; CI báo đỏ nếu bản sao lệch.
- Gọi: Codex `$tên` (hoặc chọn qua `/skills`), Claude `/tên`. Cả hai cũng tự nạp skill khi yêu cầu khớp `description`.
- Skill đang có: `handoff-start`, `handoff-end`, `owner-question`, `write-task-spec`, `write-feature-rfc`, `review-pr`, `cross-review`, `parallel-worktree`, `spec-first`. Skill chuyên môn (db-migration, new-event, ui-screen…) thêm cùng các task P0 đầu tiên có lệnh thật (Plan 7 §4).
- Viết skill mới: chỉ dùng frontmatter `name` (trùng tên thư mục, chữ thường, gạch nối) và `description` (ngôi thứ ba, nói làm gì và khi nào dùng, dưới 500 ký tự); SKILL.md dưới 500 dòng; tài liệu dài để ở `references/`, bước cố định để ở `scripts/`. Trường riêng của Claude đặt trong `tools/agent-kit/claude-overrides.json`, riêng của Codex đặt trong `agents/openai.yaml` của skill. `node tools/agent-kit/skills.mjs lint` kiểm tra.

## 10. MCP: dùng trước khi tự mò

Cài đặt và xử lý lỗi: `docs/process/mcp.md`. MCP không có hoặc lỗi thì nói rõ trong phản hồi và dùng cách thay thế ghi dưới đây, không im lặng bỏ qua.

- **Serena** (bản 2.x gom các hàm vào công cụ `serena_repl`; gọi `initial_instructions` một lần đầu phiên): tìm symbol, định nghĩa, tham chiếu, nơi gọi trong code TypeScript thì dùng `lsp.get_symbols_overview`, `lsp.find_symbol`, `lsp.find_referencing_symbols` **trước** khi đọc cả file hay grep; đổi tên, xoá symbol dùng `lsp.rename_symbol`, `lsp.safe_delete_symbol`. `rg` dành cho markdown, cấu hình, chuỗi văn bản. Đọc code qua Serena rồi thì sửa bằng hàm sửa của Serena, hoặc đọc lại file bằng công cụ của agent trước khi sửa. Không dùng memory của Serena; bộ nhớ dự án là `docs/ai/`.
- **Context7:** trước khi dùng API của một thư viện lần đầu, sau khi nâng phiên bản, hoặc khi không chắc API còn đúng (Next.js, NestJS, Drizzle, Zod, uWebSockets.js, Playwright…): tra Context7 đúng phiên bản trong `package.json`. Ghi thư viện và phiên bản đã tra vào mô tả PR. Context7 lỗi thì đọc tài liệu chính thức của thư viện.
- **Playwright MCP:** kiểm tra UI đã chạy: chụp 390px và 1280px, sáng và tối, thử bàn phím. Test E2E chính thức vẫn viết bằng Playwright Test trong repo; MCP chỉ để xem và gỡ lỗi.
- **Postgres MCP:** chỉ DB dev cục bộ, role chỉ đọc, chế độ restricted: xem schema, `EXPLAIN`, kiểm tra index. Không dùng để sửa dữ liệu; migration đi qua code.

## 11. Bộ nhớ dự án `docs/ai/`

| File | Chứa gì | Ai sửa, khi nào |
|---|---|---|
| `CONTEXT.md` | Trạng thái ổn định: giai đoạn, cái gì đã có, lệnh, nơi tìm tài liệu (≤ 150 dòng) | Khi đổi giai đoạn hoặc thêm thành phần lớn |
| `ACTIVE_TASK.md` | Mỗi nhánh đang làm một mục `## <tên-nhánh>`: issue, mục tiêu, còn lại, lệnh tiếp tục | Agent của nhánh đó, mỗi lần `handoff-end`; xoá mục khi PR chuyển sang chờ review |
| `WORKLOG.md` | Mỗi phiên một entry ngắn, **mới nhất ở trên**, tối đa 30 entry | `handoff-end` chèn entry; `ai-docs.mjs archive` dời entry cũ |
| `DECISIONS.md` | Quyết định có chủ đích mà code có thể trông lạ: vì sao, đừng đảo ngược khi nào, trỏ ADR | Khi đổi thiết kế; quyết định kiến trúc lớn vẫn viết ADR |

Chỉ sửa mục của nhánh mình trong `ACTIVE_TASK.md`. Ghi trạng thái thật (đã chạy lệnh gì, kết quả gì), không kể lể. Ghi chú bàn giao cũng đăng lên issue (Plan 5 §4.6).

## 12. Tự kiểm tra và Definition of Done

- Trước khi mở PR: làm đủ các bước Plan 6 §3 áp dụng được; bước nào không làm được thì ghi lý do trong PR. Với thay đổi kit: `node tools/agent-kit/check.mjs` và `node --test "tools/agent-kit/test/*.test.mjs"`.
- Mô tả PR theo mẫu Plan 6 §4.2, có: issue, SHA base/head, lệnh đã chạy và kết quả, bước bỏ qua và lý do, ảnh chụp hoặc số đo p95 nếu áp dụng, thư viện và phiên bản đã tra Context7.
- Luồng: PR draft → CI xanh → Ready → review chéo → chủ dự án review và merge squash (Plan 6 §4.1). Definition of Done: Plan 6 §9.
