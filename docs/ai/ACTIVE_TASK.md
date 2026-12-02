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

## claude/project-thread-c65wjo
- **Issue**: chưa có (yêu cầu trực tiếp của chủ dự án: thêm skill frontend, caveman, chạy thử kit)
- **Agent**: claude
- **Trạng thái**: đang làm
- **Mục tiêu**: thêm plugin và skill frontend, caveman cho Claude theo luật kit; chạy thử một vòng quy trình kit trước P0
- **Tiêu chí xong**: Claude trên máy chủ dự án nạp được plugin và skill mới; một vòng handoff-start → việc nhỏ → review chéo bằng Codex → handoff-end chạy trọn
- **Đã xong**: chép 3 skill Vercel (ghim commit 5a37a63); bật plugin frontend-design và caveman (v5.1.0) trong `.claude/settings.json`; trình đọc frontmatter nhận chuỗi nhiều dòng; D-008
- **Còn lại**: mở PR; cài plugin và thử trên máy chủ dự án; Codex review; handoff-end
- **Lệnh tiếp tục**: `node tools/agent-kit/check.mjs && node --test "tools/agent-kit/test/*.test.mjs"`
- **Cập nhật**: 2026-12-02 15:56 +07:00
