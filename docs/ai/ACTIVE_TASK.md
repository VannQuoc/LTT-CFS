# ACTIVE_TASK — việc đang làm theo từng nhánh

> Mỗi nhánh đang làm có **một mục** `## <tên-nhánh>`. Agent chỉ sửa mục của nhánh mình, cập nhật mỗi lần `handoff-end`.
> Khi PR chuyển sang chờ review, chuyển nội dung vào mô tả PR và xoá mục. Hai nhánh song song không đụng mục của nhau;
> xung đột khi rebase thì chạy `node tools/agent-kit/ai-docs.mjs resolve`. Định dạng do `ai-docs.mjs check` kiểm tra.
>
> Mẫu (giữ đúng tên trường; Trạng thái là một trong: đang làm, chờ review, bị chặn, tạm dừng; Agent là claude, codex hoặc người):
>
> ```
> ## feat/content/42-tao-bai-viet
> - **Issue**: #42
> - **Agent**: codex
> - **Trạng thái**: đang làm
> - **Mục tiêu**: một câu, lấy từ issue
> - **Tiêu chí xong**: các tiêu chí nghiệm thu chính
> - **Đã xong**: những gì đã chạy được, kèm SHA nếu đã commit
> - **Còn lại**: việc tiếp theo, theo thứ tự
> - **Lệnh tiếp tục**: lệnh chạy được ngay để tiếp tục hoặc kiểm tra
> - **Cập nhật**: 2026-12-02 14:30 +07:00
> ```

## feat/identity/t11-google-2fa
- **Issue**: T11.9 và T11.11 trong `docs/tasks/readme.md`.
- **Agent**: codex
- **Trạng thái**: chờ review
- **Mục tiêu**: Thêm Google OIDC, liên kết có chứng minh sở hữu, TOTP và xác thực lại theo phiên.
- **Tiêu chí xong**: Cờ trường, email trùng, state/nonce, giới hạn quyền, mã khôi phục dùng một lần và hạn xác thực lại.
- **Đã xong**: Lõi OIDC, xác minh RS256 trong service-kit, TOTP, mã khôi phục, assurance theo phiên, migration và tuyến nội bộ. Thay đổi ở worktree trên `fbee743`. Turbo 14/14, kiến trúc, contracts và 5 ca PostgreSQL cục bộ đạt.
- **Còn lại**: Claude review. T11.12 nối runtime, cookie/callback, nguồn cờ trường và job dọn OIDC. T10.8 áp dụng assurance sau kiểm quyền theo không gian. Đề xuất `@simplewebauthn/server` và `@simplewebauthn/browser` nếu duyệt thêm passkey.
- **Lệnh tiếp tục**: `pnpm turbo run lint typecheck test build --filter=@ltt/identity --filter=@ltt/contracts --filter=@ltt/service-kit` và `pnpm --filter @ltt/identity test:integration` khi có Docker.
- **Cập nhật**: 2026-12-03 11:16 +07:00

## feat/gateway/t10-khung
- **Issue**: T10.1–T10.3 trong `docs/tasks/readme.md`, chưa có issue GitHub riêng.
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Khung gateway, ma trận bên gọi và token dịch vụ theo Plan 3 §4.2.
- **Tiêu chí xong**: Probe HTTP, ma trận sinh từ contracts, token Ed25519 sống 60 giây và xác minh theo tuyến với khóa NATS KV.
- **Đã xong**: T10.1 ở `34d7996`. T10.2 thêm registry và ma trận. T10.3 thêm ký/xác minh, đọc JWKS và quyền đọc chính xác khóa `keys/signing`. Hai task còn trong worktree. Smoke NATS 2.12.4 với cấu hình thật đạt.
- **Còn lại**: Commit riêng T10.2 và T10.3, gộp vào cùng PR T10.1 với nhánh nền `claude/project-thread-xito9a` tại `8257a98` theo phê duyệt của chủ dự án. Chạy bộ tích hợp và kiểm quyền NATS bằng Docker trên CI Linux. T10.6 sẽ dùng signer trong proxy.
- **Lệnh tiếp tục**: `npx -y pnpm@10.32.1 --filter @ltt/service-kit test:integration` và `node tools/check-nats.mjs` trên máy có Docker sau khi build.
- **Cập nhật**: 2026-12-02 23:42 +07:00

## feat/gateway/t10-ops
- **Issue**: T10.4 trong `docs/tasks/readme.md`.
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Cho gateway chạy trong Swarm và nhận `/api/*` từ Caddy.
- **Tiêu chí xong**: Image Node Trixie, render M/L, kiểm overlay, không publish cổng và probe staging.
- **Đã xong**: Image gateway, Swarm/Caddy, manifest theo digest, bootstrap và probe staging ở worktree. Render trực tiếp bốn cấu hình bằng Docker CLI đạt. Smoke Caddy/gateway qua loopback đạt.
- **Còn lại**: Commit, mở PR riêng với base `feat/gateway/t10-khung` tại `1aa6322`, chạy CI Linux và xác nhận thứ tự với T03 nếu đã chọn manifest P0.
- **Lệnh tiếp tục**: `node tools/check-stack.mjs --render` và `python3 -B -m unittest discover -s ops/deploy` trên CI Linux, sau đó workflow `release-staging`.
- **Cập nhật**: 2026-12-02 23:54 +07:00
