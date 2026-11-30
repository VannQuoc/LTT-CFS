# Plan 5 — Roadmap

> Trạng thái: BẢN NHÁP v0.1 · Phụ thuộc: Plan 1–4, áp dụng Plan 6 cho mọi task

## 1. Nguyên tắc

1. **Không bắt đầu giai đoạn sau khi giai đoạn trước chưa đạt tiêu chí hoàn thành.** Không có ngày cố định; tiến độ đo bằng tiêu chí, không bằng lịch.
2. **Nền móng trước, tính năng sau**: kiểm duyệt, phân quyền, nhật ký, sao lưu, giám sát phải có **trước** khi người dùng thật vào.
3. **Tính năng rủi ro cao làm sau cùng** (ghép đôi ẩn danh, vị trí bạn bè), khi công cụ kiểm duyệt và xác minh học sinh đã chạy ổn.
4. **Mỗi giai đoạn kết thúc bằng một bản chạy thật** cho nhóm thử nghiệm (5–10 người, rồi mở rộng dần).
5. **Task nhỏ, rõ, kiểm chứng được** — viết để AI agent làm một mình và người duyệt kiểm tra nhanh (mục 4).

## 2. Các giai đoạn

### P0 — Nền móng (không có tính năng cho người dùng cuối)
**Mục tiêu**: một bộ khung chạy được end-to-end trên VPS, có CI/CD, giám sát, sao lưu.

- Monorepo: `backend/`, `apps/web/`, `packages/`, `docs/`, `ops/`; quy ước code, `AGENTS.md`/`CLAUDE.md` cho agent (Plan 6 §2).
- Solution .NET với 3 host, BuildingBlocks, một module mẫu đầy đủ các tầng; test kiến trúc.
- Web app khung: router, design token, vài component nền, Storybook, client API sinh từ OpenAPI.
- CI đầy đủ các cổng chất lượng (Plan 6 §5).
- Chuẩn bị VPS: cài PostgreSQL, Garnet, IIS, cloudflared, Seq, self-hosted runner; script cài đặt có trong `ops/`.
- Deploy tự động bản "Hello" lên staging (cùng VPS, DB riêng, tên miền phụ) và production.
- Sao lưu + **một lần diễn tập khôi phục thành công**.
- Giám sát, cảnh báo về Telegram/email.
- Module `Tenancy` (1 trường), `Identity` (đăng ký email, đăng nhập, refresh token, phiên), `Access` (RBAC có phạm vi), `audit_log`.
- Tài liệu: ADR-0001…0007, runbook cơ bản.

**Tiêu chí hoàn thành**: đăng ký/đăng nhập chạy trên production qua Cloudflare; CI xanh; deploy blue-green không downtime đã thử; khôi phục từ backup đã thử; cảnh báo đã nhận được khi tắt thử một service.

### P1 — MVP: bài viết + confession + kiểm duyệt + tin trường
- `Accounts`: hồ sơ cá nhân, tài khoản tổ chức (trường, trang confession), quản trị viên tài khoản tổ chức.
- `Content`: bài viết (văn bản + ảnh), bình luận 2 cấp, reaction, feed (Trường mình / Đang theo dõi), ẩn/xoá bài.
- `Media`: upload trực tiếp lên R2, xử lý ảnh, xoá EXIF, quét NSFW.
- `Content.Confession`: gửi, lọc tự động, hàng đợi duyệt, đánh số `#CFS`, ẩn danh tách bảng mã hoá.
- `Moderation`: báo cáo, hàng đợi, xử phạt theo bậc, bộ lọc từ khoá, giao diện mod.
- `Social`: theo dõi, chặn, tắt tiếng.
- `Notifications`: trong app + Web Push.
- `Campus.News`: tài khoản trường đăng tin; crawler website trường.
- Trang pháp lý: Điều khoản, Chính sách quyền riêng tư, Quy tắc cộng đồng (tiếng Việt, dễ hiểu).
- Xuất/xoá dữ liệu cá nhân.

**Tiêu chí hoàn thành**: 5–10 người dùng thử dùng 2 tuần không có lỗi nghiêm trọng; mọi confession đi qua duyệt; mod xử lý được báo cáo; kiểm thử tải đạt mức 500 người online; kiểm tra bảo mật cơ bản (Plan 6 §7) đạt.

### P2 — Nhắn tin
- Chat 1-1, nhóm; đang gõ, đã xem, react, trả lời, thu hồi; gửi ảnh.
- Yêu cầu tin nhắn từ người lạ; cài đặt ai được nhắn.
- Đồng bộ khi mất kết nối; push khi có tin mới.
- **Streak** (theo quy tắc anh chốt).

**Tiêu chí**: độ trễ tin nhắn p95 ≤ 500 ms với 500 kết nối; không mất/trùng tin trong test mất mạng; báo cáo tin nhắn hoạt động.

### P3 — Story và nội dung tạm thời
- Story ảnh/video ngắn 24h, người xem, trả lời story qua tin nhắn, bạn thân.
- Bài viết tự xoá (hẹn giờ).
- Ảnh xem một lần trong chat.

**Tiêu chí**: nội dung hết hạn không còn truy cập được qua API (test tự động); file trên R2 bị xoá trong ≤ 10 phút sau hết hạn; worker xử lý video không làm p95 API vượt ngưỡng.

### P4 — Tiện ích học đường
- Thời khoá biểu: nhập Excel theo mẫu, file gốc + trình xem, nhập lưới tay, đóng góp + duyệt, "tiết tiếp theo".
- Giáo viên và đánh giá (ẩn danh/công khai, điểm theo tiêu chí, báo cáo).
- Quán ăn: bản đồ (MapLibre + PMTiles), đề xuất quán + duyệt, đánh giá, ảnh, lọc theo khoảng cách.
- **Xác minh học sinh** (mã mời lớp, lớp trưởng xác nhận, hoặc mod duyệt ảnh thẻ) — điều kiện tiên quyết cho P5, P6.
- Tài khoản lớp, khối, CLB đầy đủ.

**Tiêu chí**: ít nhất 1 khối có TKB đầy đủ; bản đồ tải ≤ 3 s trên 4G; quy trình xác minh học sinh có mod vận hành thử.

### Cổng an toàn trước P5/P6 (bắt buộc)
- Đã mở cho phần lớn học sinh trường và vận hành kiểm duyệt ổn định ≥ 4 tuần.
- Có ≥ 2 mod hoạt động, thời gian xử lý báo cáo trung bình ≤ 2 giờ trong giờ hoạt động.
- Đã rà soát pháp lý về dữ liệu vị trí và dữ liệu trẻ em (Plan 1 §6), có cơ chế đồng ý của phụ huynh nếu cần.

### P5 — Ghép đôi ẩn danh
- Hàng chờ, điều kiện ghép, chat ẩn danh, đồng ý hiện danh tính hai phía, kết thúc, phản hồi, cấm ghép.
- Chỉ cho `student_verified`, cùng trường, giới hạn chênh lệch tuổi, giới hạn số phiên/ngày.

**Tiêu chí**: test tự động chứng minh không có đường API nào lộ danh tính trước khi cả hai đồng ý; mod xem được hội thoại bị báo cáo; thử nghiệm kín với nhóm nhỏ trước khi mở rộng.

### P6 — Vị trí bạn bè (bản web)
- Đồng ý rõ ràng, chọn người xem, độ chính xác, chế độ ẩn, tự tắt; bản đồ bạn bè; chỉ cập nhật khi mở app.

**Tiêu chí**: không có bản ghi vị trí nào trong PostgreSQL hoặc log (test + rà soát); tắt chia sẻ có hiệu lực ngay lập tức.

### P7 — Mở rộng
- **Đa trường**: tạo trường mới qua giao diện admin, không gian chung, crawler theo trường, phân quyền liên trường, RLS.
- **App native** (React Native + Expo): đăng nhập, feed, chat, push gốc, vị trí chạy nền, phát hiện chụp màn hình.
- Theo số liệu đo được: nâng RAM, tách DB, nhiều bản Realtime, NATS (Plan 3 §8).

## 3. Sơ đồ phụ thuộc

```
P0 ─► P1 ─► P2 ─► P3
        │      └────────┐
        └─► P4 ─► [Cổng an toàn] ─► P5
                                └─► P6
P1..P6 ─► P7
```
P2 và P4 có thể làm song song sau P1 nếu có nhiều agent, vì ít chung module.

## 4. Cách chia task cho AI agent

### 4.1. Kích thước task
- Một task = **một use case / một màn hình / một thay đổi hạ tầng**, thường ≤ 400 dòng thay đổi (không tính file sinh tự động).
- Một task chỉ chạm **một module** (trừ task tích hợp có ghi rõ).
- Không gộp "refactor + tính năng" trong một task.

### 4.2. Mẫu task (lưu trong GitHub Issues, dùng template)

```markdown
## Bối cảnh
Vì sao cần, liên kết tới plan/ADR liên quan.

## Phạm vi
- Làm: …
- Không làm: …
- Module/thư mục được phép sửa: …

## Yêu cầu
- Hành vi mong đợi (kịch bản Given/When/Then)
- Quyền: ai được làm, ai không
- Trường hợp biên & lỗi: …
- An toàn/quyền riêng tư: dữ liệu nhạy cảm nào liên quan

## Tiêu chí nghiệm thu
- [ ] Test cụ thể phải có: …
- [ ] Endpoint/Màn hình: …
- [ ] Cập nhật OpenAPI / tài liệu: …

## Gợi ý kỹ thuật (không bắt buộc)
```

### 4.3. Thứ tự làm trong một tính năng
1. Mô hình dữ liệu + migration → 2. Use case + unit test → 3. Endpoint + integration test → 4. Sinh lại client API → 5. Component (Storybook) → 6. Màn hình + test → 7. E2E cho luồng chính → 8. Tài liệu.

### 4.4. Ví dụ phân rã: "Confession" (P1)
| # | Task | Module |
|---|---|---|
| 1 | Bảng `confession_submissions`, `anonymous_authorship` + mã hoá | Content |
| 2 | Use case gửi confession + validate + rate limit | Content |
| 3 | Bộ lọc tự động (từ khoá, SĐT, link) → risk score | Moderation |
| 4 | Hàng đợi duyệt: liệt kê, duyệt, từ chối, cấp số `#CFS` | Moderation + Content (qua sự kiện) |
| 5 | Thông báo kết quả cho người gửi | Notifications |
| 6 | Use case mở danh tính (senior_moderator, lý do, nhật ký) | Content + Moderation |
| 7 | Màn hình soạn confession | Web |
| 8 | Thẻ confession trong feed | Web |
| 9 | Màn hình hàng đợi mod | Web |
| 10 | E2E: gửi → duyệt → hiện trong feed, không lộ danh tính | E2E |

## 5. Quản lý tiến độ

- GitHub Projects: cột `Backlog → Sẵn sàng (đã đủ mô tả) → Đang làm → Review → Xong`.
- Task chỉ vào "Sẵn sàng" khi đủ mẫu §4.2.
- Mỗi giai đoạn có một milestone; đóng milestone khi đạt tiêu chí hoàn thành và anh xác nhận.
- Sau mỗi giai đoạn: buổi rà soát ngắn (cái gì tốt, cái gì cần sửa trong plan) → cập nhật plan, tăng phiên bản.

## 6. Việc ngay sau khi plan được duyệt
1. Ghi ADR-0001…0007 theo quyết định đã chốt.
2. Kiểm tra VPS: phiên bản Windows Server, RAM thật, ổ đĩa, có ảo hoá lồng không, có snapshot không.
3. Đăng ký tên miền, Cloudflare, R2.
4. Tạo bộ issue cho P0 theo mẫu §4.2.
