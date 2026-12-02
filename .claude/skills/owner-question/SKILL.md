---
name: owner-question
description: "Writes a decision request for the project owner with short context, 2-4 options, a recommendation and the consequence of each, then moves the agent to unblocked work. Use when a task is blocked on an owner decision, conflicts with the plan or an ADR, needs a new library, a breaking contract or schema change, or a change to a rule in the kit (cần anh quyết định, hỏi chủ dự án, hàng đợi quyết định)."
---
<!-- agent-kit: bản sinh tự động từ .agents/skills/owner-question/SKILL.md. Sửa ở bản gốc rồi chạy: node tools/agent-kit/skills.mjs sync -->

# owner-question

Chủ dự án là điểm nghẽn có chủ đích (Plan 5 §4.3): câu hỏi phải gom, ngắn, đọc trong một phút và chọn được ngay.

## Khi nào bắt buộc hỏi

Theo Plan 5 §4.10 và §4.5: yêu cầu mơ hồ hoặc mâu thuẫn plan/ADR; sửa ngoài thư mục được phép; thêm thư viện; đổi hợp đồng kiểu phá vỡ; đổi schema bảng có dữ liệu; test chỉ xanh khi nới hay xoá test; đổi ADR hay quy tắc trong kit; đảo ngược một mục trong `docs/ai/DECISIONS.md`; lỗ hổng bảo mật, rò danh tính ẩn danh, lộ dữ liệu (báo ngay, không chờ gom).

## Các bước

1. Kiểm tra câu trả lời đã có chưa: `docs/plan/`, ADR, `docs/ai/DECISIONS.md`, issue nhãn `needs-owner` đã đóng. Có rồi thì làm theo, không hỏi lại.
2. Viết câu hỏi theo `references/template.md`: bối cảnh 2–3 câu, 2–4 phương án, mỗi phương án một câu hệ quả, một đề xuất có lý do, việc gì bị chặn.
3. Đặt câu hỏi đúng kênh (Plan 5 §4.2): issue nhãn `needs-owner` (hoặc bình luận trong issue đang làm). Đang trong phiên trò chuyện với chủ dự án thì hỏi trực tiếp, vẫn theo mẫu.
4. Ghi vào mục ACTIVE_TASK của nhánh: Trạng thái `bị chặn` nếu cả task bị chặn, Còn lại ghi câu hỏi đang chờ.
5. Chuyển sang phần việc không bị chặn (test, tài liệu, phần khác của task). Không đoán thay chủ dự án ở những việc trong Plan 5 §4.5.
6. Có câu trả lời: ghi kết quả vào issue; là quy tắc chung thì thêm vào DECISIONS hoặc đề xuất cập nhật kit.

## Lỗi hay gặp

- Hỏi lẻ tẻ nhiều câu liên tiếp thay vì gom một lần.
- Không có đề xuất, đẩy toàn bộ việc nghĩ sang chủ dự án.
- Phương án dùng thuật ngữ code mà chủ dự án không cần biết; viết theo hệ quả với người dùng, chi phí, rủi ro.
