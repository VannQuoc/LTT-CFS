# Plan 7 — Bộ kit cho AI agent (rule, skill, docs)

> Trạng thái: BẢN NHÁP **v0.4** · Thực hiện **sau khi toàn bộ plan được duyệt**, là bước đầu tiên của P0.
> v0.4: `infrastructure.md` theo mô hình VPS Linux (production) + VPS Windows (staging); thêm skill `host-bootstrap`; `new-service` bỏ phần WinSW.
> v0.3: thêm skill cho Docker/stack và ghi chú bàn giao; thêm `docs/architecture/edge-cases.md` (ma trận trường hợp biên) và quy trình điều phối.
> Mục tiêu: khi Claude hoặc Codex mở repo, chúng có **đủ ngữ cảnh để làm đúng ngay lần đầu và nhất quán với nhau**. Thiếu ngữ cảnh là nguyên nhân số một khiến agent tạo ra code lệch kiến trúc, lệch phong cách, hoặc "chế" lại thứ đã có.

## 1. Nguyên tắc thiết kế kit

1. **Một nguồn sự thật**: quy tắc viết một lần trong `AGENTS.md` + `docs/`; `CLAUDE.md` import lại, không chép.
2. **Ngắn ở gốc, chi tiết ở nơi cần**: `AGENTS.md` gốc ngắn gọn (bản đồ + quy tắc bất biến); chi tiết nằm trong `AGENTS.md` của từng service và trong skill, agent chỉ đọc khi cần → tiết kiệm ngữ cảnh.
3. **Quy tắc quan trọng phải có cưỡng chế**: lint rule, test kiến trúc, hook, job CI. Tài liệu chỉ giải thích "vì sao".
4. **Ví dụ cụ thể hơn mô tả trừu tượng**: mỗi quy ước có một ví dụ code thật trỏ tới service mẫu vàng.
5. **Generator thay cho chép tay**: tạo service/endpoint/sự kiện/migration/màn hình bằng lệnh sinh khung → mọi thứ cùng một hình dạng.
6. **Kit có phiên bản và được kiểm thử** (§5).

## 2. Cấu trúc

```
AGENTS.md                         # gốc: bản đồ repo, lệnh, quy tắc bất biến, "không được làm", khi nào phải hỏi
CLAUDE.md                         # @AGENTS.md + phần riêng cho Claude Code (skill, subagent, hook)
services/<svc>/AGENTS.md          # trách nhiệm service, dữ liệu sở hữu, sự kiện phát/nghe, quyền liên quan, lệnh test riêng
services/<svc>/CLAUDE.md          # @AGENTS.md
apps/web/AGENTS.md                # quy tắc frontend, design system, câu chữ
packages/contracts/AGENTS.md      # quy tắc tương thích ngược, đặt tên sự kiện, registry quyền

docs/
  plan/                           # bộ plan đã duyệt (bản chốt)
  adr/                            # quyết định kiến trúc
  architecture/
    service-map.md                # service, trách nhiệm, phụ thuộc
    event-catalog.md              # mọi sự kiện: subject, schema, ai phát, ai nghe (sinh tự động từ contracts)
    permissions.md                # registry cờ quyền, thuật toán tính, role mặc định (sinh một phần tự động)
    data-ownership.md             # bảng nào thuộc service nào
    glossary.md                   # thuật ngữ Việt ↔ tên trong code (nhóm=group, không gian=space, cảm xúc=reaction…)
    edge-cases.md                 # ma trận trường hợp biên (từ Plan 4 §14), mỗi dòng trỏ tới test
    infrastructure.md             # VPS Linux (production) và VPS Windows (staging), sơ đồ mạng, ngân sách RAM, quy tắc chạy được trên cả hai
  process/
    orchestration.md              # vai trò, kênh giao tiếp, cổng duyệt, WIP, bàn giao (Plan 5 §4)
    handoff-template.md           # mẫu ghi chú bàn giao
  conventions/
    code-style.md  naming.md  api.md  events.md  database.md  errors.md
    logging.md  testing.md  performance.md  security.md
  design/
    principles.md                 # định hướng thẩm mỹ, checklist chống "AI slop"
    tokens.md  components.md  copy.md (bảng thuật ngữ + giọng văn)
  runbooks/                       # vận hành, sự cố

.claude/
  settings.json                   # quyền công cụ, hook format/lint/typecheck
  skills/<tên>/SKILL.md
  agents/                         # reviewer.md, test-writer.md, migration-reviewer.md, ui-reviewer.md, perf-reviewer.md
.codex/                           # cấu hình tương đương cho Codex (xác minh theo tài liệu Codex khi đóng gói)
.github/
  ISSUE_TEMPLATE/ (task.yml, feature-rfc.yml, bug.yml)
  PULL_REQUEST_TEMPLATE.md
  CODEOWNERS
  workflows/
tools/generators/                 # sinh khung code
```

## 3. Nội dung `AGENTS.md` gốc (khung)

1. **Dự án là gì** (3–5 dòng) và đối tượng người dùng.
2. **Bản đồ repo** + bảng service.
3. **Lệnh**: cài đặt, chạy dev toàn bộ/một service, test, lint, sinh client, sinh khung.
4. **Quy tắc bất biến** (tóm tắt, mỗi dòng trỏ tới tài liệu chi tiết):
   - Không đọc DB của service khác; giao tiếp qua contracts/sự kiện.
   - Sự kiện qua outbox; consumer idempotent.
   - Contracts chỉ thêm, không phá.
   - Phân lớp domain/application/infrastructure/http.
   - Tính năng mới dùng điểm mở rộng (registry), không thêm `if` theo loại vào lõi.
   - Mọi endpoint khai báo cờ quyền.
   - Không lộ danh tính ẩn danh, không log dữ liệu nhạy cảm.
   - UI dùng token, một font, một bộ icon, theo checklist chống "AI slop".
5. **Không được làm**: sửa file sinh tự động; tắt/xoá test để CI xanh; thêm thư viện ngoài danh sách được phép mà không hỏi; commit bí mật; chạy migration phá vỡ.
6. **Khi nào phải dừng lại và hỏi** (Plan 5 §4.6).
7. **Quy trình tự kiểm tra và Definition of Done** (trỏ tới Plan 6).

## 4. Danh sách skill

| Skill | Dùng khi | Nội dung chính |
|---|---|---|
| `write-task-spec` | Planner tạo issue | Mẫu issue, cách chia task, xác định phụ thuộc |
| `write-feature-rfc` | Đề xuất tính năng mới | Mẫu RFC, bảng quyết định "module mới hay service mới" |
| `new-service` | Tạo service | Chạy generator, đăng ký vào Caddy, file stack, CI; AGENTS.md của service |
| `new-endpoint` | Thêm API | Contract → use case → controller → quyền → test → sinh client |
| `new-event` | Thêm sự kiện | Schema, outbox, consumer, inbox, cập nhật event catalog |
| `db-migration` | Đổi schema | Mở rộng → di chuyển → thu hẹp, index, EXPLAIN, seed |
| `permission-flag` | Thêm cờ quyền | Cấp bit mới, cập nhật role mặc định, ma trận test |
| `extension-point` | Thêm loại bài/đính kèm/thông báo/loại tài khoản | Cách đăng ký vào registry thay vì sửa lõi |
| `ui-component` | Thêm component | Token, Radix, Storybook đủ trạng thái, a11y, chống "AI slop" |
| `ui-screen` | Thêm màn hình | Route, dữ liệu, 4 trạng thái, ảnh chụp 390/1280 sáng/tối, câu chữ |
| `realtime-feature` | Đụng tới WebSocket | Giao thức, đăng ký theo nhu cầu, gộp lô, đồng bộ `pts` |
| `write-tests` | Viết test | Tầng nào cho việc gì, factory dữ liệu, bộ test bất biến |
| `e2e-flow` | Thêm luồng E2E | Playwright, dữ liệu, ổn định (không phụ thuộc thời gian) |
| `perf-check` | Đụng đường nóng | k6 smoke, đọc trace, ghi số trước/sau |
| `review-pr` | Review chéo | Checklist Plan 6 §4.3, cách phân loại nhận xét |
| `host-bootstrap` | Dựng hoặc sửa máy chủ | Sửa `ops/hosts/linux/bootstrap.sh`/`verify.sh` hoặc `ops/hosts/windows/`, chạy lại được, không publish cổng, kiểm tra trên staging trước |
| `docker-service` | Thêm/sửa service trong stack | Dockerfile mẫu, giới hạn RAM, healthcheck, update_config, secret, mạng overlay |
| `handoff` | Dừng giữa chừng hoặc kết thúc phiên | Viết ghi chú bàn giao theo mẫu; đọc ghi chú khi nhận việc |
| `owner-question` | Cần anh quyết định | Mẫu câu hỏi gom: bối cảnh, phương án, đề xuất, hệ quả; chuyển sang việc khác trong lúc chờ |
| `release-deploy` | Phát hành | Tag, changelog, `docker stack deploy`, theo dõi cập nhật lần lượt, rollback |
| `incident` | Sự cố production | Runbook, thu thập log/trace, postmortem |

Mỗi skill gồm: khi nào dùng, các bước, ví dụ trỏ tới service mẫu vàng, lỗi hay gặp, checklist hoàn thành.

## 5. Kiểm thử kit trước khi dùng thật

1. Chọn 3 task mẫu đại diện: một endpoint có phân quyền, một sự kiện chéo service, một màn hình UI.
2. Giao cho cả Claude và Codex làm độc lập chỉ với kit (không giải thích thêm).
3. So sánh với tiêu chí: đúng kiến trúc, đúng quy ước, đủ test, UI theo design system, PR có bằng chứng.
4. Chỗ nào agent làm sai hoặc hỏi lại → bổ sung kit → chạy lại đến khi cả hai đạt.

## 6. Bảo trì kit
- Kit có phiên bản (ghi trong `AGENTS.md`), đổi qua PR như code, anh duyệt.
- Mỗi ADR mới, mỗi postmortem, mỗi lỗi review lặp lại từ 2 lần trở lên → cập nhật kit.
- Cuối mỗi giai đoạn roadmap: rà soát kit (Plan 5 §5).
- `event-catalog.md`, `permissions.md` sinh tự động từ `contracts` trong CI để không bao giờ lệch code.
