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
- **Trạng thái**: bị chặn
- **Mục tiêu**: P0 nửa 1, bước 2/3, mẫu vàng, API settings, transport NATS KV và generator.
- **Tiêu chí xong**: bootstrap chạy với driver PostgreSQL đã duyệt, test NATS/PostgreSQL/Valkey đạt, đổi khoá tới client trong 2 giây và quay lại tạo version mới, generator sinh service có typecheck/test đạt.
- **Đã xong**: bước 1 ở `d196586`. Worktree có transport NATS KV `cfg`/`feat`, giá trị an toàn theo registry, bootstrap và trace, mã API settings và mẫu vàng nhận `DatabaseFactory`, migration SQL, kịch bản test tích hợp và generator. Frozen install, Turbo 24/24, kiểm tra kit, sinh mẫu env và test generator đạt. Git từ chối tạo `index.lock`.
- **Còn lại**: chủ dự án duyệt PostgreSQL driver. Nối `DatabaseFactory` cho hai điểm vào, gắn `outboxIntegration` và `settingsIntegration` vào test runner, rồi chạy test tích hợp trên máy có Docker. Test NATS đã khởi chạy nhưng Testcontainers không tìm thấy runtime trong sandbox.
- **Lệnh tiếp tục**: `npx -y pnpm@10.32.1 --filter @ltt/service-kit test:integration` trên máy có Docker.
- **Cập nhật**: 2026-12-02 16:59 +07:00
