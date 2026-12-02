# Review của Codex CLI: hạ cấu hình mà không hạ chất lượng (v0.5)

> Ngày: 02/12/2026 · Bản được đọc: commit `d6ff465` (nhánh `claude/project-thread-c65wjo`, có `fab5859` và `1d52d55` trong lịch sử) · Chạy bằng `codex exec --sandbox read-only` (codex-cli 0.172.0) trên máy của chủ dự án, chỉ đọc.
> Bối cảnh: chủ dự án yêu cầu "Hạ cấu hình xuống không đồng nghĩa với việc giảm chất lượng code xuống, làm lại để plan luôn là ổn nhất, thảo luận lại với codex và chốt phương án cuối cùng". Claude gửi Codex 7 chỗ mình thấy lượt giảm cấu hình đã làm giảm chất lượng (Q1–Q7) và 7 đề xuất sửa (C1–C7), nhờ Codex phản biện, tìm thêm chỗ khác và tính lại ngân sách RAM khi không đánh đổi.
> Dưới đây là nguyên văn câu trả lời cuối của Codex. Cách Claude áp dụng nằm ở `ra-soat-v0.5.md` §12.

---

**Chốt: giữ VPS 2 vCPU / 4 GiB để phát triển và thử tải. Chưa duyệt mở toàn trường trên cấu hình này.** Giữ Next.js standalone, Valkey, realtime và worker ảnh trong cùng kiến trúc. Với giới hạn ảnh 40 MP của bản trước, hai connector và đủ chỗ cho `start-first`, ngân sách thiết kế là **3.742 MiB**, vượt **261 MiB** so với ngưỡng 85%. **4 vCPU / 6 GiB** là mức tối thiểu tôi đề xuất để lập kế hoạch mở toàn trường nếu máy đã thuê trượt cổng nghiệm thu. Cả hai mức vẫn cần số đo. Repo hiện chỉ có plan. Tôi đã đối chiếu `fab5859` với `HEAD` và giữ nguyên file.

## 1. Kết luận từng điểm Q1–Q7

| Mục | Kết luận và bằng chứng |
|---|---|
| **Q1. Hồ sơ S đổi kiến trúc** | **Đồng ý.** Plan 2 §5 ghi «từ hồ sơ M mới chạy Next.js `output: 'standalone'`»; Plan 3 §7.7 ghi «không chạy ở S» và «mỗi tiến trình dùng cache nhỏ có trần 2–4 MB»; Plan 1 §4.4 liệt kê «chat và `realtime`, Valkey» trong cột tắt. Cùng mã nguồn vẫn phải kiểm thử hai kiểu render và hai đường truy cập cache. Static export cũng mất ISR và các route handler cần request runtime. [Next.js](https://nextjs.org/docs/app/guides/static-exports) |
| **Q2. Chống dò mật khẩu có hai đường** | **Đồng ý một phần.** Plan 3 §7.7 chỉ định rõ cho S rằng «bộ đếm chống dò mật khẩu nằm trong DB của `identity`». §5.13 đặt rate limit chung trong Valkey, còn Plan 4 §8 ghi `rl:{action}:{key}` và «mọi khoá đều có thể bị đuổi». Có căn cứ về nguy cơ eviction làm mất bộ đếm rate limit. Plan chưa chỉ rõ khoá chống dò hoặc khoá tài khoản riêng của M/L nằm ở đâu. Rate limit Valkey và `allkeys-lru` đã có ở `fab5859`. Lượt này thêm ngoại lệ cho S và hạ `maxmemory` của M từ 256 xuống 64 MB. |
| **Q3. Deploy tự chấp nhận gián đoạn** | **Đồng ý về hành vi, có từ trước lượt này.** Plan 3 §9 bước 5 ghi «không đủ thì cập nhật service đó kiểu `stop-first` (gián đoạn vài giây cho riêng nó)» khi thiếu RAM **hoặc** kết nối DB. Câu này đã có ở `fab5859`. Hai commit mới đưa fallback ấy vào điều kiện vận hành máy nhỏ ở Plan 1 §4.4 và §7. |
| **Q4. Staging lệch production** | **Đồng ý.** Plan 3 §7.1 ghi «cùng `ops/stack/docker-stack.yml`», nhưng §7.4 và Plan 6 §6.1 ghi «bằng `compose.ci.yml` với đúng các digest». Cùng digest xác minh đúng image. Compose có thể kiểm thử giới hạn riêng, nhưng plan hiện tại thiếu bằng chứng về giới hạn M đã áp dụng và về rollout, secret, mạng, placement trên Swarm. Bản trước đã thu gọn tài nguyên staging, nhưng dùng cùng manifest Swarm. |
| **Q5. Giới hạn media đổi theo máy** | **Đồng ý.** Plan 3 §5.11 ghi «12 megapixel ở hồ sơ M, 40 megapixel ở hồ sơ L 8 GB» và «WebP (thêm AVIF từ hồ sơ L)». Video L cũng đổi từ 720p/30 fps lên 1080p/60 fps theo RAM. Trần đầu vào ảnh và video là hợp đồng với người dùng. Định dạng đầu ra còn ảnh hưởng dung lượng tải xuống. |
| **Q6. Heap Node 64–96 MB** | **Đồng ý một phần.** Plan 3 §7.5 viết «service nhẹ bắt đầu thử 64–96 MB rồi tăng theo đỉnh đo được». Đây là điểm thử, chưa phải trần cố định. Rủi ro GC dày, p99 xấu hoặc restart là có thật nếu lấy khoảng này làm mặc định khi chưa đo. Tỷ lệ 60–75% cũng chỉ là điểm thử. |
| **Q7. Sampling trace bị dùng để tiết kiệm RAM** | **Đồng ý một phần.** Plan 3 §10 đổi «10% cộng toàn bộ request lỗi hoặc chậm» thành «lấy mẫu ngay từ đầu request 1–5%» và giữ log lỗi với `request_id`. Giảm bộ đệm tail sampling là lý do kỹ thuật hợp lệ. Thay đổi làm mất cam kết giữ trace lỗi/chậm. Tỷ lệ cho lưu lượng thường cần dựa trên hạn mức, lưu lượng đo được và chi phí pipeline. [OpenTelemetry](https://opentelemetry.io/docs/concepts/sampling/) |

## 2. Các thay đổi khác có ảnh hưởng đến chất lượng

| Thay đổi trong diff | Phân loại và cách xử lý |
|---|---|
| **Hai `cloudflared` xuống một** · Plan 3 §7.7 | **Giảm khả năng chịu lỗi tiến trình.** Swarm khởi động lại connector, nhưng trong khoảng đó toàn bộ đường vào từ Cloudflare có thể gián đoạn. Khôi phục hai connector, cập nhật từng bản và thử tắt một bản dưới tải. WebSocket đi qua bản bị tắt phải có đường reconnect và đồng bộ. Hai connector vẫn chung miền lỗi VPS. |
| **Argon2id tối đa hai hash mỗi process** · Plan 3 §4.1, §7.5, §13.3 | **Giới hạn tài nguyên hợp lý**, giữ nguyên độ mạnh hash. Nhưng hai hash đã dùng khoảng 128 MiB native. Nếu nền `identity` gần 115 MiB như service trung bình thì riêng hai phần đã khoảng 243 MiB, vượt trần chung 160 MiB. Đặt ngân sách riêng cho `identity`, đo cả burst lẫn rollout. Hàng chờ hữu hạn, một trần chung cho các đường dùng Argon2id và kiểm tra lạm dụng trước khi xếp hàng. |
| **WebSocket 64 KiB/kết nối, 32 MiB/process** · Plan 3 §5.6, §13.3 | **Backpressure hợp lý**, sửa trần payload cũ khoảng 500 MiB với 500 client. Việc đóng `1013` đã có, ngưỡng mới dễ chạm hơn. Tính cả buffer thư viện, gộp presence/typing, kiểm tra kích thước frame gửi và đo tỷ lệ ngắt nhầm client bình thường. Tin bền phải đồng bộ đủ qua `pts`/`seq` sau reconnect có jitter. |
| **Presence 200 xuống 50/kết nối** · Plan 4 §7.2, Plan 3 §13.3 | **Chấp nhận nếu giao diện chỉ đăng ký các mục đang hiện**, tính cả nhiều panel trên một kết nối. Nếu người thứ 51 đang hiển thị bị mất trạng thái hoặc hiện offline sai, đó là giảm UX. Khóa bằng test viewport, cuộn và nhiều panel. |
| **Valkey nhỏ hơn, thêm adapter cho S** · Plan 3 §5.1, §6, §7.7, §10, Plan 4 §8 | **64 MiB là tham số** nếu hit rate và p95 đạt. Eviction nhiều hơn có thể làm tăng tải DB, mất tín hiệu presence hoặc thiếu số liệu hoạt động. S còn thiếu hợp đồng cho bộ đếm gộp ghi và HyperLogLog khi Valkey vắng mặt. Giữ một đường Valkey, đo eviction theo nhóm khoá. Nếu mất số đếm gộp ghi, phải dựng lại được từ dữ liệu gốc. |
| **Alloy ở S và scrape 30–60 giây** · Plan 3 §7.7, §10 | **S giảm độ phủ quan sát** vì chỉ cam kết shipper và metrics thiết yếu. Scrape 30–60 giây ở M/L là tham số nếu vẫn phát hiện được sự cố trong thời hạn yêu cầu và có chỉ số/cảnh báo telemetry bị rơi. |
| **Staging L thu gọn và giảm tần suất thử purge CDN** · Plan 3 §7.4, Plan 6 §6.1, §7.1 | **Giảm độ phủ.** Staging L bỏ `media-worker`; purge CDN thật từ hằng đêm xuống trước mỗi lần mở rộng giai đoạn. Có thể phát hành nhiều thay đổi giữa hai lần thử. Bỏ staging thu gọn trên production. Giữ kiểm tra purge thật hằng đêm trên môi trường cô lập và làm cổng phát hành khi đổi lifecycle media hoặc cache. |
| **Cổng phát hành và cổng mở toàn trường** · Plan 3 §9, Plan 5 P1/P2, Plan 6 §7.2 | **Hai lỗ hổng.** Kết quả staging chuyển từ lúc deploy sang PR, nên cần ràng buộc bằng chứng với đúng manifest, stack, hồ sơ và schema nguồn tại thời điểm deploy. Cổng mở toàn trường ở P1 lại dẫn tới bài chưa có chat, còn §7.2 vừa yêu cầu chạy chồng backup/deploy vừa yêu cầu chạy tuần tự. Chốt cổng toàn trường theo tải P2, và thử từng tác vụ vận hành dưới tải với đúng khóa chung. |
| **Quét ảnh và các tính năng ngoài hồ sơ** · Plan 1 §4.4, Plan 3 §5.16, Plan 5 P1/P3/P4 | **Tắt quét ảnh là giảm một lớp bảo vệ**, dù feature flag đã có. Diff biến nó thành điều kiện của M trong khi §5.16 mặc định bật và P1 còn ghi quét ảnh. Story/video và tiện ích P4 cũng cần đồng bộ với phạm vi phát hành. Nếu chủ dự án đã duyệt hoãn quét hoặc video, ghi đây là quyết định sản phẩm chung và vẫn chạy test cho cấu hình bật. Nếu quét tự động là yêu cầu lúc mở trường, bài nghiệm thu phải bật quét. |
| **PostgreSQL nhỏ hơn và NATS có trần** · Plan 4 §12, Plan 3 §7.7, §11 | **Tham số hợp lý có điều kiện.** Giữ durability và autovacuum. Đo temp spill, vacuum lag, I/O và chờ pool. Đỉnh pool dự kiến 40/48 đã qua ngưỡng cảnh báo 80%, nên phân biệt đỉnh rollout với cạn pool kéo dài và tính ba slot superuser. Với NATS, stream quan trọng phải từ chối ghi khi đầy để outbox retry, giữ đủ thời hạn replay và có cảnh báo theo tuổi backlog. |
| **`pgBackRest process-max=1`, khóa chung và swap** · Plan 3 §7.3, §9, §11 | **Chấp nhận với số đo.** Kiểm tra thời lượng full/diff và restore riêng, đo độ trễ WAL lên B2 và cảnh báo backup chờ khóa quá hạn. WAL vẫn phải đi liên tục. Swap 2 GB với `swappiness=10` đã có trước diff. Tính **0 MiB** swap vào ngân sách và coi swap-in/out kéo dài dưới tải là trượt. |
| **Chỉ còn 91 MiB ở M** · Plan 1 §4.4, Plan 3 §1 | **Rủi ro vận hành thật.** `3.481 − 3.090 − 300 = 91 MiB` là dư trên giấy. Bảng chưa cho thấy đã tính hai hash, các buffer dưới tải và đỉnh khởi động/quay lui. Một dòng dự phòng dùng được cho các tác vụ tuần tự nếu từng kịch bản đều được đo, kể cả tác vụ con và đẩy WAL. Tổng RSS cũng có thể đếm trùng trang chia sẻ. |

## 3. Phản biện C1–C7

- **C1 — Chốt bỏ S.** Một kiến trúc, một stack, cùng phiên bản image, cùng bộ test và cùng SLO. Hồ sơ tài nguyên chỉ đổi giới hạn, số bản, tham số vận hành và việc cấp tài nguyên cho worker đã được phê duyệt. Phạm vi sản phẩm và kiểm soát an toàn chốt riêng. **Next.js standalone, Valkey, realtime và worker ảnh đều phải có trong bài nghiệm thu 4 GiB.** Bảng dưới cho thấy bốn thành phần có thể chạy đồng thời theo dự trù, nhưng ngân sách hiện tại thiếu chỗ cho đỉnh vận hành.
- **C2 — Chốt DB cho bảo vệ đăng nhập.** Dùng cập nhật nguyên tử, cửa sổ hết hạn, dọn theo lô qua index và trần ghi để DB chịu được spam. Dùng giới hạn theo tài khoản và nguồn, phản hồi đồng nhất, Turnstile hoặc cooldown có giới hạn để tránh biến khóa tài khoản thành công cụ chặn người dùng hợp lệ. Khi trạng thái DB không kiểm tra được, đường mật khẩu phải từ chối an toàn. Dùng một limiter Valkey cho lưu lượng thông thường, cộng trần cục bộ **luôn hoạt động** theo process. Mất Valkey hoặc bị eviction vẫn phải giữ các giới hạn bảo vệ xác thực và thao tác nhạy cảm.
- **C3 — Chốt một image và một pipeline ảnh.** Nạp ONNX/ffmpeg theo tính năng, dùng WebP và chính sách biến thể chung. Giữ server nhận ảnh đến **40 MP** như `fab5859` cho đến khi có quyết định sản phẩm đổi hợp đồng. Resize ở client về cạnh dài 4096 px giúp giảm băng thông, nhưng ảnh vuông 4096 px vẫn gần **16,8 MP**. Hạ server xuống 12 MP sẽ loại một phần ảnh trước đây hợp lệ. Đo bộ nhớ khi xử lý file sát trần, giữ kiểm tra loại, dung lượng, số pixel, timeout, xoá EXIF/GPS và trạng thái quét. Video có một hợp đồng công bố khi bật.
- **C4 — Chốt `start-first` và dừng khi thiếu RAM hoặc pool.** Xác minh readiness qua đường phục vụ thật, drain HTTP/WebSocket, dự trù rollback và áp dụng cùng nguyên tắc khi đổi config/manifest có thể cập nhật nhiều service. `stop-first` cho worker cần job bền, thử giao lại và giới hạn thời gian chờ. PostgreSQL/NATS/Valkey một bản vẫn cần cửa sổ bảo trì được duyệt. Nếu yêu cầu liên tục cả khi thay thành phần dữ liệu hoặc mất VPS, cần HA qua nhiều miền lỗi.
- **C5 — Chốt staging Swarm một node trên GitHub.** Dùng chung renderer và `docker-stack.yml`, cùng digest, profile tài nguyên, Swarm secrets/configs và giới hạn memory/CPU. Chỉ thay dữ liệu, bí mật, tên miền và đầu ra môi trường. So cấu hình Swarm đã áp dụng với manifest. Giữ e2e, migration từ bản đang chạy, rollback và matrix tính năng bật/tắt. Runner dùng để bắt hồi quy cấu hình và bộ nhớ container. Cổng xác nhận RAM host, CPU và p95 chạy trên VPS cùng gói. [Docker Swarm](https://docs.docker.com/engine/swarm/stack-deploy/)
- **C6 — Chốt ngân sách theo service và đường người dùng.** Plan 3 §6 đã có p95 theo endpoint. Bổ sung nền, đỉnh tải và đỉnh khởi động theo cgroup, kèm RSS/PSS để chẩn đoán. Đo `memory.current`, `memory.peak`, `memory.events` và `memory.stat` gồm tiến trình con. Chặn hồi quy trên workload cố định. Duyệt ngoại lệ có thể phân bổ lại ngân sách giữa các service, còn trần host và SLO vẫn là cổng mở trường. [Linux cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html)
- **C7 — Chốt heap theo số đo và giữ tín hiệu lỗi/chậm.** Chọn heap sau khi đo RSS, native/external memory, GC pause và p99. Giữ log lỗi/chậm có `request_id` và `trace_id` xuyên HTTP/NATS. Để giữ trace đầy đủ của lỗi/chậm như bản trước, cần thu span trước khi quyết định tail sampling. Dùng collector có ngân sách và cảnh báo quá tải, đưa bước giữ trace ra ngoài VPS nếu không vừa. Tỷ lệ lấy mẫu trace thường dựa trên lưu lượng và hạn mức. [OpenTelemetry](https://opentelemetry.io/docs/concepts/sampling/)

## 4. Ngân sách M và điều kiện mở toàn trường

Giữ các dòng gốc của Plan 1 §4.4 khi chưa có số đo thay thế. Tôi dự trù thêm **40 MiB** cho connector thứ hai, **128 MiB** cho hai hash trên bản `identity` đang phục vụ nếu dòng nghiệp vụ chưa bao gồm khoản đó, và nâng ngân sách worker ảnh lên **384 MiB** để thử hợp đồng 40 MP. Ba khoản này là giả định thiết kế. Dòng Alloy 125 MiB cũng cần kiểm chứng với pipeline đã chốt.

| Thành phần | MiB |
|---|---:|
| Linux, Docker/Swarm, Tailscale, deploy agent, kernel | 400 |
| Caddy và hai `cloudflared` | 140 |
| Next.js standalone | 200 |
| Gateway | 125 |
| Realtime, gồm ngân sách buffer gửi | 125 |
| Tám service nghiệp vụ, phần nền | 905 |
| Hai hash Argon2id trên bản đang phục vụ | 128 |
| PostgreSQL | 680 |
| NATS JetStream/KV | 95 |
| Valkey | 100 |
| Alloy, log/metrics/trace | 125 |
| pgBackRest và đẩy WAL thường trực | 35 |
| Worker ảnh 40 MP, một job | 384 |
| **Đỉnh phục vụ theo dự trù** | **3.442** |
| **Dự phòng cho một tác vụ vận hành** | **300** |
| **Đỉnh phải nghiệm thu** | **3.742** |
| **85% × 4.096 MiB, làm tròn xuống** | **3.481** |
| **Thiếu** | **261** |

Khoản **300 MiB** dùng tuần tự cho rollout/quay lui, full backup hoặc migration. Trong rollout, nó phải chứa bản mới lớn nhất. Điểm xuất phát là **288 MiB cho `identity`** gồm hash/native lúc bản mới nhận tải, so với **256 MiB** của `web` trong plan. Bản cũ đã nằm trong đỉnh phục vụ. Worker ảnh dùng `stop-first` nên không cộng bản worker thứ hai. Nếu phép đo cho thấy bất kỳ kịch bản nào vượt 300 MiB, phải tăng dòng dự phòng tương ứng. Ngay cả nếu tạm giữ worker **200 MiB** theo M hiện tại, phép tính vẫn ra **3.558 MiB**, thiếu **77 MiB** trước khi kiểm chứng telemetry.

**Điều kiện giữ 2 vCPU / 4 GiB để mở toàn trường:** trên VPS cùng gói, chạy **100 HTTP req/s thực đến origin** theo mix P2 và **500 WebSocket trong ít nhất 30 phút**. Giữ tải ảnh sát giới hạn, thử burst đăng nhập, client chậm và reconnect hàng loạt. Lặp dưới tải với từng tác vụ full backup, migration, rollout và rollback. Phải đạt đồng thời:

- API đọc p95 **≤150 ms**, ghi và chat p95 **≤300 ms**, lỗi ngoài dự kiến **<0,1%**, rollout/rollback không gây lỗi phục vụ và đồng bộ lại không mất hoặc trùng tin.
- RAM host tính bằng `1 − MemAvailable/MemTotal` **≤85%** ở mọi kịch bản, không OOM, không swap-in/out kéo dài. Pool DB p95 chờ **≤20 ms** ở tải ổn định, hàng đợi không tăng liên tục, worker hoàn thành trong SLO đã ghi.
- Giữ **RPO ≤15 phút, RTO ≤4 giờ** qua diễn tập, có bằng chứng về purge CDN, bảo vệ đăng nhập khi Valkey lỗi và trace lỗi/chậm. Nếu mở trường có quét ảnh hoặc video, chạy lại bài nghiệm thu với chúng bật.

Ở **6 GiB**, ngưỡng 85% là **5.222 MiB**, cao hơn ngân sách 3.742 MiB khoảng **1.480 MiB** cho phạm vi có worker ảnh. **4 vCPU** cho thêm chỗ chạy đồng thời HTTP, DB, hash và xử lý ảnh. Đây là mức mua tối thiểu đề xuất nếu 4 GiB trượt, chưa phải mức tối thiểu đã chứng minh. Với quét ảnh và video, dùng **8 GiB làm mốc lập kế hoạch**, chỉ duyệt 6 GiB sau khi bài tải đầy đủ đạt.

## Phương án cuối cùng

| Quyết định | Lý do | File và § cần sửa |
|---|---|---|
| Bỏ S. Một kiến trúc và bộ test. Giữ 2 vCPU / 4 GiB để nghiệm thu, dùng 4 vCPU / 6 GiB nếu trượt cổng toàn trường. | Giữ Next.js standalone, Valkey, realtime và worker ảnh, đồng thời buộc quyết định mở trường dựa trên số đo. | Plan 1 §2, §3.6, §4.4, §7–8 · Plan 2 §5 · Plan 3 §7–8 · Plan 4 §12–13, §14.8 · Plan 5 P0–P4 · Plan 7 `infrastructure.md` và `host-bootstrap` · README T4 · `ra-soat-v0.5.md` §11 |
| Một cơ chế bảo vệ đăng nhập trong DB. Giữ Argon2id, ngân sách riêng cho `identity` và limiter nhiều lớp. | Eviction khỏi cache không làm mất trạng thái bảo vệ. Burst hash nằm trong ngân sách. | Plan 2 §8 · Plan 3 §4.1, §5.13, §7.5, §7.7, §13.3 · Plan 4 §5, §8, §14.1 · Plan 6 §7.1 |
| Một pipeline ảnh giữ hợp đồng 40 MP. Quét ảnh và video do quyết định sản phẩm, với cùng tiêu chí an toàn khi bật. | Giữ khả năng nhận ảnh và kiểm soát native memory. Các tính năng đã hoãn vẫn có test. | Plan 1 §4.4, §6 · Plan 2 §11 · Plan 3 §5.11, §5.16, §7.5, §13 · Plan 5 P1/P3 · Plan 6 §7 |
| Hai connector. `start-first` cho stateless, dừng và báo khi thiếu RAM/pool. | Giữ khả năng chịu lỗi một connector và tránh tự gây gián đoạn khi phát hành. | Plan 1 §4.4, §7 · Plan 3 §5.15, §7.5, §7.7, §9, §11–12 · Plan 5 P0 · Plan 6 §6–7 |
| Staging Swarm dùng đúng stack, khóa kết quả nghiệm thu vào manifest, giữ thử purge thật và bài tải VPS cùng gói. | Kiểm tra đúng artifact, migration, rollout, rollback và giới hạn tài nguyên đã áp dụng. | Plan 1 §4.4, §7 · Plan 3 §2, §7.1, §7.4, §7.8–9, §12 · Plan 4 §12, §14.8 · Plan 5 P0–P2 · Plan 6 §6–7 |
| Chốt ngân sách theo cgroup, đo heap/GC và giữ chính sách trace lỗi/chậm. | Phát hiện hồi quy ở native memory, lúc khởi động và lúc có sự cố. | Plan 1 §4.4 · Plan 3 §1, §6, §7.5, §10 · Plan 6 §4, §6–7 |
| Giữ backpressure, pool nhỏ, NATS có trần, backup tuần tự và swap dự phòng với các cổng đo trên. | Hạ tài nguyên bằng giới hạn có kiểm chứng, giữ đồng bộ tin, PITR và thời hạn khôi phục. | Plan 3 §5.6, §7.3, §7.7, §9–11, §13.3 · Plan 4 §6–7, §12 · Plan 6 §7.1–7.2 |
