---
name: review-pr
description: "Reviews a pull request, branch or uncommitted diff read-only against the project checklist (correctness, permissions, anonymity and privacy, microservice boundaries, performance, security, architecture, UI, anti test-gaming), re-runs the checks and reports classified findings with file and line. Use when acting as the cross-model reviewer or self-reviewing before opening a PR (review PR, review chéo, soát diff)."
---
<!-- agent-kit: bản sinh tự động từ .agents/skills/review-pr/SKILL.md. Sửa ở bản gốc rồi chạy: node tools/agent-kit/skills.mjs sync -->

# review-pr

Reviewer là agent **khác model** với implementer (Plan 5 §4.1). Việc của reviewer là tìm lỗi và rủi ro, không viết lại PR theo ý mình.

## Các bước

1. **Cố định phạm vi:** ghi base và head (`git rev-parse <base> <head>`). Review trên checkout sạch tại đúng SHA head, không trên working tree đang có người sửa. Lệnh lấy diff:
   - PR: `git fetch origin pull/<n>/head:pr-<n>` rồi `git diff origin/main...pr-<n>`
   - Nhánh: `git diff origin/main...<nhánh>`; chưa commit: `git diff HEAD`
2. **Đọc ngữ cảnh:** mô tả PR, issue (tiêu chí nghiệm thu), `AGENTS.md` của thư mục bị sửa, `docs/ai/DECISIONS.md`, ADR liên quan.
3. **Chạy lại kiểm tra** mà PR khai báo (AGENTS.md mục 4 và 12); so kết quả với phần "Bằng chứng kiểm tra" của PR. Lệnh không chạy được thì ghi lý do.
4. **Soát theo `references/checklist.md`**: từng nhóm, ưu tiên phân quyền, ẩn danh, ranh giới service, chống lách test.
5. **Ghi nhận xét** theo `references/comment-format.md`: mỗi nhận xét có `file:dòng`, mức, lý do, cách sửa. Không đề xuất đảo ngược mục trong DECISIONS hay ADR trừ khi chỉ ra điều kiện "Đừng đảo ngược khi" đã không còn đúng.
6. **Kết luận:** "đạt" hoặc "cần sửa" (còn nhận xét mức bắt buộc sửa), kèm danh sách lệnh đã chạy và kết quả.
7. Tối đa 2 vòng trao đổi với implementer; chưa thống nhất thì viết tóm tắt hai quan điểm kèm đề xuất cho chủ dự án (skill `owner-question`).

## Chế độ

- Reviewer **chỉ đọc**: không sửa file, không commit, không push, không duyệt hay merge PR thay chủ dự án.
- Đăng nhận xét lên GitHub chỉ khi người dùng yêu cầu; nếu đăng thì kết thúc bằng chữ ký công cụ theo quy định của agent đang dùng.
