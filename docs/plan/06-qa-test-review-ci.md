# Plan 6 — QA: tự test, tự kiểm tra, code review, CI

> Trạng thái: BẢN NHÁP v0.1 · Áp dụng cho **mọi** thay đổi, do người hay AI agent viết.

## 1. Nguyên tắc

1. **Không có thay đổi nào vào `main` mà không qua CI xanh và review.**
2. **Test là một phần của tính năng**, không phải việc làm sau. Task chưa có test = chưa xong.
3. **Agent phải tự chứng minh code chạy đúng** (chạy test, chạy app, ghi lại bằng chứng) trước khi xin review.
4. **Tự động hoá mọi thứ máy kiểm tra được** (định dạng, kiểu, kiến trúc, bảo mật cơ bản) để người duyệt tập trung vào logic, an toàn và thiết kế.
5. **An toàn cho trẻ vị thành niên và quyền riêng tư là tiêu chí review bắt buộc**, ngang với tính đúng đắn.

## 2. Hướng dẫn cho AI agent (`AGENTS.md` / `CLAUDE.md` ở gốc repo)

Nội dung tối thiểu:
- Bản đồ repo, cách chạy dev (`backend`, `web`, DB), lệnh test/lint.
- Quy tắc kiến trúc (Plan 1 §3.3) và quy ước đặt tên.
- "Không được làm": sửa file sinh tự động bằng tay; tắt/bỏ qua test để CI xanh; truy cập bảng của module khác; ghi nội dung tin nhắn/vị trí/token vào log; thêm thư viện mới mà không ghi lý do; commit bí mật.
- Quy trình tự kiểm tra (§3) và mẫu mô tả PR (§4.2).

## 3. Quy trình tự kiểm tra của agent (trước khi mở PR)

```
1. Đọc lại task: liệt kê tiêu chí nghiệm thu, đánh dấu từng cái khi xong.
2. Chạy định dạng + lint + kiểm tra kiểu:    dotnet format --verify-no-changes / pnpm lint / pnpm typecheck
3. Chạy test của phần đã sửa (unit + integration).
4. Chạy test kiến trúc.
5. Nếu sửa API: sinh lại OpenAPI + client, kiểm tra diff có phải thay đổi phá vỡ không.
6. Nếu sửa UI: chạy app, chụp màn hình mobile (390px) + desktop, sáng + tối; chạy test a11y.
7. Nếu có migration: chạy lên và xuống trên DB trống và DB có dữ liệu mẫu.
8. Tự review diff theo checklist §4.3, sửa những gì phát hiện.
9. Ghi kết quả (lệnh đã chạy, kết quả, ảnh chụp) vào mô tả PR.
```
Nếu một bước không làm được (ví dụ thiếu môi trường), **ghi rõ trong PR**, không bỏ qua im lặng.

## 4. Code review

### 4.1. Luồng
1. Agent mở PR (draft) → CI chạy.
2. CI xanh → agent chuyển sang "Ready for review".
3. **Review tự động lần 1** bằng một agent review riêng (khác phiên với agent viết code) theo checklist §4.3, để lại nhận xét.
4. Agent viết code sửa theo nhận xét.
5. **Chủ dự án review cuối** và merge. PR chạm vùng nhạy cảm (§4.4) bắt buộc chủ dự án đọc kỹ từng dòng.
6. Merge kiểu squash, commit theo Conventional Commits (`feat(content): …`).

### 4.2. Mẫu mô tả PR
```markdown
## Làm gì / Vì sao
Liên kết issue.
## Thay đổi chính
## Cách đã kiểm tra
- Lệnh đã chạy + kết quả
- Ảnh chụp (nếu UI)
## Rủi ro & cách rollback
## Checklist
- [ ] Test mới cho hành vi mới
- [ ] Không thay đổi phá vỡ API (hoặc đã ghi rõ)
- [ ] Không log dữ liệu nhạy cảm
- [ ] Đã kiểm tra quyền (ai được / không được)
```

### 4.3. Checklist review
**Đúng đắn**: xử lý trường hợp biên (rỗng, quá dài, trùng, đồng thời); giao dịch DB đúng phạm vi; idempotent ở nơi cần; múi giờ (lưu UTC, hiển thị Asia/Ho_Chi_Minh).
**Phân quyền**: mọi endpoint có kiểm tra quyền; kiểm tra quyền sở hữu tài nguyên; lọc theo trường (tenant) không bị bỏ qua; người bị chặn không thấy/tương tác được.
**An toàn & riêng tư**: không lộ danh tính ẩn danh qua bất kỳ trường nào (kể cả `created_by`, thời gian chính xác, metadata ảnh); không có dữ liệu vị trí trong DB/log; nội dung hết hạn thật sự biến mất; chặn/báo cáo có mặt ở tính năng mới.
**Bảo mật**: không SQL ghép chuỗi; validate đầu vào; không trả lỗi chi tiết nội bộ; upload kiểm tra loại file thật; rate limit cho hành động dễ lạm dụng.
**Hiệu năng**: không truy vấn N+1; có index cho truy vấn mới; phân trang; không tải dữ liệu thừa.
**Kiến trúc**: đúng module; giao tiếp chéo module qua Contracts/sự kiện; không thêm phụ thuộc không cần thiết.
**Khả năng bảo trì**: tên rõ ràng; không có code chết; test dễ đọc; tài liệu/ADR cập nhật nếu đổi quyết định.

### 4.4. Vùng nhạy cảm (CODEOWNERS bắt buộc chủ dự án duyệt)
`Identity`, `Access`, `anonymous_authorship`, `AnonMatch`, `Location`, `Moderation`, migration, `ops/` (script deploy/hạ tầng), cấu hình bảo mật (CSP, CORS, auth).

## 5. CI (GitHub Actions)

### 5.1. Các job trên mỗi PR

| Job | Nội dung | Chặn merge? |
|---|---|---|
| `backend-build` | `dotnet build -warnaserror` | Có |
| `backend-format` | `dotnet format --verify-no-changes`, analyzer (nullable, CA rules) | Có |
| `backend-test` | Unit + integration (PostgreSQL + Garnet thật qua service container trên Ubuntu runner) | Có |
| `architecture-test` | Ranh giới module (ArchUnitNET/NetArchTest) | Có |
| `backend-windows-smoke` | Build + chạy smoke test trên `windows-latest` (vì production là Windows) | Có |
| `migrations` | Áp migration lên DB trống + DB mẫu; kiểm tra không có thay đổi model chưa tạo migration | Có |
| `openapi-diff` | So OpenAPI với `main`; thay đổi phá vỡ phải có nhãn `breaking-approved` | Có |
| `web-lint-type` | ESLint (kể cả boundaries), Prettier, `tsc --noEmit` | Có |
| `web-test` | Vitest + Testing Library | Có |
| `web-a11y` | axe trên Storybook | Có |
| `web-bundle-budget` | Kích thước bundle theo Plan 2 §6 | Có |
| `e2e` | Playwright trên luồng chính (đăng ký, đăng bài, confession → duyệt, chat) | Có |
| `lighthouse` | Lighthouse CI mobile | Cảnh báo (chặn từ P1) |
| `security` | Quét phụ thuộc (`dotnet list package --vulnerable`, `pnpm audit`), CodeQL, secret scanning, gitleaks | Có với mức High/Critical |
| `coverage` | Báo cáo độ phủ | Xem §6.2 |

Thời gian mục tiêu cho CI của PR: ≤ 15 phút (chạy song song, cache phụ thuộc).

### 5.2. Bảo vệ nhánh `main`
- Bắt buộc PR, CI xanh, ≥ 1 duyệt (chủ dự án), CODEOWNERS cho vùng nhạy cảm, nhánh phải cập nhật với `main`, cấm force-push.

### 5.3. CD
- Merge vào `main` → tự deploy **staging**.
- Tạo tag `vX.Y.Z` → deploy **production** sau khi chủ dự án bấm duyệt (GitHub Environment protection).
- Sau deploy: smoke test tự động trên production (health, đăng nhập tài khoản test, đọc feed); lỗi → rollback tự động.

## 6. Chiến lược test

### 6.1. Kim tự tháp
| Tầng | Công cụ | Phạm vi |
|---|---|---|
| Unit | xUnit + FluentAssertions; Vitest | Domain, quy tắc nghiệp vụ (streak, quyền, lọc nội dung, tính điểm đánh giá) |
| Integration | xUnit + WebApplicationFactory + DB thật | Endpoint end-to-end trong backend, phân quyền, tenant filter, outbox |
| Contract | OpenAPI diff + test client sinh tự động | Frontend ↔ backend khớp nhau |
| Component | Storybook + Testing Library | Component UI ở mọi trạng thái |
| E2E | Playwright (mobile viewport) | 10–20 luồng quan trọng nhất |
| Tải | k6 | Trước mỗi giai đoạn mở rộng người dùng |
| Bảo mật | OWASP ZAP baseline, test phân quyền tự động | Mỗi giai đoạn |

### 6.2. Độ phủ (định hướng, không chạy theo con số)
- Module `Core` (domain/use case): ≥ 80% dòng, 100% cho quy tắc an toàn (ẩn danh, đồng ý hiện danh tính, quyền, hết hạn).
- Không đặt ngưỡng cho UI; thay bằng yêu cầu test theo hành vi.

### 6.3. Bộ test an toàn bắt buộc (không bao giờ được xoá/tắt)
- **Ẩn danh**: với mọi endpoint trả confession/đánh giá ẩn danh/chat ẩn danh, phản hồi không chứa ID/tên/handle/avatar người đăng — kiểm tra tự động bằng cách duyệt toàn bộ phản hồi JSON.
- **Hiện danh tính**: chỉ khi cả hai đồng ý; rút đồng ý trước khi bên kia đồng ý thì không hiện.
- **Tenant**: user trường A không đọc được dữ liệu riêng của trường B (chạy trên mọi endpoint bằng test tham số hoá).
- **Chặn**: người bị chặn không xem hồ sơ/bài, không nhắn tin, không ghép đôi được.
- **Hết hạn**: story/bài tự xoá/ảnh xem một lần không lấy được sau hạn, kể cả bằng URL media cũ.
- **Vị trí**: không có bản ghi vị trí trong DB; log được quét bằng regex toạ độ.
- **Phân quyền**: ma trận vai trò × hành động sinh test tự động.

### 6.4. Kiểm thử tải (k6)
Kịch bản: 500 người dùng ảo — 70% lướt feed, 20% chat, 10% đăng bài/bình luận; 500 kết nối WebSocket; chạy 30 phút trên staging có cấu hình giống production.
Đạt khi: p95 API ≤ 200/400 ms, lỗi < 0,1%, RAM tổng < 85%, không rò rỉ bộ nhớ (RAM ổn định sau 30 phút).

### 6.5. Dữ liệu test
- Dữ liệu giả sinh tự động (Bogus/Faker tiếng Việt). **Không bao giờ dùng dữ liệu thật của học sinh** trong dev/test/staging.

## 7. Kiểm tra bảo mật và quyền riêng tư theo giai đoạn

Trước khi kết thúc P1 và mỗi giai đoạn sau:
- Rà soát theo OWASP ASVS mức 1 (tự đánh giá có checklist).
- ZAP baseline scan trên staging.
- Rà soát dữ liệu: dữ liệu mới thu thập là gì, vì sao, giữ bao lâu, ai truy cập → cập nhật Chính sách quyền riêng tư.
- Kiểm tra cấu hình VPS: cổng mở, tài khoản dịch vụ, cập nhật Windows, backup gần nhất.

## 8. Chất lượng sau khi phát hành

- Theo dõi lỗi (log lỗi gom nhóm trong Seq; cân nhắc Sentry gói free cho frontend).
- Nút "Báo lỗi" trong app (kèm phiên bản, thiết bị; không kèm dữ liệu riêng tư).
- Sự cố nghiêm trọng → postmortem không đổ lỗi, có hành động khắc phục, thêm test tái hiện lỗi.
- Mỗi lỗi sửa xong phải có test tái hiện lỗi đó.

## 9. Definition of Done (một task được coi là xong khi)

- [ ] Đủ mọi tiêu chí nghiệm thu của task.
- [ ] Có test cho hành vi mới/lỗi đã sửa; bộ test an toàn liên quan vẫn chạy.
- [ ] CI xanh toàn bộ.
- [ ] Đã qua review tự động và chủ dự án duyệt.
- [ ] OpenAPI, client, tài liệu, ADR (nếu có) đã cập nhật.
- [ ] Đã chạy trên staging và kiểm tra thủ công luồng chính.
- [ ] Không có TODO không có issue đi kèm.
