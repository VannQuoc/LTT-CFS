# Mẫu Feature RFC

```markdown
# RFC NNNN: <tên tính năng>

- Trạng thái: nháp | chờ duyệt | đã duyệt | bỏ
- Người viết: <agent / người> · Ngày: YYYY-MM-DD · Issue: #n

## Vấn đề
<ai gặp vấn đề gì, bằng chứng (phản hồi học sinh, số liệu)>

## Phạm vi
- Có: …
- Không (để sau hoặc không làm): …

## Service sở hữu
<service nào sở hữu dữ liệu; module mới hay service mới (bảng dưới)>

| Câu hỏi | Module mới | Service mới |
|---|---|---|
| Dữ liệu có thuộc một service hiện có không? | Có | Không, cần DB riêng |
| Nhịp mở rộng/tải có khác hẳn phần còn lại? | Không | Có (ví dụ realtime, media) |
| Có ranh giới bảo mật riêng? | Không | Có |
| Chi phí vận hành thêm (RAM, kết nối DB, deploy) | Không đáng kể | Phải nằm trong ngân sách hồ sơ M |

## Dữ liệu
<bảng, cột, index, ai sở hữu; migration mở rộng → di chuyển dữ liệu theo lô → thu hẹp (Plan 4 §11)>

## Sự kiện
<tên `<service>.<thực thể>.<hành động>.v<n>`, schema, ai phát, ai nghe, idempotent thế nào>

## API
<endpoint, DTO trong packages/contracts, mã lỗi>

## Quyền và riêng tư
<cờ quyền, không gian; ẩn danh: trường nào không bao giờ lộ; dữ liệu nhạy cảm>

## Cấu hình
<khoá config (mặc định, khoảng hợp lệ), công tắc tính năng (cấp, giá trị an toàn khi lỗi), biến môi trường>

## UI
<màn hình, 4 trạng thái (đang tải, rỗng, lỗi, có dữ liệu), câu chữ, ảnh phác>

## Hiệu năng
<đường nóng, ngân sách p95, truy vấn, cache, ảnh hưởng RAM/kết nối DB theo hồ sơ M và L>

## Trường hợp biên và test
| Trường hợp | Hành vi mong đợi | Test |
|---|---|---|

## Triển khai theo giai đoạn
<thứ tự issue: contracts → cung cấp → sử dụng → dọn; công tắc release.* có người phụ trách và hạn gỡ>

## Câu hỏi mở
<mỗi câu theo mẫu owner-question>
```
