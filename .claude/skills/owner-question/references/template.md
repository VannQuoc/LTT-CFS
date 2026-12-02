# Mẫu câu hỏi cho chủ dự án

```markdown
**Cần anh chọn:** <câu hỏi, bắt đầu bằng động từ, khoảng 12 từ>

**Bối cảnh:** <2–3 câu: đang làm gì, vướng ở đâu, trích plan/ADR liên quan>

| Phương án | Hệ quả |
|---|---|
| A. <tên ngắn> (đề xuất) | <một câu: người dùng thấy gì, chi phí, rủi ro> |
| B. <tên ngắn> | <một câu> |

**Đề xuất:** A, vì <một câu>.
**Đang bị chặn:** <việc gì chờ câu trả lời>; trong lúc chờ em làm <việc không bị chặn>.
```

## Ví dụ

```markdown
**Cần anh chọn:** Cho phép thêm thư viện sanitize-html vào service content không?

**Bối cảnh:** Issue #57 cho phép định dạng đậm, nghiêng trong bài viết. Plan 3 §4 yêu cầu lọc HTML ở biên;
danh sách thư viện được phép chưa có thư viện lọc HTML.

| Phương án | Hệ quả |
|---|---|
| A. Thêm sanitize-html (đề xuất) | Lọc HTML đúng chuẩn, được bảo trì, thêm khoảng 300 KB vào image content |
| B. Chỉ cho Markdown, tự render | Không thêm thư viện, nhưng phải tự viết và tự test bộ render, dễ sót lỗ hổng XSS |

**Đề xuất:** A, vì tự viết bộ lọc HTML là nguồn lỗ hổng phổ biến.
**Đang bị chặn:** phần render nội dung; trong lúc chờ em viết test cho phần lưu bài.
```
