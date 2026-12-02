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

## claude/project-thread-xito9a
- **Issue**: P0 nửa hai (yêu cầu trực tiếp của chủ dự án), chưa có issue riêng. Commit: A `c7a87ab`, B `342cfc1`, C dở dang `88c476a`.
- **Agent**: claude
- **Trạng thái**: đang làm
- **Mục tiêu**: Hoàn tất P0 nửa hai: image, stack, dựng VPS, phát hành có chữ ký, deploy agent, staging, quan sát, sao lưu, token thiết kế; deploy thật lên VPS.
- **Tiêu chí xong**: PR nửa hai CI xanh; stack P0 (sample, settings, PostgreSQL 18, NATS, Valkey, Caddy, cloudflared, Alloy) chạy trên VPS qua deploy agent; smoke test qua `ltt.vannquoc.xyz`; trace và cảnh báo về Grafana Cloud và Telegram.
- **Đã xong**: Bước A, B, C (dở) đã commit. VPS vào tailnet (`100.64.172.30`, alias `ltt-vps-ts`). Chủ dự án đã nạp `tunnel_token`, `b2_key_id`, `b2_application_key`, `grafana_otlp_auth`, `telegram_bot_token` vào `/etc/ltt/bootstrap-secrets/`. PostgreSQL chốt 18.
- **Còn lại**: Hàng đợi `docs/tasks/readme.md`: T01 (soát nốt bước C), T02 (token thiết kế + Storybook), T03 (deploy thật). Theo chủ dự án (02/12/2026): **tạm hoãn diễn tập sao lưu và thuê VPS theo giờ**, giữ code và runbook; làm tiếp P1 → P3 theo hàng đợi.
- **Lệnh tiếp tục**: đọc `docs/tasks/readme.md`, chạy task đầu tiên chưa xong.
- **Cập nhật**: 2026-12-02 20:50 +07:00
