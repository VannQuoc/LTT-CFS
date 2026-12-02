# Định dạng nhận xét review

Mỗi nhận xét một mục:

```markdown
**[bắt buộc sửa | nên sửa | gợi ý]** `services/content/src/modules/posts/application/create-post.ts:42`
Vấn đề: <một câu, cụ thể: dữ liệu vào nào, kết quả sai gì>
Vì sao: <quy tắc hoặc rủi ro, trỏ tài liệu nếu có (Plan 6 §4.3, D-00x, ADR)>
Sửa: <cách sửa ngắn gọn hoặc đoạn code gợi ý>
```

- **bắt buộc sửa**: sai hành vi, lỗ hổng, lộ ẩn danh, phá ranh giới service, lách test, thiếu test cho hành vi mới. PR chưa được Ready khi còn mục này.
- **nên sửa**: khó bảo trì, thiếu trường hợp biên ít gặp, hiệu năng chưa tối ưu nhưng còn trong ngân sách.
- **gợi ý**: tuỳ implementer, không chặn.

Kết thúc review:

```markdown
## Kết luận: đạt | cần sửa
- Base: <sha> · Head: <sha>
- Đã chạy: `<lệnh>` → <kết quả>; …
- Không chạy được: <lệnh> vì <lý do>
- Tóm tắt: <n> bắt buộc sửa, <n> nên sửa, <n> gợi ý
```
