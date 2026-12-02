---
name: spec-first
description: "Splits a task between two agents test-first. Agent A writes the spec and failing tests that fail for the right reason and records the spec commit, then agent B implements until those tests pass without changing them, verified by a script against the spec commit. Use when a task benefits from separating who writes tests from who writes code, or when told to take over a spec-first handoff (viết test trước, spec-first, test-first, chia vai viết test)."
---
<!-- agent-kit: bản sinh tự động từ .agents/skills/spec-first/SKILL.md. Sửa ở bản gốc rồi chạy: node tools/agent-kit/skills.mjs sync -->

# spec-first

Mục đích: agent viết code không thể "lách" bằng cách sửa test cho khớp code sai.

## Vai A: viết spec và test

1. Đọc issue; nếu chưa đủ Given/When/Then thì bổ sung vào issue trước (skill `write-task-spec`).
2. Viết test cho từng tiêu chí nghiệm thu, gồm lỗi và trường hợp biên. Không viết code sản phẩm ngoài phần khung tối thiểu để test biên dịch được (interface, kiểu dữ liệu, hàm ném "chưa làm").
3. Chạy test và xác nhận **fail đúng lý do** (thiếu hành vi), không fail vì lỗi cú pháp, import sai, thiếu fixture. Ghi output tóm tắt.
4. Commit riêng: `test(<phạm vi>): spec cho #<issue>`. Ghi SHA vào mục ACTIVE_TASK của nhánh: `Spec SHA: <sha>` trong dòng Đã xong, và danh sách file test.
5. Chạy `handoff-end`, ghi rõ "Vai B: làm cho test trong commit <sha> xanh, không sửa file test".

## Vai B: viết code

1. Chạy `handoff-start`; lấy Spec SHA trong ACTIVE_TASK.
2. Viết code cho tới khi toàn bộ test của spec xanh. Được thêm test mới; **không** sửa, xoá, `.skip` test trong commit spec.
3. Trước khi mở PR, kiểm tra:

   ```
   node .agents/skills/spec-first/scripts/verify-tests-unchanged.mjs <spec-sha>
   ```

   Script so mọi file test do commit spec thêm hoặc sửa với HEAD; khác là báo lỗi. Test trong spec sai thật thì dừng, hỏi chủ dự án hoặc vai A (skill `owner-question`), không tự sửa.
4. Ghi trong PR: Spec SHA, kết quả script, lệnh test và kết quả.

## Lưu ý

- Review chéo vẫn bắt buộc (skill `cross-review`); reviewer kiểm tra test có thật sự kiểm chứng tiêu chí, không chỉ kiểm tra code.
- Từ P0, CI so test với Spec SHA ghi trong PR (Plan 7 §7); thay đổi test trong spec cần chủ dự án duyệt.
