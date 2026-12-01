# Plan 6 — QA: tự test, tự kiểm tra, code review, CI

> Trạng thái: BẢN NHÁP **v0.5** · Áp dụng cho **mọi** thay đổi, do người hay AI agent (Claude, Codex) viết.
> v0.5: CI khớp giới hạn GitHub cho repo private: CodeQL và secret scanning không có ở gói Free/Pro nên thay bằng công cụ miễn phí; job nặng chạy trên runner tự host, có ngân sách phút (§6.4); bảo vệ nhánh cần GitHub Pro, không thì `main-guard` (§6.2); production chỉ deploy tag có chữ ký (§6.3); job kiểm tra registry cấu hình và schema env (§6.1); test cho cấu hình ba lớp (§7.4) và các bất biến mới (§7.1); kiểm thử tải sau ra mắt trên VPS thuê theo giờ (§7.2); dữ liệu thật chỉ dùng khi diễn tập khôi phục cách ly (§7.3); Seq đổi thành Grafana Cloud + Faro (§8).
> v0.4: thêm job `portability` (repo và file stack chạy được trên cả Linux lẫn Windows, không publish cổng ra ngoài); staging nay ở VPS Windows, production ở VPS Linux; test bất biến cho ảnh nhạy cảm; diễn tập chuyển máy.
> v0.3: CI chạy **cùng image Docker** với production (production nay là Linux container) → bỏ job smoke trên Windows, thêm smoke trên stack staging, quét image (Trivy) và lint Dockerfile (hadolint); test trường hợp biên lấy từ Plan 4 §14.
> v0.2: viết lại cho Node.js/microservices; thêm phần riêng cho **Claude Code và Codex** (hook, review chéo, chống "lách test"); test hợp đồng giữa service; bỏ phần pháp lý.

## 1. Nguyên tắc

1. **Không thay đổi nào vào `main` mà không qua CI xanh, review chéo và anh duyệt.** (Cách cưỡng chế phụ thuộc gói GitHub, §6.2.)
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
`identity`, phân quyền trong `community`, `anonymous_authorship`, `match`, `location`, `moderation`, `settings` và registry cấu hình, `packages/contracts`, `service-kit`, migration, `ops/` (nhất là `ops/deploy/`: deploy agent và `allowed_signers`), `.github/workflows/`, cấu hình bảo mật (CSP, CORS, cookie, JWT).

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
| `security` | **Semgrep CE** (quét mã tĩnh, bộ luật cho TypeScript/Node), **gitleaks** (bí mật lọt vào commit), **osv-scanner** + `pnpm audit` (lỗ hổng phụ thuộc), **Trivy fs** (Dockerfile, file cấu hình); bật Dependabot alerts của repo. CodeQL và secret scanning của GitHub không có cho repo private ở gói Free/Pro (Plan 3 §9) | Có với mức High/Critical |
| `settings-registry` | Mặc định thoả schema của chính nó; đủ nhãn và mô tả tiếng Việt; tên đúng mẫu, không trùng; không khoá nào mang tên kiểu bí mật; ràng buộc chéo hợp lệ; `config-catalog.md`, `feature-catalog.md` sinh lại không có diff (Plan 3 §13.8) | Có (khoá `release.*` quá hạn gỡ: chỉ cảnh báo) |
| `env-schema` | Mọi service có `env.ts`; không dùng `process.env` ngoài file đó; bí mật chỉ đọc qua biến `*_FILE`; `.env.example`, `env-catalog.md` sinh lại không có diff | Có |
| `test-integrity` | Phát hiện các dấu hiệu ở §5 | Gắn nhãn, cần duyệt |
| `portability` | File stack không có `ports:` mở ra Internet, không bind mount đường dẫn của máy chủ; repo không có file xuống dòng CRLF, không có tên file chỉ khác chữ hoa/thường, không có symlink (Plan 1 §4.4) | Có |
| `staging-smoke` | Sau khi deploy agent cập nhật staging (Plan 3 §9): smoke + kiểm tra cập nhật lần lượt/quay lui; kiểm tra thật việc xoá cache CDN sau khi xoá ảnh | Hằng đêm + trước phát hành |
| `main-guard` | Chỉ khi giữ gói Free: mỗi commit vào `main` phải đến từ PR đã merge, có review chéo; sai thì báo ngay cho anh qua Telegram/email (§6.2) | Không chặn được, chỉ báo |
| `perf-smoke` | k6 ngắn trên staging cho đường nóng | Hằng đêm, cảnh báo khi vượt ngân sách |

Mục tiêu thời gian CI cho một PR: ≤ 15 phút.

### 6.2. Bảo vệ nhánh `main`
- **Có GitHub Pro** (câu hỏi T2 ở README): ruleset cho `main` bắt buộc PR, bắt buộc các job ở §6.1 xanh, cấm force-push và xoá nhánh, **không ai được vượt luật** (kể cả tài khoản của anh, vì agent cũng dùng tài khoản đó); ruleset cho tag `v*`.
- **Giới hạn cần biết**: GitHub không cho người mở PR tự duyệt PR của mình. Agent (Claude Code, Codex) mở PR bằng tài khoản GitHub của anh, nên luật "bắt buộc có người duyệt" và "bắt buộc chủ code duyệt" (CODEOWNERS) không dùng được: đặt số lượt duyệt bắt buộc là 0. Lần merge của anh chính là lần duyệt; CODEOWNERS vẫn dùng để GitHub đánh dấu PR chạm vùng nhạy cảm. Cũng vì agent dùng chung tài khoản, luật "chỉ anh được tạo tag" không ngăn được agent; thứ ngăn được là **chữ ký trên tag** (khoá ký chỉ có trên máy của anh, §6.3).
- **Nếu giữ gói Free**: không bật được luật nào ở trên cho repo private. Kit dặn agent chỉ đẩy lên nhánh riêng và không bao giờ merge; job `main-guard` phát hiện và báo ngay khi có commit vào `main` không qua PR. Staging có thể nhận một commit lỗi, production thì không, nhờ §6.3.

### 6.3. CD
Merge `main` → CI build image lên GHCR → deploy agent trên VPS Windows tự kéo về staging. Anh tạo **tag có chữ ký** `vX.Y.Z` (`git tag -s`) → deploy agent trên VPS Linux kiểm tra chữ ký với `ops/deploy/allowed_signers` rồi mới deploy production; tag không ký hoặc ký bằng khoá lạ bị bỏ qua và báo cho anh. Sau deploy chạy smoke test trên production; lỗi → rollback tự động (Plan 3 §9).

### 6.4. Runner và ngân sách phút
| Job | Chạy ở | Lý do |
|---|---|---|
| `lint-format`, `typecheck`, `unit`, `architecture`, `contracts`, `test-integrity`, `portability`, `security`, `settings-registry`, `env-schema`, `main-guard` | Runner Linux của GitHub | Sạch, cách ly, không cần Docker; dùng ít phút nhờ cache Turborepo |
| `integration`, `migrations`, `e2e`, `images`, `web-quality` | Runner tự host `ci` trên VPS Windows | Cần Docker và tốn phút nhất |
| `staging-smoke`, `perf-smoke` | Runner `ci` | Chạy trên staging |

- Ước tính: job nhẹ cho một PR chạm 1–2 service mất ~4–6 phút; mỗi PR chạy trung bình 2–3 lần (sửa sau review) → ~10–15 phút mỗi PR. 100–150 PR mỗi tháng → 1.000–2.250 phút, tức **tháng bận có thể chạm 2.000 phút** của gói Free (Pro: 3.000). Chỉ dùng runner Linux (runner Windows tính gấp đôi, macOS gấp 10).
- Theo dõi hằng tuần; vượt 70% thì chuyển thêm job sang runner `ci` bằng một biến của repo (Plan 3 §9). Hết phút giữa tháng thì mọi job tạm chạy trên runner `ci`.
- Runner `ci`: user riêng, Docker rootless (tách khỏi Docker của staging), mỗi job một runner sạch (ephemeral), không giữ bí mật, Tailscale ACL chặn đường tới production, chạy mỗi lần một job, tạm dừng khi diễn tập khôi phục.
- PR nháp chỉ chạy job nhẹ; commit mới huỷ lần chạy cũ (`concurrency`).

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
- **Hết hạn**: story/bài tự xoá/ảnh xem một lần không lấy được sau hạn, kể cả qua URL media cũ; bản giữ làm bằng chứng chỉ mod đang xử lý hồ sơ đó xem được; hạn dài nhất cho phép trong registry cộng thời gian giữ thêm luôn ngắn hơn vòng đời trong `ops/r2/lifecycle.json` (Plan 3 §5.4).
- **Đồng bộ chat**: mất mạng, gửi lại, nhiều thiết bị → không mất, không trùng, đúng thứ tự.
- **Vị trí**: không có toạ độ trong DB/log (quét regex log).
- **Trường hợp biên**: mỗi dòng trong Plan 4 §14 có ít nhất một test; thêm dòng mới vào ma trận khi phát hiện tình huống mới.
- **Ảnh nhạy cảm** (chạy với cả hai giá trị của `safety.restricted.hideUntilReviewed`): khi bật, API không bao giờ trả URL của ảnh `restricted` cho người không phải người đăng hoặc mod; khi tắt, URL chỉ được trả qua endpoint mở ảnh sau khi người xem bấm "Xem ảnh", không bao giờ nằm sẵn trong dữ liệu feed; ảnh có mức khác `none` không bao giờ xuất hiện trong `og:image`, trang SEO, payload push hay ảnh thu nhỏ của thông báo; người đăng không hạ được mức do bộ quét hoặc mod đặt.
- **Hạ tầng**: tắt đột ngột từng container (PostgreSQL, NATS, Valkey, một service) trên staging → hệ thống hồi phục đúng như Plan 4 §14.8.
- **Chuyển máy**: cuối mỗi giai đoạn khôi phục bản sao lưu production lên VPS Windows theo runbook (Plan 3 §11), smoke test đạt, ghi thời gian thực tế.
- **Cấu hình an toàn khi lỗi**: khoá có giá trị an toàn (`failClosedValue`) luôn trả giá trị đó khi không đọc được cấu hình; giá trị bị cấp trên khoá không bao giờ bị cấp dưới ghi đè.
- **Môi trường không phải production**: `APP_ENV` khác `production` thì không email hay push nào đi ra ngoài danh sách cho phép (test gửi thử phải bị chặn).
- **Token**: không token nào nằm trên URL (kể cả WebSocket); không token, mật khẩu, mã OTP nào trong log (quét log của bộ test bằng regex).
- **Quyền cao cần hai bước**: tài khoản có quyền quản trị hoặc kiểm duyệt mà chưa bật xác thực hai bước không gọi được API quản trị, kiểm duyệt; thao tác nhạy cảm bị từ chối nếu lần xác thực cuối đã quá thời hạn.
- **Xoá là xoá**: xoá ảnh công khai thì `media` gửi yêu cầu xoá cache CDN đúng các URL (test với giả lập; staging kiểm tra thật hằng đêm); tài khoản trong nhật ký xoá không "sống lại" sau khi khôi phục bản sao lưu (kiểm tra trong mỗi lần diễn tập).

### 7.2. Kiểm thử tải chuẩn
500 người dùng ảo (70% feed, 20% chat, 10% đăng/bình luận), 500 kết nối WebSocket, 30 phút. Chạy trên **VPS Linux production** trong khung bảo trì với database dữ liệu giả riêng (trước ra mắt máy chưa có người dùng thật); staging trên VPS Windows có thêm lớp máy ảo nên chỉ dùng cho k6 ngắn hằng đêm, số đo ở đó không đại diện cho production. **Sau ra mắt** không chạy kiểm thử tải trên production đang có người dùng: thuê theo giờ một VPS cùng cấu hình (dưới 0,1 USD mỗi giờ ở các nhà cung cấp phổ biến), dựng bằng `bootstrap.sh`, nạp dữ liệu giả, chạy kiểm thử rồi huỷ máy. Đạt khi: p95 trong ngân sách, lỗi < 0,1%, RAM < 85%, RAM ổn định (không rò rỉ), số gói presence/giây trong giới hạn thiết kế.

### 7.3. Dữ liệu test
Sinh giả bằng factory (tên, lớp, nội dung tiếng Việt). **Không dùng dữ liệu thật của học sinh** ngoài production. Ngoại lệ duy nhất: diễn tập khôi phục và chuyển máy dùng bản sao lưu thật, chạy cách ly với `APP_ENV=drill` (không email, push ra ngoài, không mở ra Internet), xoá sạch khi xong (Plan 3 §11).

### 7.4. Test cho cấu hình ba lớp (Plan 3 §13)
- **Registry**: job `settings-registry` (§6.1).
- **Hàm tính giá trị** (unit, dạng bảng): mọi tổ hợp đặt giá trị ở bốn cấp; cấp trên khoá thì thắng; phụ thuộc còn thiếu; không đọc được thì dùng giá trị an toàn; `APP_ENV=staging` hoặc `drill` ép tắt email, push ra ngoài.
- **Phân quyền**: admin trường không sửa được khoá cấp hệ thống hay của trường khác; mod nhóm chỉ sửa tính năng của nhóm mình; người dùng chỉ sửa cài đặt của mình; ghi vào khoá đã bị cấp trên khoá thì bị từ chối với mã lỗi rõ ràng.
- **Luồng ghi** (integration): sai phiên bản (If-Match) → 409; lịch sử ghi đủ giá trị cũ, mới, người sửa, lý do; khoá rủi ro cao thiếu lý do → từ chối; quay về giá trị cũ; nhập file YAML có một khoá sai → không khoá nào được áp dụng.
- **Áp dụng nóng**: đổi giá trị → mọi service nhận trong ≤ 2 s (đo trên stack CI); tắt `settings` → service vẫn phục vụ bằng giá trị cũ; xoá dữ liệu NATS KV → `settings` dựng lại từ DB; service chưa biết khoá mới thì bỏ qua, gặp giá trị sai schema thì giữ giá trị cũ.
- **Env**: thiếu biến bắt buộc → service thoát, log có tên biến, không có giá trị.
- **E2E**: admin trường bật "Duyệt confession trước" → confession mới vào hàng chờ; người dùng tắt cảnh báo nội dung nhạy cảm → ảnh `sensitive` hiện thẳng, ảnh `restricted` vẫn bị che; trường tắt ẩn ảnh khoả thân → ảnh `restricted` hiện màn che, không bao giờ tự hiện.

## 8. Sau phát hành
- Lỗi backend gom nhóm và cảnh báo trong Grafana Cloud (Loki); lỗi phía trình duyệt qua Grafana Faro, đã xoá thông tin cá nhân trước khi gửi (Plan 3 §10). Không thêm Sentry, để chỉ có một nơi xem lỗi.
- Nút "Báo lỗi" trong app (kèm phiên bản, thiết bị).
- Sự cố nghiêm trọng → postmortem không đổ lỗi + test tái hiện + cập nhật kit nếu nguyên nhân là thiếu quy tắc.

## 9. Definition of Done
- [ ] Đủ tiêu chí nghiệm thu của issue.
- [ ] Có test cho hành vi mới / lỗi đã sửa; bộ test bất biến vẫn xanh.
- [ ] CI xanh toàn bộ; không có cờ "lách test" chưa được duyệt.
- [ ] Review chéo xong, anh duyệt.
- [ ] Contracts, client sinh tự động, tài liệu, ADR (nếu có) đã cập nhật.
- [ ] Tham số mới nằm trong registry (config, tính năng) hoặc schema env, không hardcode; các catalog sinh lại không có diff.
- [ ] Đã chạy trên staging, kiểm tra thủ công luồng chính.
- [ ] Không có TODO thiếu issue đi kèm.
