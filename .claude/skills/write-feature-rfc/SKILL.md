---
name: write-feature-rfc
description: "Drafts a Feature RFC for a new feature or feature pack covering problem, scope, owning service, data, events, permissions, UI, performance, tests and edge cases, including the decision whether it is a new module or a new service. Use when the owner proposes a feature that is not yet in the approved plan or an existing plan section is too coarse to split into issues (đề xuất tính năng, viết RFC, tính năng mới)."
---
<!-- agent-kit: bản sinh tự động từ .agents/skills/write-feature-rfc/SKILL.md. Sửa ở bản gốc rồi chạy: node tools/agent-kit/skills.mjs sync -->

# write-feature-rfc

Feature RFC là bước bắt buộc trước khi chia issue cho một tính năng mới (Plan 5 §4.4): điều phối viết, chủ dự án duyệt.

## Các bước

1. Đọc plan liên quan (Plan 1 nguyên tắc mở rộng tính năng, Plan 3, Plan 4), ADR, `docs/ai/DECISIONS.md`. Tính năng đã có trong plan thì chỉ cần chia issue (skill `write-task-spec`).
2. Viết RFC theo `references/rfc-template.md`, lưu ở `docs/rfc/NNNN-<short-english-name>.md` (từ P0; trước đó để trong issue nhãn `rfc`).
3. Quyết định **module mới hay service mới** theo bảng trong mẫu. Mặc định là module trong service sở hữu dữ liệu; service mới chỉ khi có lý do ghi rõ (dữ liệu riêng, nhịp mở rộng riêng, ranh giới bảo mật).
4. Phần dữ liệu, sự kiện, quyền phải cụ thể tới tên bảng, tên sự kiện `<service>.<thực thể>.<hành động>.v<n>`, cờ quyền.
5. Liệt kê trường hợp biên và cách test; liệt kê khoá config, công tắc tính năng mới (không hardcode tham số vận hành, Plan 3 §13).
6. Ước lượng ảnh hưởng tới ngân sách RAM, kết nối DB theo hồ sơ máy (Plan 1 §4.4, `ops/budgets/` từ P0). Không đề xuất cách cài đặt khác nhau theo hồ sơ máy.
7. Câu hỏi còn mở ghi cuối RFC, đưa chủ dự án theo skill `owner-question`.

## Lỗi hay gặp

- Đề xuất service mới cho mọi tính năng; microservices ở đây là "thô" (ADR-0001).
- Quên quyền và ẩn danh: mọi tính năng có nội dung người dùng đều phải nói rõ ai thấy gì, có lộ người đăng ẩn danh không.
- Chỉ viết đường vui, không có lỗi và trường hợp biên.
