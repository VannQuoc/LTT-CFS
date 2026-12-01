# Plan 5 — Roadmap và điều phối AI agent

> Trạng thái: BẢN NHÁP **v0.2** · Phụ thuộc: Plan 1–4, Plan 6, Plan 7
> Thay đổi so với v0.1: dồn sức cho **lõi** (core) trước, tính năng nâng cao phát hành dần theo phiên bản; thêm phần **điều phối AI agent** (Claude, Codex) chi tiết; bỏ cổng pháp lý; xác minh ảnh thẻ để sau.

## 1. Nguyên tắc

1. **Gốc vững trước**: P0–P2 là lõi (hạ tầng, tài khoản, nhóm/phân quyền, nội dung, feed, media, nhắn tin, realtime). Không làm tính năng nâng cao khi lõi chưa đạt tiêu chí.
2. **Tiến độ đo bằng tiêu chí, không bằng ngày.**
3. **Mỗi giai đoạn kết thúc bằng bản chạy thật** cho nhóm thử nghiệm.
4. **Tính năng nâng cao là "gói tính năng"** cắm vào điểm mở rộng của lõi (Plan 1 §5), phát hành sau feature flag, từng phiên bản một.
5. **Thiết kế giao diện được duyệt trước khi làm màn hình** (Plan 2 §4).

## 2. Các giai đoạn

### P0 — Nền móng
**Kết quả**: khung chạy end-to-end trên VPS, CI/CD, giám sát, sao lưu, bộ kit cho agent.

| Hạng mục | Nội dung |
|---|---|
| Agent kit | Đóng gói rule/skill/docs theo Plan 7 (bước đầu tiên, trước khi viết code nghiệp vụ) |
| Monorepo | pnpm + Turborepo, `packages/contracts`, `service-kit`, `db-kit`, `testing`, generators |
| Service mẫu | Một service "mẫu vàng" (golden template) đầy đủ: phân lớp, outbox, consumer, health, trace, test; generator sinh service mới từ mẫu này |
| Hạ tầng VPS | PostgreSQL, NATS, Garnet, Caddy, cloudflared, Seq, runner; script cài đặt trong `ops/` |
| CI/CD | Toàn bộ cổng chất lượng ở Plan 6; deploy staging + production, deploy lần lượt không downtime |
| Quan sát | Log, trace xuyên service, cảnh báo về Telegram/email |
| Sao lưu | Backup + WAL lên B2, **một lần diễn tập khôi phục thành công** |
| Thiết kế | Bảng tham chiếu, token, 2 phương án font, Storybook với component nền |

**Tiêu chí hoàn thành**: một request đi qua Cloudflare → Caddy → gateway → service mẫu → NATS → service khác, thấy trọn trace trong Seq; CI xanh; đã thử deploy không downtime và khôi phục từ backup; cảnh báo nhận được khi tắt thử một service; agent làm thử 3 task mẫu với kit và đạt yêu cầu review.

### P1 — Lõi xã hội
| Service | Nội dung |
|---|---|
| `identity` | Email + mật khẩu, Google, OTP email (bật/tắt), refresh token xoay vòng, phiên/thiết bị |
| `community` | Hồ sơ, loại tài khoản + năng lực, nhóm (trường/khối/lớp/CLB), không gian, chính sách tham gia, **role/tag/huy hiệu/ghi đè quyền**, theo dõi/bạn bè/chặn |
| `content` | Bài viết, bình luận 2 cấp, cảm xúc, confession (đăng ngay + tách danh tính), feed (fan-out khi đọc + audience keys), số đếm gộp ghi |
| `media` | Upload trực tiếp R2, xử lý ảnh, xoá EXIF, quét ảnh nhạy cảm, StoragePool |
| `notification` | Trong app, Web Push, email |
| `moderation` | Báo cáo, hàng đợi, xử lý theo bậc, nhật ký kiểm toán |
| `gateway` | Định tuyến, gộp dữ liệu, rate limit, kiểm tra quyền từ cache |
| `web` | Design system v1 đã duyệt; màn hình tài khoản, feed, bài viết, confession, nhóm, hồ sơ, thông báo, mod |

**Tiêu chí**: 5–10 người dùng thử 2 tuần không lỗi nghiêm trọng; bộ test phân quyền (ma trận role × quyền × không gian) đạt 100%; k6 đạt ngân sách với 500 người dùng ảo; RAM toàn hệ thống < 85%.

### P2 — Nhắn tin và realtime
`messaging` (1-1, nhóm, seq, đã nhận/đã xem gộp ghi, thu hồi, ảnh), `realtime` (uWebSockets.js, đăng ký presence theo màn hình, đang gõ, đồng bộ `pts`), push khi offline, yêu cầu tin nhắn từ người lạ.

**Tiêu chí**: tin nhắn p95 ≤ 300 ms với 500 kết nối; test mất mạng/đổi mạng không mất, không trùng tin; RAM `realtime` ≤ 10 KB/kết nối; presence không tạo bão sự kiện (đo số gói/giây khi 500 người online).

### P3 — Story và nội dung tạm thời
Story 24 giờ (ảnh/video ngắn, người xem, bạn thân), bài tự xoá, ảnh xem một lần.

**Tiêu chí**: nội dung hết hạn không lấy được qua bất kỳ API/URL nào (test tự động); file bị xoá ≤ 10 phút sau hạn; xử lý video không đẩy p95 API vượt ngân sách.

### P4 — Tiện ích học đường
`campus`: tin trường (tài khoản trường + crawler), thời khoá biểu (Excel theo mẫu, file gốc, nhập lưới, đóng góp + duyệt), đánh giá giáo viên (ẩn danh/công khai), quán ăn + bản đồ.

**Tiêu chí**: crawler chạy ổn 2 tuần; ít nhất một khối có TKB đầy đủ; bản đồ tải ≤ 3 s trên 4G.

### P5+ — Gói tính năng nâng cao (phát hành dần)
Mỗi gói đi qua quy trình **Feature RFC** (§4.2) và feature flag:
- Streak tin nhắn (nghe sự kiện `messaging.message.sent.v1`)
- Ghép đôi ẩn danh + hiện danh tính khi cả hai đồng ý (`match`)
- Vị trí bạn bè bản web (`location`)
- Xác minh học sinh (ảnh thẻ/mã mời lớp)
- Bình chọn, sự kiện CLB, …
- Đa trường đầy đủ, app native React Native, các bước scale ở Plan 3 §8 khi số đo yêu cầu

## 3. Sơ đồ phụ thuộc

```
P0 ─► P1 ─► P2 ─► P3
        └─► P4          (P4 có thể song song với P2/P3 vì khác service)
P1..P4 ─► P5+ (từng gói độc lập)
```

## 4. Điều phối AI agent

### 4.1. Vai trò

| Vai trò | Ai | Việc |
|---|---|---|
| **Chủ dự án** | Anh | Duyệt plan, RFC, thiết kế; review cuối và merge; quyết định khi agent dừng lại hỏi |
| **Planner** | Claude | Biến plan/RFC thành issue theo mẫu, xác định phụ thuộc và thứ tự, gắn đúng tài liệu cần đọc |
| **Implementer** | Claude Code hoặc Codex | Làm đúng một issue trên một nhánh riêng, tự kiểm tra theo Plan 6 §3 |
| **Reviewer** | **Agent còn lại** (Claude viết thì Codex review và ngược lại) | Review theo checklist, chạy lại test, tìm lỗi mà người viết bỏ sót |
| **QA** | Claude hoặc Codex | Viết/duy trì E2E, kiểm thử tải, kiểm tra hồi quy trước mỗi lần phát hành |

Review chéo giữa hai model khác nhau giúp bắt được những lỗi mà một model hay lặp lại.

### 4.2. Các loại tài liệu điều khiển công việc

| Tài liệu | Khi nào | Ai duyệt |
|---|---|---|
| **Plan** (bộ này) | Định hướng tổng thể | Anh + Claude |
| **ADR** | Mỗi quyết định kiến trúc | Anh |
| **Feature RFC** | Mỗi tính năng/gói tính năng mới: vấn đề, phạm vi, service sở hữu, dữ liệu, sự kiện, quyền, UI, rủi ro hiệu năng, kế hoạch test | Anh |
| **Issue (task)** | Một đơn vị việc cho agent | Planner tạo, anh có thể chỉnh |

### 4.3. Kích thước và mẫu task
- Một task = **một use case, một endpoint, một màn hình, hoặc một thay đổi hạ tầng**; thường ≤ 400 dòng thay đổi (không tính file sinh tự động).
- Một task chỉ chạm **một service** (hoặc một package). Thay đổi chéo service tách thành nhiều task theo thứ tự §4.4.
- Không gộp refactor với tính năng.

Mẫu issue (`.github/ISSUE_TEMPLATE/task.yml`):
```markdown
## Bối cảnh            — vì sao, link plan/RFC/ADR
## Phạm vi             — làm gì / KHÔNG làm gì / thư mục được phép sửa
## Hợp đồng            — DTO, sự kiện, mã lỗi liên quan (đường dẫn trong packages/contracts)
## Hành vi             — kịch bản Given/When/Then, kể cả lỗi và trường hợp biên
## Quyền               — cờ quyền cần, ai được/không được
## Hiệu năng           — ngân sách p95, truy vấn dự kiến, index cần
## Tiêu chí nghiệm thu — danh sách test bắt buộc, ảnh chụp (nếu UI)
## Tài liệu cần đọc    — đường dẫn cụ thể
```

### 4.4. Thứ tự cho thay đổi chéo service ("hợp đồng trước")
1. PR hợp đồng: thêm DTO/sự kiện mới vào `packages/contracts` (chỉ thêm, tương thích ngược).
2. PR phía cung cấp: service phát sự kiện/cung cấp API.
3. PR phía sử dụng: service nghe sự kiện/gọi API.
4. PR dọn dẹp: gỡ phần cũ (nếu có) khi mọi bên đã chuyển.

### 4.5. Làm song song không xung đột
- Mỗi agent làm trên **git worktree/nhánh riêng**: `feat/<service>/<số-issue>-<tên-ngắn>`.
- Tại một thời điểm, **một service chỉ có một task đang sửa cùng một module**; issue được gán (assignee) đóng vai trò "khoá".
- `packages/contracts` và `service-kit` là vùng chung: chỉ một PR mở cùng lúc, ưu tiên merge trước.
- File sinh tự động (client API, OpenAPI) không sửa tay; xung đột thì sinh lại.

### 4.6. Khi nào agent phải dừng lại và hỏi
- Yêu cầu mơ hồ hoặc mâu thuẫn với plan/ADR.
- Cần sửa ngoài thư mục được phép.
- Muốn thêm thư viện mới, đổi hợp đồng theo kiểu phá vỡ, đổi schema bảng đang có dữ liệu.
- Test chỉ có thể xanh bằng cách nới lỏng/xoá test.
- Phát hiện lỗ hổng bảo mật hoặc rò rỉ dữ liệu ẩn danh.

### 4.7. Vòng đời một task
```
Issue "Sẵn sàng" → agent nhận → nhánh/worktree → code + test → tự kiểm tra (Plan 6 §3)
→ PR draft → CI xanh → Ready → review chéo (agent kia) → sửa → anh review → merge (squash)
→ deploy staging tự động → kiểm tra → gom vào bản phát hành
```

## 5. Quản lý tiến độ
- GitHub Projects: `Backlog → Sẵn sàng → Đang làm → Review → Xong`. Issue chỉ vào "Sẵn sàng" khi điền đủ mẫu.
- Mỗi giai đoạn một milestone; đóng khi đạt tiêu chí và anh xác nhận.
- Cuối mỗi giai đoạn: rà soát ngắn → cập nhật plan/kit (Plan 7 §6), tăng phiên bản.
- Phiên bản phát hành theo SemVer, có changelog sinh từ Conventional Commits.

## 6. Việc ngay sau khi plan được duyệt
1. Ghi ADR-0001…0010.
2. Đóng gói **agent kit** (Plan 7) và chạy thử với 3 task mẫu.
3. Kiểm tra VPS: phiên bản Windows Server, ổ đĩa, snapshot.
4. Đăng ký tên miền, cấu hình Cloudflare, tạo bucket R2 và B2.
5. Planner tạo bộ issue cho P0.
