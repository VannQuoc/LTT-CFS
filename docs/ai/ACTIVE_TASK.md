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
- **Mục tiêu**: P0 nửa 1, bước 3/3, cổng kiến trúc và CI PR.
- **Tiêu chí xong**: cổng kiến trúc chặn import sai lớp, phụ thuộc chéo service, đọc env sai chỗ và tắt/chạy riêng test. Workflow chạy cổng sản phẩm và agent-kit, CodeQL JS/TS và tích hợp NATS. Bước PostgreSQL chờ duyệt driver.
- **Đã xong**: bước 1 và 2 ở `d196586`, `41e1b8d`. Bước 3 nằm trong worktree để Claude commit. Frozen install, Turbo 24/24 với cache tắt, kiến trúc, contracts, generator, kiểm tra kit và phân tích YAML đạt.
- **Còn lại**: Claude review và commit, xác minh CI trên GitHub và chủ dự án đối chiếu thiết lập repo theo runbook. NATS cần Docker, bộ test kit đầy đủ cần quyền chạy tiến trình con. Sau khi chủ dự án duyệt driver PostgreSQL, nối hai điểm vào với `DatabaseFactory`, đăng ký `outboxIntegration` và `settingsIntegration` rồi bật bước PostgreSQL trong CI.
- **Lệnh tiếp tục**: `npx -y pnpm@10.32.1 turbo run build && npx -y pnpm@10.32.1 --filter @ltt/service-kit test:integration` trên máy có Docker.
- **Cập nhật**: 2026-12-02 17:07 +07:00
