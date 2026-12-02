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
- **Issue**: yêu cầu P0 nửa hai, bước A, chưa có issue riêng. PR #6 đã merge tại `1d9225d`.
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Dựng image, stack Swarm, hồ sơ M/L, bootstrap Linux/production và cổng CI cho bước A.
- **Tiêu chí xong**: Stack không publish cổng, SSH công cộng chỉ đóng sau khi xác minh phiên Tailscale, bootstrap ghi trạng thái và dùng quyền DB/NATS riêng, ADR native chờ kết quả CI.
- **Đã xong**: Triển khai trong worktree, chờ Claude commit. Frozen install, Turbo 24/24, test kiến trúc, kit, ShellCheck, render hai profile bằng Docker CLI, import hai gói pnpm deploy và thử JetStream/NKey với NATS Windows đều đạt.
- **Còn lại**: Claude commit/review, chạy workflow `ops` và ghi kết quả native. Cần hỏi chủ dự án chốt PostgreSQL 18/19 trước dữ liệu thật. Bước B cung cấp release đã xác minh, bước C cung cấp hook backup và restore để qua các bước 5 và 13.
- **Lệnh tiếp tục**: `node tools/check-stack.mjs --render` và `node tools/check-nats.mjs` trên runner có Docker. Xem `ops/runbooks/bootstrap.md` cho VPS.
- **Cập nhật**: 2026-12-02 19:16 +07:00
