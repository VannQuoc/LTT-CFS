# ADR-0002 · Node.js và module native trên Linux

**Trạng thái:** Chờ kết quả CI.

Plan 5 P0 yêu cầu thử Node 26 trên Debian Bookworm/glibc trước khi chốt runtime. Workflow `ops` build và chạy `ops/images/native-smoke.dockerfile` trên GitHub Actions Linux x86-64. Các phụ thuộc thử nghiệm chỉ nằm trong image smoke.

| Thành phần thử | Phiên bản | Phép thử |
|---|---|---|
| Node.js / Debian | 26.4.0 / Bookworm slim | Runtime cùng nền với image service |
| uWebSockets.js | 20.72.0 | Mở listener và gọi HTTP |
| sharp | 0.34.5 | Sinh PNG và đọc metadata |
| argon2 | 0.44.0 | Băm và xác minh |
| ONNX Runtime | 1.23.2 | Chạy mô hình Identity với CPU |

## Kết quả

Chờ kết quả CI.

## Điều kiện chốt

Đính kèm URL lượt CI, nền tảng/phiên bản thực tế và lỗi nếu có. Đối chiếu phiên bản ổn định của Node, NestJS và Next.js trước khi chốt. Nếu một module chưa hỗ trợ Node 26, thử bản Node ổn định trước đó theo Plan 5 và cập nhật ADR bằng kết quả chạy.
