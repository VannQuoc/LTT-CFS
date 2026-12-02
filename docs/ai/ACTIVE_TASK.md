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

## claude/project-thread-xito9a
- **Issue**: P0 nửa hai (yêu cầu trực tiếp của chủ dự án), chưa có issue riêng. Commit: A `c7a87ab`, B `342cfc1`, C dở dang `88c476a`.
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Hoàn tất P0 nửa hai: image, stack, dựng VPS, phát hành có chữ ký, deploy agent, staging, quan sát, sao lưu, token thiết kế; deploy thật lên VPS.
- **Tiêu chí xong**: PR nửa hai CI xanh; stack P0 (sample, settings, PostgreSQL 18, NATS, Valkey, Caddy, cloudflared, Alloy) chạy trên VPS qua deploy agent; smoke test qua `ltt.vannquoc.xyz`; trace và cảnh báo về Grafana Cloud và Telegram.
- **Đã xong**: Bước A, B và bản dở C đã commit. Thay đổi T01 trong worktree chưa commit. Alloy 1.12.2 validate cả hai cấu hình, fixture OTLP và các kiểm tra cục bộ đạt theo WORKLOG. VPS đã vào tailnet (`100.64.172.30`, alias `ltt-vps-ts`), đã có năm bí mật ngoài. PostgreSQL chốt 18.
- **Còn lại**: Review và commit T01, chạy CI Linux. T02 đang ở nhánh khác. T03 xác nhận OTLP Grafana Cloud, Telegram và backup thật lên B2 trong lúc triển khai. Diễn tập và thuê VPS theo giờ đang tạm hoãn.
- **Lệnh tiếp tục**: `git diff --check`, review thay đổi T01 và chạy workflow `ops`; sau đó theo T03 trong `docs/tasks/readme.md`.
- **Cập nhật**: 2026-12-02 22:58 +07:00

