# Plan 5 — Roadmap và điều phối AI agent

> Trạng thái: BẢN NHÁP **v0.5** · Phụ thuộc: Plan 1–4, Plan 6, Plan 7
> v0.5: P0 thêm **khung cấu hình ba lớp** (biến môi trường, registry, service `settings`, NATS KV) và CI/CD theo giới hạn GitHub cho repo private (runner tự host, deploy kiểu kéo, production chỉ nhận tag có chữ ký của anh); chốt bản PostgreSQL trước khi có dữ liệu thật; P1 thêm quên mật khẩu, Turnstile, kháng nghị, email dội, trang quản trị hệ thống; quy định ai được đổi config và tính năng trên production (§4.2, §4.5); sửa tham chiếu Feature RFC thành §4.4.
> v0.5, bổ sung lần 2 (theo review của Codex CLI): P0 thêm kiểm tra ảo hoá lồng trên VPS Windows, khởi tạo từ máy trắng, phát hành bằng manifest có chữ ký, diễn tập B2 gián đoạn, đo diễn tập chuyển máy theo định nghĩa RTO; P1, P2 sửa kịch bản kiểm thử tải theo giai đoạn và cách đo RAM.
> v0.5, bổ sung lần 5 (02/12/2026, hạ cấu hình không được hạ chất lượng): hồ sơ máy chỉ còn M / L, chỉ khác tài nguyên; staging chạy đúng file stack trên Swarm một node; deploy thiếu RAM thì dừng; quét ảnh có code và test ở P1, bật khi máy ở hồ sơ L; mỗi lần mở rộng phạm vi có bài nghiệm thu trên VPS cùng gói, quyết định giữ 4 GB hay nâng 6 GB dựa vào đó (P0, P1, P2).
> v0.5, bổ sung lần 4 (02/12/2026, sau review tối ưu cấu hình của Codex CLI): thuê VPS **2 vCPU / 4 GB** (hồ sơ M) ở P0; hồ sơ máy theo giai đoạn; staging tạm trên runner của GitHub; kiểm thử tải trên VPS thuê theo giờ cùng gói trước khi mở toàn trường.
> v0.5, bổ sung lần 3 (02/12/2026, chỉ một VPS Linux): P0 bỏ phần VPS Windows và runner tự host; staging thu gọn trên cùng máy; CI chạy hết trên runner của GitHub với thiết lập an toàn cho repo public; diễn tập chuyển máy trên VPS thuê theo giờ.
> v0.4: P0 bắt đầu bằng **thuê và dựng VPS Linux production** (không còn phụ thuộc kiểm tra ảo hoá lồng); VPS Windows dựng làm staging; thêm tiêu chí diễn tập chuyển máy; thương hiệu đã chốt nên P0 làm token thật thay vì so phương án font.
> v0.3: P0 bắt đầu bằng kiểm tra ảo hoá lồng + dựng VM/Docker; **§4 điều phối viết lại chi tiết**: kênh giao tiếp, nhịp làm việc với người, hàng đợi quyết định, giới hạn việc chờ duyệt, bàn giao giữa agent, xử lý bất đồng, đo chất lượng từng agent.
> v0.2: dồn sức cho **lõi** (core) trước, tính năng nâng cao phát hành dần theo phiên bản; thêm phần **điều phối AI agent** (Claude, Codex) chi tiết; bỏ cổng pháp lý; xác minh ảnh thẻ để sau.

## 1. Nguyên tắc

1. **Gốc vững trước**: P0–P2 là lõi (hạ tầng, tài khoản, nhóm/phân quyền, nội dung, feed, media, nhắn tin, realtime). Không làm tính năng nâng cao khi lõi chưa đạt tiêu chí.
2. **Tiến độ đo bằng tiêu chí, không bằng ngày.**
3. **Mỗi giai đoạn kết thúc bằng bản chạy thật** cho nhóm thử nghiệm.
4. **Tính năng nâng cao là "gói tính năng"** cắm vào điểm mở rộng của lõi (Plan 1 §5), phát hành sau công tắc `release.<tên>` của lớp tính năng (Plan 3 §13.4), từng phiên bản một.
5. **Thiết kế giao diện được duyệt trước khi làm màn hình** (Plan 2 §15).

## 2. Các giai đoạn

### P0 — Nền móng
**Kết quả**: khung chạy end-to-end trên VPS, CI/CD, giám sát, sao lưu, bộ kit cho agent.

| Hạng mục | Nội dung |
|---|---|
| Agent kit | Đóng gói rule/skill/docs theo Plan 7 (bước đầu tiên, trước khi viết code nghiệp vụ) |
| Monorepo | pnpm + Turborepo, `packages/contracts`, `service-kit` (gồm `defineEnv`, `SettingsClient`), `db-kit`, `testing`, generators |
| Kiểm tra runtime | Trước khi viết service: xác nhận bản ổn định thực tế của Node, NestJS, Next.js lúc đó; build một image thử trên `node:26-bookworm-slim` nạp đủ module native (uWebSockets.js, sharp, argon2, onnxruntime-node) và chạy smoke test. Module nào chưa hỗ trợ thì ghim bản Node trước đó; ghi kết quả vào ADR |
| Service mẫu | Một service "mẫu vàng" (golden template) đầy đủ: phân lớp, outbox, consumer, health, trace, test; generator sinh service mới từ mẫu này |
| Hạ tầng | **Bước 0: thuê VPS Linux** theo yêu cầu ở Plan 1 §4.4, kiểm tra `systemd-detect-virt` → dựng bằng `ops/hosts/linux/bootstrap.sh` + `verify.sh` (Plan 3 §7.3) → stack production (PostgreSQL, NATS, Valkey, Caddy, cloudflared, Alloy) + deploy agent. Chốt **PostgreSQL 18 hay 19** trước khi có dữ liệu thật (Plan 1 §4.3); khởi tạo theo trình tự từ máy trắng bằng `bootstrap-production` (Plan 3 §7.10). **Hồ sơ máy** M / L (`profile-m.env`, `profile-l.env`: chỉ khác tài nguyên, mọi thành phần chạy ở mọi hồ sơ, Plan 1 §4.4); ngân sách RAM theo service trong `ops/budgets/`, đo RAM thật từng container ở hồ sơ M bằng cgroup. Staging là Swarm một node dựng tạm trên runner của GitHub với đúng file stack (`release-staging`, hằng đêm, Plan 3 §7.4). VPS Windows không có việc gì ở P0 |
| Cấu hình ba lớp | Schema env cho mọi service (`defineEnv`; sinh `.env.example` và `env-catalog.md`); registry config và tính năng trong `contracts` với các mục ban đầu; service `settings` (API ghi, kiểm tra, lịch sử, outbox, ghi NATS KV); `SettingsClient` (tải lúc khởi động, theo dõi thay đổi, giá trị an toàn khi lỗi). Ở P0 chỉnh qua API có test; giao diện ở P1 (Plan 3 §13) |
| CI/CD | Thiết lập cho repo public (duyệt workflow của người ngoài, quyền token chỉ đọc, action ghim SHA, secret scanning, CodeQL, Plan 3 §9 bước 0); toàn bộ cổng chất lượng ở Plan 6, mọi job trên runner của GitHub; image phát hành build trên runner của GitHub và ghi manifest digest; staging tạm trên runner của GitHub hằng đêm theo `main` và trên mỗi PR phát hành (`release-staging` đỏ thì không merge); deploy agent tự kéo bản mới, production chỉ chạy digest trong manifest của commit có tag mang chữ ký của anh, khoá tin cậy nằm trên máy chủ; deploy từng service một kiểu `start-first`, kiểm tra RAM và kết nối DB trước mỗi service (thiếu thì dừng và báo, không tự `stop-first`), smoke test lỗi thì quay lui cả bản phát hành (Plan 3 §9). Bật ruleset bảo vệ `main` (miễn phí vì repo public) và `main-guard` |
| Quan sát | Log, trace xuyên service, cảnh báo về Telegram/email; theo dõi hạn mức Grafana Cloud, GitHub Actions, R2, cảnh báo ở 70% |
| Sao lưu | Backup + WAL lên B2, **một lần diễn tập khôi phục thành công**; diễn tập B2 gián đoạn (chặn mạng tới B2 trên máy diễn tập thuê theo giờ: WAL không bị bỏ, cảnh báo đến, Plan 3 §11); diễn tập mất volume NATS (phát lại outbox) |
| Thiết kế | Token theo thương hiệu đã chốt (Xanh đồng phục, Lexend + font hệ thống, màu trạng thái, font hiển thị theo vai trò ở Plan 2 §3.2), bảng tham chiếu, Storybook với component nền |

**Tiêu chí hoàn thành**: VPS Linux khởi động lại thì stack tự chạy lại và khoẻ trong 5 phút; `verify.sh` xác nhận không có cổng nào mở ra Internet ngoài Tailscale; **diễn tập chuyển máy** thành công một lần theo runbook "VPS Linux chết hẳn" (thuê VPS theo giờ, dựng bằng `bootstrap.sh`, khôi phục production, smoke test đạt, ghi thời gian từng bước theo định nghĩa RTO ở Plan 3 §11, trong mục tiêu ≤ 4 giờ, rồi huỷ máy); ở hồ sơ M, một lần sao lưu đầy đủ, một migration và một lần deploy (tuần tự, chung khoá) đều chạy xong mà RAM máy vẫn dưới 85%, và thử chạy chồng hai việc thì việc sau phải chờ khoá; một request đi qua Cloudflare → Caddy → gateway → service mẫu → NATS → service khác, thấy trọn trace trên Grafana Cloud; CI xanh; đã thử deploy không downtime và khôi phục từ backup; cảnh báo nhận được khi tắt thử một service; đổi một khoá config qua API thì mọi service áp dụng trong ≤ 2 s, có lịch sử và quay lại được; thiếu một biến môi trường bắt buộc thì service không khởi động và in đúng tên biến, không in giá trị; tag không có chữ ký hợp lệ bị deploy agent từ chối, và image bị đẩy đè lên cùng tag trên GHCR không được chạy (thử thật cả hai); quay lui cả bản phát hành theo manifest cũ chạy được; `release-staging` chạy đúng `docker-stack.yml` + `profile-m.env` trên Swarm một node, và deploy agent dừng khi schema production khác `source_schema` của manifest (thử thật); tắt một trong hai `cloudflared` dưới tải không làm rớt request; Valkey tắt hay đầy thì dò mật khẩu vẫn bị chặn; agent làm thử 3 task mẫu với kit và đạt yêu cầu review.

### P1 — Lõi xã hội
| Service | Nội dung |
|---|---|
| `identity` | Email + mật khẩu, Google, OTP email (bật/tắt), quên mật khẩu, Turnstile, xác thực hai bước bắt buộc cho admin và mod, refresh token xoay vòng, xoay khoá ký JWT, phiên/thiết bị, tải dữ liệu của tôi, xoá tài khoản + nhật ký xoá |
| `community` | Hồ sơ, loại tài khoản + năng lực, nhóm (trường/khối/lớp/CLB), không gian, **role/tag/huy hiệu/ghi đè quyền** (gồm `MANAGE_SCHOOL_SETTINGS`), theo dõi/bạn bè/chặn |
| `content` | Bài viết, bình luận 2 cấp, cảm xúc, confession (đăng ngay + tách danh tính), feed (fan-out khi đọc + audience keys), số đếm gộp ghi |
| `media` | Upload trực tiếp R2, hai bucket công khai/riêng tư, xử lý ảnh, xoá EXIF, quét ảnh nhạy cảm (code và test xong ở P1, staging hằng đêm chạy với quét bật; bật trên production khi máy ở hồ sơ L, Plan 1 §4.4), xoá cache CDN khi xoá ảnh, StoragePool |
| `notification` | Trong app, Web Push, email; cài đặt theo loại; xử lý email dội và huỷ đăng ký (List-Unsubscribe) |
| `moderation` | Báo cáo gộp thành hồ sơ, **giữ bằng chứng** (nội dung bị báo cáo không mất khi tác giả xoá), hàng đợi, xử lý theo bậc, **kháng nghị**, hàng đợi ảnh nhạy cảm, nhật ký kiểm toán |
| `settings` | Trang quản trị Config, tính năng ở bốn cấp, tình trạng hệ thống, lịch sử, xuất/nhập YAML (Plan 2 §8.11) |
| `gateway` | Định tuyến, gộp dữ liệu, rate limit, kiểm tra quyền từ cache |
| `web` | Design system v1 đã duyệt; màn hình tài khoản, feed, bài viết, confession, nhóm, hồ sơ, thông báo, mod, cài đặt (dựng từ registry), quản trị hệ thống |

**Tiêu chí**: 5–10 người dùng thử 2 tuần không lỗi nghiêm trọng; bộ test phân quyền (ma trận role × quyền × không gian) đạt 100%; bộ test tính giá trị tính năng (khoá, kế thừa, giá trị an toàn khi lỗi) đạt 100%; sau một lần khôi phục **bản sao lưu cũ hơn lần xoá**, không tài khoản đã xoá nào "sống lại"; trước khi mở toàn trường, **bài nghiệm thu** ở Plan 1 §4.4 đạt trên **VPS thuê theo giờ cùng gói với máy production** (không phải trên runner GitHub): kịch bản P1 (85% feed, 15% đăng/bình luận, chưa có chat; Plan 6 §7.2) ở 100 request/giây thực tới origin, upload ảnh sát giới hạn, lặp dưới tải với từng tác vụ sao lưu đầy đủ, migration, cập nhật lần lượt, quay lui; có bảng RAM đo được theo từng container và quyết định **giữ 2 vCPU / 4 GB hay nâng 4 vCPU / 6 GB trước khi mở toàn trường** (Plan 1 §4.4).

### P2 — Nhắn tin và realtime
`messaging` (1-1, nhóm, seq, đã nhận/đã xem gộp ghi, thu hồi, ảnh), `realtime` (uWebSockets.js, đăng ký presence theo màn hình, đang gõ, đồng bộ `pts`), push khi offline, yêu cầu tin nhắn từ người lạ.

**Tiêu chí**: k6 theo kịch bản chuẩn (500 người dùng ảo gồm 20% chat, cộng 500 kết nối WebSocket giữ suốt 30 phút) đạt ngân sách, tin nhắn p95 ≤ 300 ms; test mất mạng/đổi mạng không mất, không trùng tin; RAM `realtime` ≤ 10 KB **chi phí biên** mỗi kết nối (chênh lệch RSS giữa 0 và 1.000 kết nối, chia 1.000), báo kèm RSS tổng, độ dài hàng đợi gửi và tốc độ kết nối lại; vòng đời phiên WebSocket (hết hạn, xác thực lại, bị thu hồi) đúng bảng ở Plan 3 §5.6; presence không tạo bão sự kiện (đo số gói/giây khi 500 người online); trước khi bật chat cho toàn trường, bài nghiệm thu ở Plan 1 §4.4 chạy lại với kịch bản P2 trên VPS cùng gói, không đạt thì nâng hồ sơ máy trước khi bật.

### P3 — Story và nội dung tạm thời
Story 24 giờ (ảnh/video ngắn, người xem, bạn thân, 4 kiểu chữ ở Plan 2 §8.6), bài tự xoá, ảnh xem một lần.

**Tiêu chí**: nội dung hết hạn không lấy được qua bất kỳ API/URL nào ngay khi hết hạn (test tự động); bản ghi và file bị xoá thật trong vòng 2 giờ sau hạn (chờ 1 giờ cho báo cáo gửi sát giờ, Plan 3 §5.4), trừ bản đang giữ làm bằng chứng; xử lý video không đẩy p95 API vượt ngân sách.

### P4 — Tiện ích học đường
`campus`: tin trường (tài khoản trường + crawler), thời khoá biểu (Excel theo mẫu, file gốc, nhập lưới, đóng góp + duyệt), đánh giá giáo viên (ẩn danh/công khai), quán ăn + bản đồ.

**Tiêu chí**: crawler chạy ổn 2 tuần; ít nhất một khối có TKB đầy đủ; bản đồ tải ≤ 3 s trên 4G.

### P5+ — Gói tính năng nâng cao (phát hành dần)
Mỗi gói đi qua quy trình **Feature RFC** (§4.4) và công tắc phát hành `release.<tên>` (Plan 3 §13.4):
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

| Vai trò | Ai | Việc | Không được |
|---|---|---|---|
| **Chủ dự án** | Anh | Duyệt plan, RFC, thiết kế, ADR; trả lời hàng đợi quyết định; review cuối và merge; **ký tag phát hành** để duyệt deploy production; đổi config và tính năng trên production | — |
| **Điều phối (orchestrator)** | Claude (trong project này) | Biến plan/RFC thành issue, lập đồ thị phụ thuộc, giao việc, theo dõi bảng, gom câu hỏi cho anh, viết bản tóm tắt định kỳ, cập nhật kit | Tự merge; tự quyết thay anh ở các cổng (§4.5) |
| **Implementer** | Claude Code hoặc Codex | Làm đúng một issue trên một nhánh/worktree riêng, tự kiểm tra (Plan 6 §3), mở PR có bằng chứng | Sửa ngoài phạm vi issue; nới lỏng test; đổi hợp đồng kiểu phá vỡ |
| **Reviewer** | **Agent khác model** với implementer | Review theo checklist, chạy lại test, phân loại nhận xét | Viết lại PR theo ý mình; duyệt thay anh |
| **QA** | Claude hoặc Codex | E2E, kiểm thử tải, hồi quy trước phát hành, kiểm tra trên staging | — |

Phân công mặc định ban đầu (điều chỉnh theo số đo ở §4.9): Claude làm điều phối, frontend/thiết kế và tài liệu; Codex làm phần lớn backend; review luôn chéo.

### 4.2. Kênh giao tiếp (mỗi loại thông tin một nơi, không lẫn)

| Thông tin | Nơi duy nhất | Ghi chú |
|---|---|---|
| Việc cần làm, tiến độ | **GitHub Issues + Projects** | Nguồn sự thật cho trạng thái công việc |
| Thảo luận kỹ thuật về một thay đổi | **Pull Request** | Mọi nhận xét review, trả lời, bằng chứng test |
| Quyết định của anh | **Hàng đợi quyết định** (issue nhãn `needs-owner`) + chat project này | Mỗi quyết định ghi lại kết quả trong issue để agent sau đọc được |
| Quyết định kiến trúc | **ADR** trong `docs/adr/` | Agent không làm trái ADR; muốn đổi phải đề xuất ADR mới |
| Kiến thức lâu dài (quy ước, bài học) | **Agent kit** (`AGENTS.md`, `docs/`) | Cập nhật qua PR |
| Bàn giao giữa các phiên/agent | **Ghi chú bàn giao** trong issue (§4.6) | Không dựa vào "trí nhớ" của agent |
| Giá trị config, tính năng đang chạy | **Trang quản trị** (lịch sử lưu trong `settings`, Plan 3 §13) | Agent muốn đổi giá trị trên production thì đưa vào hàng đợi quyết định; đổi giá trị mặc định thì mở PR |

### 4.3. Nhịp làm việc với người (anh là điểm nghẽn có chủ đích, nên phải tiết kiệm sự chú ý của anh)

- **Gom câu hỏi**: agent không hỏi lẻ tẻ. Câu hỏi chặn việc → tạo mục trong hàng đợi quyết định, có **bối cảnh ngắn, các phương án, đề xuất, hệ quả**; agent chuyển sang việc khác không bị chặn trong lúc chờ.
- **Bản tóm tắt hằng ngày** (điều phối gửi buổi tối giờ Việt Nam): đã xong gì, PR nào chờ anh, quyết định nào chờ anh (xếp theo mức độ chặn), rủi ro mới. Đọc trong 2–3 phút.
- **Rà soát hằng tuần** (15–30 phút): tiến độ giai đoạn, số đo chất lượng (§4.9), điều chỉnh ưu tiên, cập nhật kit.
- **Mức khẩn**: chỉ báo ngay (không chờ bản tóm tắt) khi production lỗi, lỗ hổng bảo mật, hoặc nguy cơ mất/lộ dữ liệu.
- **Giới hạn việc chờ duyệt (WIP)**: tối đa **3 PR chờ anh review** cùng lúc. Đạt giới hạn thì agent không mở PR mới mà chuyển sang viết test, tài liệu, hoặc review chéo — tránh dồn hàng chục PR cho anh.
- **PR rủi ro thấp được duyệt nhanh**: thay đổi chỉ gồm tài liệu, test, hoặc nâng bản vá phụ thuộc đã qua CI và review chéo → anh có thể duyệt theo lô trong bản tóm tắt.

### 4.4. Tài liệu điều khiển công việc

| Tài liệu | Khi nào | Ai viết | Ai duyệt |
|---|---|---|---|
| Plan (bộ này) | Định hướng | Claude + anh | Anh + Claude |
| ADR | Mỗi quyết định kiến trúc | Agent đề xuất | Anh |
| Feature RFC | Mỗi tính năng/gói mới: vấn đề, phạm vi, service sở hữu, dữ liệu, sự kiện, quyền, UI, hiệu năng, test, trường hợp biên | Điều phối | Anh |
| Issue | Một đơn vị việc | Điều phối | Anh xem lướt; issue nhãn `sensitive` cần anh duyệt trước khi bắt đầu |

### 4.5. Cổng bắt buộc có anh (RACI rút gọn)

| Việc | Agent tự làm | Cần anh duyệt trước |
|---|---|---|
| Code trong phạm vi issue, test, tài liệu | ✓ | |
| Merge vào `main` | | ✓ |
| Deploy production | | ✓ (anh ký tag `vX.Y.Z`; agent chỉ chuẩn bị changelog và ghi chú phát hành) |
| Thêm thư viện mới | | ✓ (một dòng lý do) |
| Đổi hợp đồng kiểu phá vỡ, migration xoá/đổi cột có dữ liệu | | ✓ |
| Chạm vùng nhạy cảm (Plan 6 §4.4) | Làm được | ✓ review kỹ |
| Đổi ADR, đổi quy tắc trong kit | Đề xuất | ✓ |
| Nới lỏng/xoá test, hạ ngân sách hiệu năng | | ✓ |
| Thao tác trên dữ liệu production | | ✓ (và chỉ qua script đã review) |
| Thêm khoá config, tính năng, biến môi trường vào registry; đổi giá trị mặc định | ✓ (qua PR như code) | |
| Đổi config, tính năng trên staging | ✓ (ghi lý do, có lịch sử) | |
| Đổi config, tính năng trên production | | ✓ (agent không có tài khoản admin production) |

### 4.6. Bàn giao giữa agent và giữa các phiên
Agent không nhớ gì giữa các phiên, nên mọi bối cảnh phải nằm trong repo/issue:
- **Đầu phiên**: đọc `AGENTS.md`, `AGENTS.md` của service, issue, ADR liên quan, ghi chú bàn giao gần nhất.
- **Cuối phiên hoặc khi dừng giữa chừng**: viết **ghi chú bàn giao** vào issue theo mẫu: đã làm, chưa làm, quyết định đã đưa ra và lý do, giả định chưa kiểm chứng, lệnh để tiếp tục, rủi ro.
- **Chuyển PR từ implementer sang reviewer**: mô tả PR theo mẫu (Plan 6 §4.2) là bản bàn giao; reviewer không cần hỏi lại implementer mới hiểu được thay đổi.

### 4.7. Kích thước task, mẫu issue, thứ tự thay đổi chéo service
- Một task = một use case, một endpoint, một màn hình hoặc một thay đổi hạ tầng; thường ≤ 400 dòng (không tính file sinh tự động); chỉ chạm một service/package; không gộp refactor với tính năng.
- Mẫu issue (`.github/ISSUE_TEMPLATE/task.yml`): Bối cảnh · Phạm vi (làm / không làm / thư mục được sửa) · Hợp đồng liên quan · Hành vi (Given/When/Then, kể cả lỗi và trường hợp biên từ Plan 4 §14) · Quyền · Hiệu năng (ngân sách, truy vấn, index) · Tiêu chí nghiệm thu (test bắt buộc, ảnh chụp) · Tài liệu cần đọc.
- **Hợp đồng trước**: (1) PR thêm DTO/sự kiện vào `contracts` → (2) PR phía cung cấp → (3) PR phía sử dụng → (4) PR dọn phần cũ.

### 4.8. Làm song song và xử lý xung đột
- Mỗi agent một **git worktree/nhánh**: `feat/<service>/<số-issue>-<tên-ngắn>`.
- **Khoá theo issue**: issue được gán = đang có người làm; điều phối không giao hai issue cùng sửa một module cùng lúc.
- Vùng chung (`packages/contracts`, `service-kit`, `ops/stack`) chỉ một PR mở cùng lúc, merge ưu tiên.
- File sinh tự động không sửa tay; xung đột thì sinh lại.
- **Bất đồng giữa implementer và reviewer**: tối đa **2 vòng** trao đổi trên PR. Chưa thống nhất → reviewer viết tóm tắt hai quan điểm + đề xuất vào hàng đợi quyết định; anh quyết, kết quả ghi vào kit nếu là quy tắc chung.
- **Agent bị kẹt** (cùng một lỗi sau 3 lần thử, hoặc vượt gấp đôi ước lượng): dừng, viết ghi chú bàn giao, gắn nhãn `blocked`, điều phối quyết định chia nhỏ task hoặc hỏi anh.

### 4.9. Đo chất lượng để cải thiện cách phối hợp
Điều phối theo dõi theo từng agent và từng loại việc:
- Thời gian từ nhận issue đến merge; số vòng review; tỉ lệ PR bị trả lại.
- Lỗi lọt qua review (phát hiện sau merge) theo loại: phân quyền, ẩn danh, hiệu năng, UI, test thiếu.
- Nhận xét review lặp lại ≥ 2 lần → thành quy tắc mới trong kit hoặc lint rule.
Số đo được đưa vào rà soát hằng tuần để điều chỉnh phân công (ví dụ agent nào hay sót phân quyền thì không giao task nhạy cảm, hoặc bổ sung skill).

### 4.10. Khi nào agent phải dừng lại và hỏi
- Yêu cầu mơ hồ hoặc mâu thuẫn với plan/ADR.
- Cần sửa ngoài thư mục được phép, thêm thư viện, đổi hợp đồng kiểu phá vỡ, đổi schema bảng có dữ liệu.
- Test chỉ xanh khi nới lỏng/xoá test.
- Phát hiện lỗ hổng bảo mật, rò rỉ danh tính ẩn danh, hoặc dữ liệu bị lộ.

### 4.11. Vòng đời một task
```
Issue "Sẵn sàng" → điều phối giao → agent đọc kit + issue → worktree → code + test
→ tự kiểm tra (Plan 6 §3) → PR draft → CI xanh → Ready → review chéo (≤ 2 vòng)
→ anh review (tối đa 3 PR chờ cùng lúc) → merge squash → staging hằng đêm
→ QA kiểm tra → gom vào bản phát hành → anh ký tag → máy chủ production tự kéo và deploy
```

## 5. Quản lý tiến độ
- GitHub Projects: `Backlog → Sẵn sàng → Đang làm → Review → Xong`. Issue chỉ vào "Sẵn sàng" khi điền đủ mẫu.
- Mỗi giai đoạn một milestone; đóng khi đạt tiêu chí và anh xác nhận.
- Cuối mỗi giai đoạn: rà soát ngắn → cập nhật plan/kit (Plan 7 §6), tăng phiên bản.
- Phiên bản phát hành theo SemVer, có changelog sinh từ Conventional Commits.

## 6. Việc ngay sau khi plan được duyệt
1. **Thuê VPS Linux** theo bảng yêu cầu ở Plan 1 §4.4 (KVM, Ubuntu Server LTS, **2 vCPU / 4 GB**, nhà cung cấp cho thuê cùng gói theo giờ và nâng gói tại chỗ được).
2. Ghi ADR-0001…0014.
3. Đóng gói **agent kit** (Plan 7) và chạy thử với 3 task mẫu.
4. Mua tên miền sớm (dự kiến `lttcfs.xyz`, để tên miền có thời gian "già" trước khi gửi email OTP), cấu hình Cloudflare (Tunnel, Turnstile), tạo **hai bucket R2** (công khai, riêng tư) và bucket B2, tài khoản Grafana Cloud.
5. Áp thiết lập cho repo public và bật ruleset bảo vệ `main` (Plan 3 §9 bước 0, bước 6); đổi nhánh mặc định của repo sang `main`; tạo khoá SSH ký tag của anh; khoá công khai được nạp vào `/etc/ltt/allowed_signers` trên máy chủ (và trên máy thay thế khi dựng) lúc khởi tạo (Plan 3 §7.10), không nằm trong repo.
6. Điều phối tạo bộ issue cho P0.
