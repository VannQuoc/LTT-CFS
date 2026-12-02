---
name: write-task-spec
description: "Turns an approved plan section, RFC or owner request into GitHub issues that follow the project task template (context, scope, contracts, Given/When/Then behaviour, permissions, performance, acceptance tests, docs to read), sized to one use case and ordered by dependency. Use when planning work, splitting a feature into tasks or writing an issue for an implementer (viết issue, chia task, lập kế hoạch)."
---
<!-- agent-kit: bản sinh tự động từ .agents/skills/write-task-spec/SKILL.md. Sửa ở bản gốc rồi chạy: node tools/agent-kit/skills.mjs sync -->

# write-task-spec

Issue là hợp đồng giữa người giao và agent làm: agent khác model phải làm đúng chỉ với issue và kit, không cần hỏi lại.

## Các bước

1. Đọc nguồn: phần plan đã duyệt hoặc Feature RFC đã duyệt (skill `write-feature-rfc`), ADR liên quan, `docs/ai/DECISIONS.md`.
2. Chia việc (Plan 5 §4.7): một task = một use case, một endpoint, một màn hình hoặc một thay đổi hạ tầng; thường ≤ 400 dòng không tính file sinh; chỉ chạm một service hoặc package; không gộp refactor với tính năng.
3. Thay đổi chéo service đi theo thứ tự **hợp đồng trước**: (1) PR thêm DTO/sự kiện vào `packages/contracts` → (2) phía cung cấp → (3) phía sử dụng → (4) dọn phần cũ. Ghi phụ thuộc giữa các issue ("chờ #n").
4. Viết từng issue theo `references/issue-template.md`. Hành vi viết Given/When/Then, gồm cả lỗi và trường hợp biên lấy từ Plan 4 §14. Tiêu chí nghiệm thu là test cụ thể, kiểm chứng được.
5. Vùng nhạy cảm (Plan 6 §4.4: identity, phân quyền, ẩn danh, vị trí, moderation, settings, contracts, migration, ops, workflows) thì gắn nhãn `sensitive`: chủ dự án duyệt trước khi bắt đầu.
6. Ghi "Tài liệu cần đọc" đủ để agent không phải tìm: đường dẫn plan kèm mục, `AGENTS.md` của service, ADR.
7. Muốn chia vai spec-first (một agent viết test trước) thì ghi rõ trong issue và dùng skill `spec-first`.

## Kiểm tra trước khi đưa issue vào "Sẵn sàng"

- Có đủ mọi mục của mẫu; mục không áp dụng ghi "không".
- Phạm vi có "không làm" và "thư mục được sửa".
- Không có quyết định nào bị bỏ ngỏ cho agent tự đoán; còn thì hỏi chủ dự án (skill `owner-question`).
- Từ P0, mẫu chính thức ở `.github/ISSUE_TEMPLATE/task.yml`; `references/issue-template.md` phải khớp với nó.
