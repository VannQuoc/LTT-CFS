# CONTEXT — trạng thái ổn định của dự án

> Đọc đầu tiên trong `handoff-start`. Chỉ ghi những gì ít đổi; việc đang làm ở `ACTIVE_TASK.md`, lịch sử phiên ở `WORKLOG.md`.
> Cập nhật khi đổi giai đoạn hoặc thêm thành phần lớn. Giữ dưới 150 dòng.

## Dự án

- **LTT Confession**: mạng xã hội confession cho học sinh THPT Lý Tự Trọng. Chủ dự án: VannQuoc (viết tiếng Việt, duyệt mọi plan, ADR, merge, ký tag phát hành).
- Repo public `VannQuoc/LTT-CFS`. Nhánh chính `main` (đã bảo vệ hoặc sẽ bảo vệ theo Plan 3 §9 bước 0).

## Giai đoạn hiện tại

- **Bộ plan v0.5 đã duyệt** (PR #1 merge 02/12/2026). Nguồn sự thật: `docs/plan/` (01 kiến trúc, 02 frontend, 03 backend và triển khai, 04 database và hạ tầng, 05 lộ trình và điều phối agent, 06 QA và CI, 07 agent kit, `ra-soat-v0.5.md`).
- **P0 có monorepo và bốn package nền** (`contracts`, `service-kit`, `db-kit`, `testing`), service mẫu vàng, settings và generator. Cả hai service dùng adapter Drizzle/node-postgres và kết nối bằng `DATABASE_URL` riêng. Workflow PR chạy kiểm tra sản phẩm, agent-kit, CodeQL và tích hợp PostgreSQL 18/NATS bằng Testcontainers ngay từ Draft. Xem `ACTIVE_TASK.md` để biết trạng thái xác minh.
- **Agent kit v1.0** đã có: `AGENTS.md`, `CLAUDE.md`, `.agents/skills/` (9 skill quy trình), MCP, hook, `docs/ai/`, `docs/process/`. Skill chuyên môn thêm cùng các task P0 đầu tiên.
- **P0 nửa hai, bước A** thêm image dùng chung, stack Swarm, hai hồ sơ tài nguyên, cấp quyền PostgreSQL/NATS và các script dựng VPS. Xem `ops/runbooks/bootstrap.md`. Workflow `ops` kiểm tra image, runtime native, cấu hình và quyền NATS trên GitHub.
- **Bước C** tích hợp Alloy, cảnh báo Grafana Cloud qua Telegram, pgBackRest lên B2, timer và sinh bí mật nội bộ trong bootstrap. Xem `ops/runbooks/observability.md` và `ops/runbooks/recovery.md`. Chủ dự án tạm hoãn diễn tập, còn backup đầu tiên vẫn thuộc bootstrap.
- **P0 nửa hai, bước B** thêm `release-images`, cổng `release-manifest` và `release-staging`, agent kéo tag SSH đã ký tại VPS và khoá dùng chung với backup/migration. Xem `ops/runbooks/release.md` và trạng thái nghiệm thu trong `ACTIVE_TASK.md`.
- **Production đã chạy từ 03/12/2026** tại https://lttcfs.xyz, bản phát hành đầu tiên là `v0.1.1` (bỏ `v0.1.0`, bản này chưa từng deploy). VPS hồ sơ M, truy cập chỉ qua Tailscale. Tài khoản quản trị là `vannquoc`, không có sudo không mật khẩu. Chủ dự án tự chạy mọi lệnh root, agent chỉ đưa lệnh. Tunnel 2 connector, `ltt-deploy.timer` và các timer sao lưu đã bật.

## Công nghệ đã chốt (chi tiết Plan 1 §4)

- Node.js 26 LTS + TypeScript strict, NestJS 12, realtime uWebSockets.js; web Next.js (standalone); pnpm workspaces + Turborepo.
- PostgreSQL (mỗi service một DB), NATS JetStream + outbox, Valkey; Drizzle; Zod ở `packages/contracts`.
- Docker Swarm một node trên một VPS Linux, hồ sơ máy M (2 vCPU / 4 GB, đã thuê) và L (4 vCPU / 6 GB); staging là Swarm một node trên runner GitHub; Caddy + 2 Cloudflare Tunnel; media trên R2.
- CI/CD trên GitHub Actions, runner của GitHub; production chỉ nhận tag có chữ ký của chủ dự án.

## Môi trường làm việc của agent

- Máy chủ dự án: Windows, repo ở `D:\Code\LTT-CFS`; có Codex CLI 0.173.0, Claude Code 2.1.333, Node 26.4, uv 0.13.12 và Serena 2.1.0 (02/12/2026). Không có symlink (`core.symlinks=false`). Claude đăng nhập bằng tài khoản Claude, không dùng API bên thứ ba.
- Claude còn chạy trên cloud (Linux, clone mới mỗi phiên): trạng thái phải nằm trong repo hoặc issue, không nằm trong trí nhớ agent.
- Kiểm tra máy: `node tools/agent-kit/doctor.mjs`.
- Trên Node 26, dùng `npx -y pnpm@10.32.1` để chạy bản được ghim trong `package.json`.
- Kiểm tra workspace: `npx -y pnpm@10.32.1 install --frozen-lockfile`, `npx -y pnpm@10.32.1 turbo run lint typecheck test build`, `npx -y pnpm@10.32.1 test:arch` và `npx -y pnpm@10.32.1 contracts:check`.
- Test tích hợp cần Docker. Sau khi build workspace, chạy `npx -y pnpm@10.32.1 --filter @ltt/service-kit --filter @ltt/sample --filter @ltt/settings test:integration`. Cổng kiến trúc kiểm tra mã, migration và phụ thuộc workspace tĩnh. Các suite PostgreSQL kiểm tra thêm quyền kết nối giữa database của hai service.

## Tìm gì ở đâu

| Cần | Ở đâu |
|---|---|
| Luật cho agent | `AGENTS.md` |
| Đặc tả sản phẩm (F01–F10, câu hỏi Q01…) và đặc tả frontend (route, màn, component) | `docs/product/readme.md`, `docs/frontend/readme.md` |
| Vai, kênh giao tiếp, cổng duyệt, làm song song | `docs/plan/05-roadmap.md` §4, `docs/process/orchestration.md` |
| Tự kiểm tra, mẫu PR, checklist review, CI | `docs/plan/06-qa-test-review-ci.md` |
| Thiết lập bảo mật repo public | `ops/runbooks/github-settings.md` |
| Dựng VPS, bootstrap, settings-cli và đầu vào production | `ops/runbooks/bootstrap.md` |
| Phát hành image, ký tag, cài deploy agent và quay lui | `ops/runbooks/release.md` |
| Cài MCP, xử lý lỗi MCP | `docs/process/mcp.md` |
| Quyết định có chủ đích, đừng đảo ngược | `docs/ai/DECISIONS.md`, `docs/adr/` (từ P0) |
| Nhận xét của Codex về plan và kit | `docs/plan/reviews/` |
