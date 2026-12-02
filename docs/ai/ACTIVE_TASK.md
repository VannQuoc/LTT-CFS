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
- **Issue**: yêu cầu P0 nửa hai, bước B và sửa review bước A, chưa có issue riêng. Bước A ở `c7a87ab`.
- **Agent**: codex
- **Trạng thái**: đang làm
- **Mục tiêu**: Đóng luật SSH công cộng dạng LIMIT và phát hành P0 theo manifest ký SSH, có Swarm staging và quay lui theo digest.
- **Tiêu chí xong**: Chữ ký hợp lệ, đúng schema và digest, RAM/DB đủ trước khi cập nhật từng app. Tác vụ dùng chung khoá, smoke lỗi quay lui. Staging thật từ chối tag không ký, digest bị ghi đè và schema lệch.
- **Đã xong**: Thay đổi trong worktree, chưa commit. Frozen install, Turbo 24/24 chạy lại không cache, test kiến trúc, ShellCheck, render M/L/staging M và 9 ca Python trên Windows đạt.
- **Còn lại**: Chạy `ops`, `release-images` trên main và `release-staging` trên GitHub. Xác nhận GHCR public, ruleset, ký SSH, flock và UFW qua Tailscale/VPS. Chốt PostgreSQL 18/19 trước dữ liệu thật. Bước C cần hook backup/restore cho bước 5 và 13 của bootstrap.
- **Lệnh tiếp tục**: `python3 -B -m unittest discover -s ops/deploy` và `bash ops/deploy/test-lock.sh` trên Linux. Xem `ops/runbooks/release.md` để dựng PR và nghiệm thu.
- **Cập nhật**: 2026-12-02 19:40 +07:00
