# Plan 6 — QA: tự test, tự kiểm tra, code review, CI

> Trạng thái: BẢN NHÁP **v0.4** · Áp dụng cho **mọi** thay đổi, do người hay AI agent (Claude, Codex) viết.
> v0.4: thêm job `portability` (repo và file stack chạy được trên cả Linux lẫn Windows, không publish cổng ra ngoài); staging nay ở VPS Windows, production ở VPS Linux; test bất biến cho ảnh nhạy cảm; diễn tập chuyển máy.
> v0.3: CI chạy **cùng image Docker** với production (production nay là Linux container) → bỏ job smoke trên Windows, thêm smoke trên stack staging, quét image (Trivy) và lint Dockerfile (hadolint); test trường hợp biên lấy từ Plan 4 §14.
> v0.2: viết lại cho Node.js/microservices; thêm phần riêng cho **Claude Code và Codex** (hook, review chéo, chống "lách test"); test hợp đồng giữa service; bỏ phần pháp lý.

## 1. Nguyên tắc

1. **Không thay đổi nào vào `main` mà không qua CI xanh, review chéo và anh duyệt.**
2. **Test là một phần của tính năng.** Task chưa có test = chưa xong.
3. **Máy kiểm tra được thì để máy kiểm tra** (định dạng, kiểu, kiến trúc, hợp đồng, bảo mật cơ bản, hiệu năng). Người duyệt tập trung vào logic, phân quyền, thiết kế.
4. **Agent phải đưa bằng chứng**, không chỉ nói "đã xong": lệnh đã chạy, kết quả, ảnh chụp.
5. **Cổng tự động quan trọng hơn lời hứa của agent**: quy tắc nào quan trọng thì phải có hook hoặc job CI cưỡng chế, không chỉ viết trong tài liệu.

## 2. Thiết lập riêng cho Claude Code và Codex

| | Claude Code | Codex |
|---|---|---|
| Đọc hướng dẫn | `CLAUDE.md` (theo cấp thư mục) — file này **import `AGENTS.md`** rồi thêm phần riêng của Claude | `AGENTS.md` (theo cấp thư mục, file gần nhất được ưu tiên) |
| Skill | `.claude/skills/<tên>/SKILL.md` | Cùng định dạng SKILL.md; đường dẫn cho Codex sẽ được xác minh theo tài liệu Codex lúc đóng gói kit |
| Subagent | `.claude/agents/` (reviewer, test-writer, migration-reviewer, ui-reviewer) | Cấu hình tương đương trong `.codex/` |
| Hook cưỡng chế | `.claude/settings.json`: sau khi sửa file → format + lint file đó; trước khi kết thúc → typecheck + test phần bị ảnh hưởng | Lệnh kiểm tra khai báo trong `AGENTS.md`; CI là chốt chặn cuối |
| Review trên GitHub | Claude Code GitHub Action | Codex code review trên GitHub |

**Một nguồn sự thật**: nội dung quy tắc nằm ở `AGENTS.md` và `docs/`; `CLAUDE.md` chỉ import và bổ sung, tránh hai bộ quy tắc lệch nhau.

## 3. Quy trình tự kiểm tra của agent (trước khi mở PR)

```
1. Đọc lại issue, liệt kê tiêu chí nghiệm thu, đánh dấu từng mục.
2. pnpm turbo run lint typecheck --filter=...[origin/main]       # chỉ phần bị ảnh hưởng
3. pnpm turbo run test --filter=...[origin/main]                 # unit + integration
4. pnpm test:arch                                                # ranh giới service/lớp
5. Nếu sửa contracts: pnpm contracts:check                       # tương thích ngược + sinh lại client
6. Nếu có migration: chạy lên trên DB trống và DB mẫu; kiểm tra EXPLAIN truy vấn mới
7. Nếu sửa UI: chạy app, chụp 390px + 1280px, sáng + tối; chạy test a11y; tự soát checklist chống "AI slop" (Plan 2 §2)
8. Nếu chạm đường nóng (feed, chat, presence): chạy k6 smoke, ghi p95 trước/sau
9. Tự review diff theo checklist §4.3, sửa những gì phát hiện
10. Ghi kết quả vào mô tả PR
```
Bước nào không làm được phải **ghi rõ lý do trong PR**.

## 4. Code review

### 4.1. Luồng
1. Agent mở PR draft → CI chạy.
2. CI xanh → "Ready for review".
3. **Review chéo**: agent khác model review theo checklist, chạy lại test, để lại nhận xét phân loại (bắt buộc sửa / nên sửa / gợi ý).
4. Agent viết code sửa và trả lời từng nhận xét.
5. **Anh review cuối** và merge (squash, Conventional Commits).

### 4.2. Mẫu mô tả PR
```markdown
## Làm gì / Vì sao        — link issue
## Thay đổi chính
## Bằng chứng kiểm tra    — lệnh + kết quả, ảnh chụp, số đo hiệu năng (nếu có)
## Hợp đồng               — có đổi contracts/sự kiện/migration không
## Rủi ro & rollback
## Checklist
- [ ] Test cho hành vi mới
- [ ] Không log dữ liệu nhạy cảm
- [ ] Đã kiểm tra quyền (ai được / không được)
- [ ] Không lộ danh tính ẩn danh
```

### 4.3. Checklist review
- **Đúng đắn**: trường hợp biên (rỗng, quá dài, trùng, đồng thời), giao dịch đúng phạm vi, idempotent, múi giờ.
- **Phân quyền**: endpoint nào cũng kiểm tra cờ quyền đúng không gian; quyền sở hữu tài nguyên; lọc theo trường; người bị chặn không tương tác được.
- **Ẩn danh & riêng tư**: không trường nào (kể cả sự kiện realtime, payload thông báo đẩy, log) lộ người đăng ẩn danh; vị trí không vào DB/log; nội dung hết hạn biến mất thật.
- **Microservices**: không đọc DB của service khác; sự kiện đi qua outbox; consumer idempotent; hợp đồng chỉ thêm, không phá.
- **Hiệu năng**: không N+1; có index; phân trang; không chặn event loop; payload gọn.
- **Bảo mật**: validate bằng Zod ở biên; không SQL ghép chuỗi; upload kiểm tra loại file thật; rate limit cho hành động dễ lạm dụng.
- **Kiến trúc & OOP**: đúng lớp (domain/application/infrastructure/http); tính năng mới dùng điểm mở rộng thay vì thêm `if` vào lõi.
- **UI**: theo token và checklist chống "AI slop"; đủ 4 trạng thái; câu chữ theo bảng thuật ngữ.

### 4.4. Vùng nhạy cảm (CODEOWNERS bắt buộc anh duyệt kỹ)
`identity`, phân quyền trong `community`, `anonymous_authorship`, `match`, `location`, `moderation`, `packages/contracts`, `service-kit`, migration, `ops/`, cấu hình bảo mật (CSP, CORS, cookie, JWT).

## 5. Chống "lách test" và trôi chất lượng (đặc thù khi dùng AI agent)

CI tự động gắn cờ, cần anh duyệt riêng, khi PR:
- Thêm `.skip`, `.only`, `xit`, `test.todo` hoặc xoá file test.
- Hạ ngưỡng coverage, hạ ngân sách hiệu năng, sửa cấu hình lint để bỏ qua lỗi.
- Thêm `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `any` (mỗi chỗ phải có lý do trong comment).
- Cập nhật snapshot hàng loạt.
- Thêm thư viện mới (phải có dòng lý do trong PR; danh sách thư viện được phép nằm trong kit).
- Sửa file sinh tự động bằng tay.

## 6. CI (GitHub Actions)

### 6.1. Job trên mỗi PR (chỉ chạy cho phần bị ảnh hưởng nhờ Turborepo)

| Job | Nội dung | Chặn merge |
|---|---|---|
| `lint-format` | ESLint (kể cả boundaries giữa service/lớp), Prettier | Có |
| `typecheck` | `tsc --noEmit` strict | Có |
| `unit` | Vitest | Có |
| `integration` | Mỗi service với PostgreSQL + NATS + Valkey thật (Testcontainers, cùng phiên bản image với production) | Có |
| `architecture` | Không import chéo service, đúng hướng phụ thuộc giữa các lớp | Có |
| `contracts` | Tương thích ngược của DTO/sự kiện so với `main`; client sinh lại không có diff | Có |
| `migrations` | Chạy trên DB trống + DB mẫu; schema khớp code | Có |
| `e2e` | Playwright trên toàn bộ hệ thống chạy bằng `compose.ci.yml` (đúng image sẽ deploy) cho các luồng chính | Có |
| `images` | Build image service bị ảnh hưởng; hadolint; Trivy (chặn lỗ hổng High/Critical có bản vá); kiểm tra kích thước image | Có |
| `web-quality` | Bundle budget, axe a11y trên Storybook, Lighthouse CI | Có (Lighthouse cảnh báo ở P0, chặn từ P1) |
| `security` | `pnpm audit`, CodeQL, secret scanning, gitleaks | Có với mức High/Critical |
| `test-integrity` | Phát hiện các dấu hiệu ở §5 | Gắn nhãn, cần duyệt |
| `portability` | File stack không có `ports:` mở ra Internet, không bind mount đường dẫn của máy chủ; repo không có file xuống dòng CRLF, không có tên file chỉ khác chữ hoa/thường, không có symlink (Plan 1 §4.4) | Có |
| `staging-smoke` | Deploy stack staging trên VPS Windows, chạy smoke + kiểm tra cập nhật lần lượt/quay lui | Hằng đêm + trước phát hành |
| `perf-smoke` | k6 ngắn trên staging cho đường nóng | Hằng đêm, cảnh báo khi vượt ngân sách |

Mục tiêu thời gian CI cho một PR: ≤ 15 phút.

### 6.2. Bảo vệ nhánh `main`
Bắt buộc PR, CI xanh, review chéo + anh duyệt, CODEOWNERS cho vùng nhạy cảm, cấm force-push.

### 6.3. CD
Merge `main` → staging tự động. Tag `vX.Y.Z` → production sau khi anh bấm duyệt. Sau deploy chạy smoke test trên production; lỗi → rollback tự động.

## 7. Chiến lược test

| Tầng | Công cụ | Phạm vi |
|---|---|---|
| Unit | Vitest | Domain, quy tắc nghiệp vụ: tính quyền, audience keys, xếp hạng feed, hết hạn, streak |
| Integration | Vitest + Fastify inject + Testcontainers (PostgreSQL/NATS/Valkey thật) | Endpoint, phân quyền, outbox/inbox, consumer, các dòng trong Plan 4 §14 |
| Contract | Schema Zod trong `contracts`, kiểm tra tương thích, test consumer với sự kiện mẫu | Giữa các service, giữa frontend và gateway |
| Component | Storybook + Testing Library | Mọi trạng thái của component |
| E2E | Playwright (viewport mobile + desktop) | 15–25 luồng quan trọng nhất |
| Tải | k6 (HTTP + WebSocket) | Trước mỗi lần mở rộng người dùng |
| Bảo mật | ZAP baseline, test phân quyền tự động | Mỗi giai đoạn |

### 7.1. Bộ test bất biến (không bao giờ được xoá/tắt)
- **Ma trận phân quyền**: sinh tự động từ registry quyền × role mặc định × loại không gian; kiểm tra cả allow lẫn deny, ghi đè, thứ bậc role, timeout/ban.
- **Ẩn danh**: duyệt toàn bộ JSON trả về, sự kiện realtime và payload push của confession/đánh giá/chat ẩn danh; không được chứa id/handle/tên/avatar người đăng.
- **Feed riêng của nhóm**: người không phải thành viên không bao giờ thấy bài `members`, kể cả qua tìm kiếm, link trực tiếp, thông báo.
- **Tenant**: user trường A không đọc được dữ liệu riêng của trường B.
- **Chặn**: người bị chặn không xem/nhắn/ghép được.
- **Hết hạn**: story/bài tự xoá/ảnh xem một lần không lấy được sau hạn, kể cả qua URL media cũ.
- **Đồng bộ chat**: mất mạng, gửi lại, nhiều thiết bị → không mất, không trùng, đúng thứ tự.
- **Vị trí**: không có toạ độ trong DB/log (quét regex log).
- **Trường hợp biên**: mỗi dòng trong Plan 4 §14 có ít nhất một test; thêm dòng mới vào ma trận khi phát hiện tình huống mới.
- **Ảnh nhạy cảm**: API không bao giờ trả URL của ảnh `restricted` cho người không có quyền; ảnh có mức khác `none` không bao giờ xuất hiện trong `og:image`, trang SEO, payload push hay ảnh thu nhỏ của thông báo; người đăng không hạ được mức do bộ quét hoặc mod đặt.
- **Hạ tầng**: tắt đột ngột từng container (PostgreSQL, NATS, Valkey, một service) trên staging → hệ thống hồi phục đúng như Plan 4 §14.8.
- **Chuyển máy**: cuối mỗi giai đoạn khôi phục bản sao lưu production lên VPS Windows theo runbook (Plan 3 §11), smoke test đạt, ghi thời gian thực tế.

### 7.2. Kiểm thử tải chuẩn
500 người dùng ảo (70% feed, 20% chat, 10% đăng/bình luận), 500 kết nối WebSocket, 30 phút. Chạy trên **VPS Linux production** trong khung bảo trì với database dữ liệu giả riêng (trước ra mắt máy chưa có người dùng thật); staging trên VPS Windows có thêm lớp máy ảo nên chỉ dùng cho k6 ngắn hằng đêm, số đo ở đó không đại diện cho production. Đạt khi: p95 trong ngân sách, lỗi < 0,1%, RAM < 85%, RAM ổn định (không rò rỉ), số gói presence/giây trong giới hạn thiết kế.

### 7.3. Dữ liệu test
Sinh giả bằng factory (tên, lớp, nội dung tiếng Việt). **Không dùng dữ liệu thật của học sinh** ngoài production.

## 8. Sau phát hành
- Lỗi được gom nhóm trong Seq; cân nhắc Sentry gói free cho frontend.
- Nút "Báo lỗi" trong app (kèm phiên bản, thiết bị).
- Sự cố nghiêm trọng → postmortem không đổ lỗi + test tái hiện + cập nhật kit nếu nguyên nhân là thiếu quy tắc.

## 9. Definition of Done
- [ ] Đủ tiêu chí nghiệm thu của issue.
- [ ] Có test cho hành vi mới / lỗi đã sửa; bộ test bất biến vẫn xanh.
- [ ] CI xanh toàn bộ; không có cờ "lách test" chưa được duyệt.
- [ ] Review chéo xong, anh duyệt.
- [ ] Contracts, client sinh tự động, tài liệu, ADR (nếu có) đã cập nhật.
- [ ] Đã chạy trên staging, kiểm tra thủ công luồng chính.
- [ ] Không có TODO thiếu issue đi kèm.
