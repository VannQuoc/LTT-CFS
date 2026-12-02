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
- **Mục tiêu**: P0 nửa 1, bước 1/3, monorepo và bốn package nền.
- **Tiêu chí xong**: lockfile cài được, lint/typecheck/test/build và kiểm tra kit đạt.
- **Đã xong**: monorepo và bốn package nền trong worktree. Frozen install đạt, Turbo 16/16 tác vụ với 33 test, contracts:check 10/10, kiểm tra kit đạt. Chưa commit.
- **Còn lại**: chạy lại test kit ở môi trường cho phép Node tạo tiến trình con, rồi commit `feat(p0): dựng monorepo và các package nền`. Sandbox hiện chặn cả tiến trình con dùng pipe và Git ghi index trong metadata ngoài worktree. Review tập trung vào đổi snapshot/watch và giá trị an toàn trước khi làm bước 2.
- **Lệnh tiếp tục**: `node --test "tools/agent-kit/test/*.test.mjs"`
- **Cập nhật**: 2026-12-02 16:32 +07:00
