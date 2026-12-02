# Plan 6 — QA: tự test, tự kiểm tra, code review, CI

> Trạng thái: BẢN NHÁP **v0.5** · Áp dụng cho **mọi** thay đổi, do người hay AI agent (Claude, Codex) viết.
> v0.5: CI khớp giới hạn GitHub cho repo private: CodeQL và secret scanning không có ở gói Free/Pro nên thay bằng công cụ miễn phí; job nặng chạy trên runner tự host, có ngân sách phút (§6.4); bảo vệ nhánh cần GitHub Pro, không thì `main-guard` (§6.2); production chỉ deploy tag có chữ ký (§6.3); job kiểm tra registry cấu hình và schema env (§6.1); test cho cấu hình ba lớp (§7.4) và các bất biến mới (§7.1); kiểm thử tải sau ra mắt trên VPS thuê theo giờ (§7.2); dữ liệu thật chỉ dùng khi diễn tập khôi phục cách ly (§7.3); Seq đổi thành Grafana Cloud + Faro (§8).
> v0.5, bổ sung lần 2 (theo review của Codex CLI): job `release-manifest`, `migrations` nâng từ schema của production và chạy image cũ trên schema mới; image phát hành build trên runner của GitHub; định nghĩa dấu review chéo kiểm tra được; bất biến mới hoặc sửa: token phiên trên URL, UUIDv7 của nội dung ẩn danh, ảnh chưa quét được, thu hồi phiên, vòng đời WebSocket, mốc xoá nội dung tạm, nhật ký xoá với bản sao lưu cũ; kiểm thử tải theo giai đoạn.
> v0.5, bổ sung lần 5 (02/12/2026, hạ cấu hình không được hạ chất lượng): staging và `e2e` chạy đúng `docker-stack.yml` + file hồ sơ trên Swarm một node, bỏ `compose.ci.yml` (§6.1); `perf-smoke` chặn hồi quy ngân sách RAM theo service; hằng đêm thêm ma trận tính năng và xoá cache CDN thật (§6.1); deploy thiếu RAM thì dừng (§6.3); bất biến mới về hồ sơ máy và bảo vệ đăng nhập khi Valkey lỗi (§7.1); kiểm thử tải là bài nghiệm thu cho mỗi lần mở rộng phạm vi, tác vụ vận hành chạy lần lượt dưới tải (§7.2).
> v0.5, bổ sung lần 4 (02/12/2026, sau review tối ưu cấu hình của Codex CLI): staging là môi trường tạm trên runner của GitHub: job `release-staging` chặn PR phát hành, `staging-smoke` và `perf-smoke` chạy hằng đêm trên GitHub (§6.1, §6.3, §6.4); kiểm thử tải trên VPS thuê theo giờ cùng gói (§7.2).
> v0.5, bổ sung lần 3 (02/12/2026, chỉ một VPS Linux, repo public): mọi job chạy trên runner của GitHub, bỏ runner tự host (§6.4); dùng CodeQL và secret scanning vì repo public có miễn phí (§6.1); ruleset bảo vệ `main` miễn phí, `main-guard` thành lớp thứ hai (§6.2); staging thu gọn trên cùng máy, bật khi phát hành và hằng đêm (§6.3); diễn tập chuyển máy trên VPS thuê theo giờ (§7.1).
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
| Skill | `.claude/skills/<tên>/SKILL.md`, bản sao sinh tự động từ `.agents/skills/` | `.agents/skills/<tên>/SKILL.md` (bản gốc), gọi `$tên` |
| Subagent | `.claude/agents/` (reviewer, qa; từ P0 thêm test-writer, migration-reviewer, ui-reviewer) | Vai `[agents.*]` trong `.codex/config.toml`, file vai ở `.codex/agents/` |
| Hook cưỡng chế | `.claude/settings.json`: kit v1.0 có hook nhắc bàn giao (`tools/agent-kit/hooks.mjs`); từ P0 thêm: sau khi sửa file → format + lint file đó; trước khi kết thúc → typecheck + test phần bị ảnh hưởng | `.codex/hooks.json` dùng cùng script (cần trust và duyệt `/hooks`); lệnh kiểm tra khai báo trong `AGENTS.md`; CI là chốt chặn cuối |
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
- **Hiệu năng**: không N+1; có index; phân trang; không chặn event loop; payload gọn; thay đổi làm tăng RAM của service thì cập nhật ngân sách ở `ops/budgets/` kèm số đo (Plan 1 §4.4).
- **Bảo mật**: validate bằng Zod ở biên; không SQL ghép chuỗi; upload kiểm tra loại file thật; rate limit cho hành động dễ lạm dụng.
- **Kiến trúc & OOP**: đúng lớp (domain/application/infrastructure/http); tính năng mới dùng điểm mở rộng thay vì thêm `if` vào lõi.
- **UI**: theo token và checklist chống "AI slop"; đủ 4 trạng thái; câu chữ theo bảng thuật ngữ.

### 4.4. Vùng nhạy cảm (CODEOWNERS bắt buộc anh duyệt kỹ)
`identity`, phân quyền trong `community`, `anonymous_authorship`, `match`, `location`, `moderation`, `settings` và registry cấu hình, `packages/contracts`, `service-kit`, migration, `ops/` (nhất là `ops/deploy/`: deploy agent; `ops/releases/`: manifest phát hành), `.github/workflows/`, cấu hình bảo mật (CSP, CORS, cookie, JWT).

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
| `migrations` | Chạy trên DB trống + DB mẫu; **nâng từ đúng schema của bản đang chạy trên production** (theo manifest của bản phát hành trước) rồi chạy test hợp đồng của **image cũ** trên schema mới (chứng minh quay lui được); chỉ cho migration mở rộng trong cùng bản phát hành với code mới; schema khớp code (Plan 4 §11) | Có |
| `e2e` | Playwright trên toàn bộ hệ thống chạy bằng đúng `docker-stack.yml` + `profile-m.env` trên Swarm một node (đúng image sẽ deploy, Plan 3 §7.4) cho các luồng chính | Có |
| `images` | Build thử image service bị ảnh hưởng (không đẩy lên registry); hadolint; Trivy (chặn lỗ hổng High/Critical có bản vá); kiểm tra kích thước image | Có |
| `release-manifest` | Chỉ ở PR phát hành: từng digest trong `ops/releases/vX.Y.Z.json` khớp manifest do workflow build của `main` sinh ra cho đúng commit nguồn, commit nguồn nằm trên lịch sử của `main` (Plan 3 §9) | Có |
| `web-quality` | Bundle budget, axe a11y trên Storybook, Lighthouse CI | Có (Lighthouse cảnh báo ở P0, chặn từ P1) |
| `security` | **Semgrep CE** (quét mã tĩnh, bộ luật cho TypeScript/Node), **gitleaks** (bí mật lọt vào commit), **osv-scanner** + `pnpm audit` (lỗ hổng phụ thuộc), **Trivy fs** (Dockerfile, file cấu hình); bật Dependabot alerts của repo. Repo public nên thêm **CodeQL** (cấu hình mặc định cho JavaScript/TypeScript) và **secret scanning kèm push protection** của GitHub; nếu chuyển private thì chỉ còn các công cụ miễn phí ở trên (Plan 3 §9) | Có với mức High/Critical |
| `settings-registry` | Mặc định thoả schema của chính nó; đủ nhãn và mô tả tiếng Việt; tên đúng mẫu, không trùng; không khoá nào mang tên kiểu bí mật; ràng buộc chéo hợp lệ; `config-catalog.md`, `feature-catalog.md` sinh lại không có diff (Plan 3 §13.8) | Có (khoá `release.*` quá hạn gỡ: chỉ cảnh báo) |
| `env-schema` | Mọi service có `env.ts`; không dùng `process.env` ngoài file đó; bí mật chỉ đọc qua biến `*_FILE`; `.env.example`, `env-catalog.md` sinh lại không có diff | Có |
| `test-integrity` | Phát hiện các dấu hiệu ở §5 | Gắn nhãn, cần duyệt |
| `portability` | File stack không có `ports:` mở ra Internet, không bind mount đường dẫn của máy chủ; repo không có file xuống dòng CRLF, không có tên file chỉ khác chữ hoa/thường, không có symlink (Plan 1 §4.4) | Có |
| `release-staging` | Chỉ ở PR phát hành: dựng Swarm một node, deploy đúng `docker-stack.yml` + `profile-m.env` với **đúng các digest** trong `ops/releases/vX.Y.Z.json`, so cấu hình đã áp dụng với manifest, nâng schema từ `source_schema` của manifest, nạp dữ liệu giả, chạy `staging-smoke`, e2e luồng chính và `perf-smoke` (Plan 1 §4.4, Plan 3 §7.4, §9) | Có |
| `staging-smoke` | Trong staging tạm trên runner GitHub: smoke + kiểm tra cập nhật lần lượt/quay lui giữa digest cũ và mới không gây lỗi phục vụ. Hằng đêm thêm ma trận tính năng (quét ảnh và video bật) và xoá cache CDN thật trên tên miền và bucket staging | Hằng đêm + trong `release-staging` |
| `main-guard` | Lớp thứ hai sau ruleset: mỗi commit vào `main` phải đến từ PR đã merge, có dấu review chéo (§6.2); sai thì báo ngay cho anh qua Telegram/email | Không chặn được, chỉ báo |
| `perf-smoke` | k6 ngắn cho đường nóng trong staging tạm trên runner GitHub, kèm đo RAM từng container bằng cgroup (`memory.peak`, gồm tiến trình con) so với ngân sách ở `ops/budgets/` (Plan 3 §6); số đo độ trễ chỉ để so giữa các đêm và giữa các bản (runner khác máy production) | Trong `release-staging`: có, khi vượt ngân sách RAM. Hằng đêm: cảnh báo khi chậm hơn đêm trước quá 20% |

Mục tiêu thời gian CI cho một PR: ≤ 15 phút.

### 6.2. Bảo vệ nhánh `main`
- **Ruleset** (miễn phí vì repo public): ruleset cho `main` bắt buộc PR, bắt buộc các job ở §6.1 xanh, cấm force-push và xoá nhánh, **không ai được vượt luật** (kể cả tài khoản của anh, vì agent cũng dùng tài khoản đó); ruleset cho tag `v*`.
- **Giới hạn cần biết**: GitHub không cho người mở PR tự duyệt PR của mình. Agent (Claude Code, Codex) mở PR bằng tài khoản GitHub của anh, nên luật "bắt buộc có người duyệt" và "bắt buộc chủ code duyệt" (CODEOWNERS) không dùng được: đặt số lượt duyệt bắt buộc là 0. Lần merge của anh chính là lần duyệt; CODEOWNERS vẫn dùng để GitHub đánh dấu PR chạm vùng nhạy cảm. Cũng vì agent dùng chung tài khoản, luật "chỉ anh được tạo tag" không ngăn được agent; thứ ngăn được là **chữ ký trên tag** (khoá ký chỉ có trên máy của anh, §6.3).
- **Dấu review chéo** (kiểm tra được bằng máy, dùng chung cho README, workflow và checklist phát hành): PR có một comment của agent review bắt đầu bằng dòng `Review chéo: ĐẠT` kèm tên agent review và commit đã review, commit đó là commit cuối của PR, và agent review khác agent viết PR (tên agent viết PR ghi trong mô tả PR theo mẫu). Không chặn được việc giả mạo vì cùng một tài khoản GitHub; mục đích là phát hiện quên review, còn an toàn production nằm ở chữ ký (§6.3).
- **`main-guard`** chạy thêm sau ruleset, phát hiện và báo ngay khi có commit vào `main` không qua PR. Nếu repo chuyển private ở gói Free thì không bật được ruleset, và `main-guard` thành lớp chính: kit dặn agent chỉ đẩy lên nhánh riêng và không bao giờ merge. Staging có thể nhận một commit lỗi, production thì không, nhờ §6.3.

### 6.3. CD
Merge `main` → workflow build trên runner của GitHub đẩy image lên GHCR và ghi manifest digest → hằng đêm một workflow theo lịch dựng staging tạm (Swarm một node, đúng file stack và file hồ sơ) trên runner GitHub với manifest mới nhất của `main`, chạy `staging-smoke` và `perf-smoke`. Phát hành: PR thêm `ops/releases/vX.Y.Z.json` (qua job `release-manifest`) → anh merge rồi tạo **tag có chữ ký** `vX.Y.Z` (`git tag -s`) → deploy agent kiểm tra chữ ký với khoá tin cậy nằm trên máy (`/etc/ltt/allowed_signers`, ngoài repo) rồi mới đọc manifest, so schema đang chạy với `source_schema` (khác thì dừng) và chạy đúng các digest đó trên production (bản đó đã qua `release-staging` trước khi được merge); thiếu RAM hay kết nối DB giữa chừng thì dừng và báo, không tự `stop-first`; tag không ký hoặc ký bằng khoá lạ bị bỏ qua và báo cho anh. Sau deploy chạy smoke test trên production; lỗi → quay lui cả bản phát hành về manifest trước (Plan 3 §9).

### 6.4. Runner và hạn mức
| Job | Chạy ở | Lý do |
|---|---|---|
| `lint-format`, `typecheck`, `unit`, `architecture`, `contracts`, `test-integrity`, `portability`, `security`, `settings-registry`, `env-schema`, `main-guard` | Runner Linux chuẩn của GitHub | Sạch, cách ly, không cần Docker; nhanh nhờ cache Turborepo |
| `integration`, `migrations`, `e2e`, `images`, `web-quality` | Runner Linux chuẩn của GitHub (repo public: 4 vCPU / 16 GB, có Docker), không có quyền ghi registry, không nhận secret | Mỗi job một máy ảo mới, nên không cần tự lo cách ly như runner tự host |
| Build image phát hành khi merge `main` | Runner Linux chuẩn của GitHub (máy sạch mỗi job), workflow riêng có quyền `packages: write` | Image chạy trên production không được dính trạng thái do code PR để lại (Plan 3 §9) |
| `release-staging`, `staging-smoke`, `perf-smoke` | Runner Linux chuẩn của GitHub, workflow riêng (hằng đêm và trên PR phát hành); khoá R2 staging và token xoá cache nằm trong environment `staging`, chỉ workflow trên nhánh `main` dùng được | Runner có 4 vCPU / 16 GB, đủ dựng cả hệ thống với đúng file stack và giới hạn của hồ sơ M; máy production không chạy staging |

- **Repo public**: runner chuẩn của GitHub miễn phí, không cần ngân sách phút. Vẫn giữ mục tiêu ≤ 15 phút mỗi PR, và chỉ dùng runner chuẩn (runner lớn hơn tính phí cả với repo public).
- **Không có runner tự host** (Plan 3 §9): với repo public, runner tự host cho phép code trong PR của người lạ chạy trên máy của mình.
- **Nếu repo chuyển private**: ước tính job cho một PR chạm 1–2 service mất ~10–15 phút gồm cả các lần chạy lại sau review; 100–150 PR mỗi tháng cộng build phát hành là ~1.300–3.150 phút, tức tháng bận vượt hạn mức gói Free (12 USD/tháng, ~2.000 phút Linux). Khi đó: theo dõi hằng tuần, cảnh báo ở 70%; `e2e` và `web-quality` chuyển sang chạy hằng đêm trên `main` và trên PR phát hành thay vì mọi PR; không thêm thẻ thanh toán thì hết hạn mức GitHub chặn job tới tháng sau chứ không tính tiền.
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
- **Ẩn danh**: duyệt toàn bộ JSON trả về, sự kiện realtime, con trỏ phân trang và payload push của confession/đánh giá/chat ẩn danh; không được chứa id/handle/tên/avatar người đăng, và không được chứa UUIDv7 của nội dung đó (chỉ `public_id`, vì UUIDv7 lộ thời điểm tạo); một confession và một bài thường của cùng người với cùng một ảnh không có object hay giá trị nào chung (Plan 3 §3, §5.11).
- **Feed riêng của nhóm**: người không phải thành viên không bao giờ thấy bài `members`, kể cả qua tìm kiếm, link trực tiếp, thông báo.
- **Tenant**: user trường A không đọc được dữ liệu riêng của trường B.
- **Chặn**: người bị chặn không xem/nhắn/ghép được.
- **Hết hạn**: story/bài tự xoá/ảnh xem một lần không lấy được ngay khi hết hạn, kể cả qua URL media đã cấp trước đó (hạn URL không vượt hạn nội dung); bài thường (`expires_at` rỗng) không bao giờ bị lọc nhầm; bản ghi và file bị xoá thật trong vòng 2 giờ sau hạn, trừ bản đang giữ; báo cáo gửi sát giờ hết hạn luôn giữ được bằng chứng (giả lập NATS và worker chậm); bản giữ làm bằng chứng chỉ mod đang xử lý hồ sơ đó xem được; hạn dài nhất cho phép trong registry cộng thời gian giữ thêm luôn ngắn hơn vòng đời trong `ops/r2/lifecycle.json` (Plan 3 §5.4).
- **Đồng bộ chat**: mất mạng, gửi lại, nhiều thiết bị → không mất, không trùng, đúng thứ tự.
- **Vị trí**: không có toạ độ trong DB/log (quét regex log).
- **Trường hợp biên**: mỗi dòng trong Plan 4 §14 có ít nhất một test; thêm dòng mới vào ma trận khi phát hiện tình huống mới.
- **Ảnh nhạy cảm** (chạy với cả hai giá trị của `safety.restricted.hideUntilReviewed`): khi bật, API không bao giờ trả URL của ảnh `restricted` cho người không phải người đăng hoặc mod; khi tắt, URL chỉ được trả qua endpoint mở ảnh sau khi người xem bấm "Xem ảnh", không bao giờ nằm sẵn trong dữ liệu feed; ảnh có mức khác `none` không bao giờ xuất hiện trong `og:image`, trang SEO, payload push hay ảnh thu nhỏ của thông báo; người đăng không hạ được mức do bộ quét hoặc mod đặt; ảnh có `scan_status` khác `done`/`skipped` không bao giờ được cấp URL hiện thẳng, kể cả cho người đã tắt cảnh báo.
- **Hạ tầng**: tắt đột ngột từng container (PostgreSQL, NATS, Valkey, một service) trên staging → hệ thống hồi phục đúng như Plan 4 §14.8.
- **Hồ sơ máy**: render `docker-stack.yml` với từng file hồ sơ ra **cùng tập service, cùng image, cùng cấu hình bảo mật và cùng `update_config`**, chỉ khác giới hạn RAM, CPU và tham số số học (Plan 1 §4.4); tính năng chưa bật bị khoá ở cấp hệ thống; sao lưu đầy đủ, migration và deploy không chạy chồng nhau (thử thật ở P0); deploy thiếu RAM hay kết nối DB thì dừng, không chạy `stop-first`.
- **Chuyển máy**: cuối mỗi giai đoạn thuê VPS theo giờ, dựng bằng `bootstrap.sh`, khôi phục bản sao lưu production theo runbook (Plan 3 §11), smoke test đạt, ghi thời gian thực tế, huỷ máy.
- **Cấu hình an toàn khi lỗi**: khoá có giá trị an toàn (`failClosedValue`) luôn trả giá trị đó khi không đọc được cấu hình; giá trị bị cấp trên khoá không bao giờ bị cấp dưới ghi đè.
- **Môi trường không phải production**: `APP_ENV` khác `production` thì không email hay push nào đi ra ngoài danh sách cho phép (test gửi thử phải bị chặn).
- **Token**: không access token, refresh token hay token WebSocket nào nằm trên URL; link đặt lại mật khẩu là ngoại lệ có chủ đích (Plan 3 §4.1) và được kiểm riêng: dùng một lần, hết hạn đúng 30 phút, trang đặt lại có `Referrer-Policy: no-referrer`, đường dẫn đó bị che trong log; không token, mật khẩu, mã OTP nào trong log (quét log của bộ test bằng regex).
- **Thu hồi phiên**: khoá tài khoản thì request kế tiếp bị từ chối và kết nối WebSocket đóng trong ≤ 1 s, kể cả khi Valkey vừa khởi động lại hoặc bị đầy; gateway khởi động lại không quên phiên đã thu hồi.
- **Bảo vệ đăng nhập khi Valkey lỗi**: Valkey tắt hoặc đầy (khoá bị đuổi) thì dò mật khẩu vẫn bị chặn sau đúng số lần sai; nhập sai liên tục không khoá cứng được tài khoản của người khác; không đọc được bộ đếm thì đường mật khẩu từ chối (Plan 3 §4.1).
- **Vòng đời WebSocket**: kết nối hết hạn token không nhận được sự kiện nghiệp vụ nào cho tới khi xác thực lại; token của người khác bị từ chối; rời hội thoại thì không còn nhận tin của hội thoại đó (Plan 3 §5.6).
- **Quyền cao cần hai bước**: tài khoản có quyền quản trị hoặc kiểm duyệt mà chưa bật xác thực hai bước không gọi được API quản trị, kiểm duyệt; thao tác nhạy cảm bị từ chối nếu lần xác thực cuối đã quá thời hạn.
- **Xoá là xoá**: xoá ảnh công khai thì `media` gửi yêu cầu xoá cache CDN đúng các URL (test với giả lập; kiểm tra thật trên VPS thuê theo giờ trước mỗi lần mở rộng giai đoạn); tài khoản trong nhật ký xoá không "sống lại" sau khi khôi phục bản sao lưu, **kể cả bản sao lưu cũ hơn lần xoá** (đối soát từ bucket `ops-erasure`, kiểm tra trong mỗi lần diễn tập).

### 7.2. Kiểm thử tải chuẩn
Từ P2: 500 người dùng ảo (70% feed, 20% chat, 10% đăng/bình luận) cộng 500 kết nối WebSocket giữ suốt 30 phút. P1 chưa có chat: 500 người dùng ảo, 85% feed, 15% đăng/bình luận. Báo cáo số request mỗi giây đạt được và độ trễ theo từng loại, không chỉ số người dùng ảo. Lặp dưới tải với **từng** tác vụ vận hành: sao lưu đầy đủ, migration, cập nhật lần lượt, quay lui (chung khoá, không chồng nhau, Plan 3 §9), có upload ảnh sát giới hạn (và video khi đã bật), vì đó là lúc RAM cao nhất; thử thêm hai việc cùng lúc để chứng minh việc sau phải chờ khoá. Chạy trên **VPS Linux production** trong khung bảo trì với database dữ liệu giả riêng (trước ra mắt máy chưa có người dùng thật), hoặc trên VPS thuê theo giờ **cùng gói**; staging trên runner GitHub chỉ dùng cho k6 ngắn, số đo ở đó không đại diện cho production. Bài tải chạy đúng hồ sơ máy và đúng tập tính năng sẽ mở; đây là **bài nghiệm thu** ở Plan 1 §4.4, chạy mỗi lần mở rộng phạm vi (mở toàn trường theo kịch bản P1, bật chat theo kịch bản P2, bật quét ảnh và video với chúng bật). Thêm một đợt kết nối lại hàng loạt, client đọc chậm và một đợt đăng nhập dồn. **Sau ra mắt** không chạy kiểm thử tải trên production đang có người dùng: thuê theo giờ một VPS cùng cấu hình (dưới 0,1 USD mỗi giờ ở các nhà cung cấp phổ biến), dựng bằng `bootstrap.sh`, nạp dữ liệu giả, chạy kiểm thử rồi huỷ máy. Đạt khi: p95 trong ngân sách, lỗi < 0,1%, RAM < 85%, RAM ổn định (không rò rỉ), số gói presence/giây trong giới hạn thiết kế.

### 7.3. Dữ liệu test
Sinh giả bằng factory (tên, lớp, nội dung tiếng Việt). **Không dùng dữ liệu thật của học sinh** ngoài production. Ngoại lệ duy nhất: diễn tập khôi phục và chuyển máy dùng bản sao lưu thật, chạy cách ly với `APP_ENV=drill` (không email, push ra ngoài, không mở ra Internet), xoá sạch khi xong (Plan 3 §11).

### 7.4. Test cho cấu hình ba lớp (Plan 3 §13)
- **Registry**: job `settings-registry` (§6.1).
- **Hàm tính giá trị** (unit, dạng bảng): mọi tổ hợp đặt giá trị ở bốn cấp; cấp trên khoá thì thắng; phụ thuộc còn thiếu; không đọc được thì dùng giá trị an toàn; `APP_ENV=staging` hoặc `drill` ép tắt email, push ra ngoài.
- **Phân quyền**: admin trường không sửa được khoá cấp hệ thống hay của trường khác; mod nhóm chỉ sửa tính năng của nhóm mình; người dùng chỉ sửa cài đặt của mình; ghi vào khoá đã bị cấp trên khoá thì bị từ chối với mã lỗi rõ ràng.
- **Luồng ghi** (integration): sai phiên bản (If-Match) → 409; lịch sử ghi đủ giá trị cũ, mới, người sửa, lý do; khoá rủi ro cao thiếu lý do → từ chối; quay về giá trị cũ; nhập file YAML có một khoá sai → không khoá nào được áp dụng.
- **Áp dụng nóng**: đổi giá trị → mọi service nhận trong ≤ 2 s (đo trên stack CI); một lần đồng bộ chậm mang `version` cũ không ghi đè được giá trị mới (KV và client); cắt watch lâu hơn `maxStaleSeconds` thì khoá an toàn chuyển về giá trị an toàn; tắt `settings` → service vẫn phục vụ bằng giá trị cũ; xoá dữ liệu NATS KV → `settings` dựng lại từ DB; service chưa biết khoá mới thì bỏ qua, gặp giá trị sai schema thì giữ giá trị cũ.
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
