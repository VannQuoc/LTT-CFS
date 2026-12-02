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

## feat/gateway/t10-xac-thuc
- **Issue**: T10.5–T10.6 trong `docs/tasks/readme.md`.
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Xác thực phiên ở Gateway rồi chuyển tiếp HTTP theo contracts.
- **Tiêu chí xong**: Kiểm JWKS, thu hồi và tra dự phòng, tuyến khai báo, token đúng đích, IP từ Tunnel và cookie refresh.
- **Đã xong**: T10.5–T10.6 trong worktree trên nền `a3e7332`. Turbo ngoài web đạt 36/36. Ba ca tích hợp đạt với NATS 2.12.4 cục bộ.
- **Còn lại**: Review chéo và commit. Chốt phiên đấu nối T10.4, cấu hình đường vào Tunnel và cấp durable riêng mỗi tiến trình đồng thời. T11.12 nối HTTP/outbox Identity rồi kiểm thử staging theo `docs/architecture/gateway-auth.md`.
- **Lệnh tiếp tục**: `npx -y pnpm@10.32.1 turbo run build typecheck lint test --filter=@ltt/gateway`, rồi `npx -y pnpm@10.32.1 --filter @ltt/service-kit test:integration` trên máy có Docker.
- **Cập nhật**: 2026-12-03 01:04 +07:00

## feat/identity/t11-phien
- **Issue**: T11.6–T11.7 trong `docs/tasks/readme.md`, chưa có issue GitHub riêng.
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Liệt kê và thu hồi phiên của mình, cấp nguồn khóa công khai và trạng thái thu hồi cho Gateway.
- **Tiêu chí xong**: Kiểm chủ sở hữu và bên gọi, phân trang, lặp an toàn, outbox nguyên tử, giữ khóa cũ đủ hạn và nạp lại thu hồi sau gián đoạn.
- **Đã xong**: T11.4–T11.5 ở `8974fa8`. T11.6–T11.7 nằm trong worktree. PostgreSQL 18.4 cục bộ đạt 11 ca phiên, NATS 2.12.4 cục bộ đạt 2 ca xoay khóa và đọc bù.
- **Còn lại**: Review chéo và chạy Testcontainers trên CI. T10.5 đấu nối verifier, snapshot, consumer bền và dự phòng tra Identity khi trễ. T11.12 đăng ký các handler HTTP, quyền NATS và outbox runtime; nối Origin, hạn cookie, khóa AES dùng chung, lịch dọn và gửi mail chống trùng theo mã họ phiên.
- **Lệnh tiếp tục**: Sau build, chạy `npx -y pnpm@10.32.1 --filter @ltt/identity --filter @ltt/service-kit test:integration` trên máy có Docker.
- **Cập nhật**: 2026-12-03 00:48 +07:00

## feat/identity/t11-loi
- **Issue**: T11.1–T11.3 trong `docs/tasks/readme.md`, chưa có issue GitHub riêng.
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Gộp lõi thông tin xác thực, hợp đồng Identity và chống dò mật khẩu vào cùng PR trên `feat/gateway/t10-khung` tại `1aa6322`.
- **Tiêu chí xong**: Cùng HTTP 202 cho đăng ký mới và email trùng, ma trận tuyến khớp, bộ đếm đồng thời đúng, chặn trước khi băm và từ chối an toàn khi lỗi.
- **Đã xong**: T11.1 ở `ae6b47d`. T11.2–T11.3 đã triển khai trong worktree. Turbo backend đạt 36/36. Hai bài tích hợp chạy với PostgreSQL 18.4 cục bộ đạt.
- **Còn lại**: Review chéo và commit hai phần riêng vào cùng PR T11.1. Xác nhận Testcontainers và build web mới trên CI. T11.12 đấu nối HTTP, nguồn IP tin cậy, registry, khóa HMAC, bí mật Turnstile và tác vụ dọn hết hạn.
- **Lệnh tiếp tục**: `npx -y pnpm@10.32.1 --filter @ltt/identity test:integration` sau build và trên máy có Docker.
- **Cập nhật**: 2026-12-03 00:21 +07:00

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
