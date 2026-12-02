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
- **Issue**: yêu cầu P0 của chủ dự án, chưa có số issue
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Nối PostgreSQL thật cho P0 sau ba bước ở `d196586`, `41e1b8d`, `0d6b165`.
- **Tiêu chí xong**: Sample và settings dùng Drizzle/pg, pool theo env và role theo service; CI chạy xác minh outbox, idempotency, bỏ event cũ, đồng bộ settings trong 2 giây và quay lại có lịch sử.
- **Đã xong**: Adapter, hai suite PostgreSQL 18/NATS và bước CI nằm trong worktree. Fixture tạo hai database/role độc lập và kiểm tra từ chối kết nối chéo. Install, Turbo 24/24 không cache, cổng kiến trúc và kit đạt.
- **Còn lại**: Claude review và commit, xác minh hai suite trên CI có Docker. Hai suite đã được Vitest tìm thấy, Testcontainers thiếu container runtime trong sandbox. Cấp database, runtime role, role migration và timeout trên cụm triển khai theo Plan 4.
- **Lệnh tiếp tục**: `npx -y pnpm@10.32.1 turbo run build && npx -y pnpm@10.32.1 --filter @ltt/sample --filter @ltt/settings test:integration` trên máy có Docker.
- **Cập nhật**: 2026-12-02 17:15 +07:00
