# Sao lưu, khôi phục và diễn tập P0

## Sao lưu PostgreSQL

Bootstrap cấu hình stanza `main`, PostgreSQL 18 và pgBackRest trên image của manifest đã ký. Repository production `/ltt/production` ở B2 được mã hoá bằng `backup_cipher_pass`. Kho `/ltt/drill` dùng dữ liệu tổng hợp và bộ bí mật riêng. B2 S3 dùng path style, HTTPS xác minh chứng chỉ, endpoint và region trong `ops/env/production.env`. Key của VPS diễn tập cần giới hạn vào prefix drill. Lưu `backup_cipher_pass` và `repo_cipher_pass` trong trình quản lý mật khẩu và giữ bản ngoại tuyến. Mất `backup_cipher_pass` đồng nghĩa mất khả năng đọc các backup hiện tại. [pgBackRest](https://pgbackrest.org/configuration.html) · [Backblaze S3 API](https://www.backblaze.com/docs/cloud-storage-s3-compatible-api)

- Bước 5 tạo stanza, full đầu tiên và chạy `check`. Diễn tập ban đầu đang tạm hoãn. Khi bật lại với `--restore-drill`, bước `13-restore` tạo full sau khi schema và app sẵn sàng rồi khôi phục ra volume riêng. Chỉ dùng bước này trên bootstrap ban đầu với dữ liệu tổng hợp. Container kiểm tra chỉ nghe socket Unix, ngoài mạng app. Script xoá container và volume tạm sau kiểm tra.
- Full Chủ Nhật và differential các ngày còn lại lúc 03:00 giờ Việt Nam. Chạy tay bằng `sudo systemctl start ltt-backup@full.service`. Xem `systemctl list-timers 'ltt-backup*'` và `journalctl -u ltt-backup@full.service`. Kho dùng 90 ngày full/WAL và 7 bản differential gần nhất. Giữ mọi full tuần trong 90 ngày để có ít nhất các mốc tuần/tháng theo plan và giữ chuỗi PITR. Theo dõi dung lượng B2 khi dữ liệu tăng.
- Full và diff lấy `/var/lib/ltt/operation.lock`. Chờ quá hai giờ thì dừng và xuất metric. WAL chạy liên tục với `archive_timeout=300`, đẩy bất đồng bộ, giữ segment khi lỗi. Với profile M, ghi RAM cao nhất khi lần lượt chạy backup, migration rồi deploy. Trong lần full tiếp theo, thử lấy khoá từ phiên khác và ghi thời gian chờ.
- Để chạy kiểm tra mà không tạo full, xác định task postgres khoẻ theo nhãn `com.docker.swarm.service.name=ltt_postgres`, rồi chạy `docker exec -u postgres <container> ltt-pgbackrest check`. Không đọc trực tiếp các file credential để in ra terminal.

## Diễn tập khôi phục hàng tháng

Thuê VPS Linux theo giờ, chuẩn bị bằng `ops/hosts/linux/bootstrap.sh`. Dùng Tailscale và tệp bí mật quyền 0600. Nạp credential B2 chỉ đọc và đúng `backup_cipher_pass` của dữ liệu đang khôi phục. Truyền digest PostgreSQL từ manifest đã xác minh.

```bash
sudo bash ops/scripts/restore-drill isolated "$VERIFIED_POSTGRES_IMAGE"
```

Biên bản UTC nằm ở `/var/lib/ltt/drills/restore-*.log`. Xác nhận có `database-smoke-passed`, kiểm tra thời gian và dung lượng. Dữ liệu thật chỉ dùng ở chế độ kiểm tra PostgreSQL cô lập. Sau đó thu hồi key B2 tạm, huỷ máy và giữ biên bản chỉ gồm mốc thời gian, số đo, trạng thái.

## B2 gián đoạn

1. Bootstrap VPS riêng bằng đối số cuối `drill` và bộ credential riêng. Thử Telegram trước. Chạy `sudo --preserve-env=SSH_CONNECTION bash ops/scripts/disruption-drill.sh b2` qua Tailscale.
2. Script chặn TCP 443 trong namespace mạng của PostgreSQL, sinh một giao dịch tổng hợp, chuyển WAL, kiểm tra segment và cờ `.ready` giữ ở đĩa đủ lâu để kích hoạt cảnh báo. Nhập `alert-received` khi nhận Telegram. Script bỏ chặn, kiểm tra tải đúng segment từ B2, chạy full và `check`. Ghi mốc ở `/var/lib/ltt/drills/b2-*.log`. Nếu phiên bị ngắt mạnh trước cleanup, chạy lại VPS diễn tập từ đầu.
3. Khi B2 lỗi thật, kiểm tra `pg_wal` và disk. Dưới 8 GiB và disk dữ liệu dưới 85%, theo dõi retry. Chạm một trong hai ngưỡng, ngắt ghi ở tầng DB. Ở P0: tắt Tunnel, scale app về 0, đặt `default_transaction_read_only=on` trên các role app và kết thúc các phiên ghi đang mở. Bảo toàn WAL. Nếu ổ sắp đầy, chủ dự án chọn phương án bảo toàn dữ liệu. Sau khi B2 phục hồi, xác minh WAL tồn đã lên, chạy full, xác nhận `check`, gỡ cờ read-only rồi mở lại app/Tunnel.

## Mất volume NATS

Trên VPS `drill`, chạy `sudo --preserve-env=SSH_CONNECTION bash ops/scripts/disruption-drill.sh nats`. Script tạm dừng consumer, xác minh có sự kiện đã được JetStream xác nhận mà projection chưa nhận, dừng app, gắn volume NATS mới, tạo lại streams/consumer/KV và JWKS. Lệnh nội bộ đặt lại trạng thái publish của outbox 7 ngày để relay phát lại theo ID đã có. Inbox còn trong PostgreSQL để bỏ qua sự kiện đã xử lý. Settings tự đối soát KV từ DB. Kiểm tra biên bản `nats-*.log` có `outbox-replay-projected`.

Nếu NATS production mất thật, giữ Tunnel tắt, dừng app, lấy khoá vận hành, khởi tạo NATS với volume rỗng rồi áp lại cấu hình. Dùng các hàm `nats_provision`, `publish_public_keys` và `reset_outbox '7 days'` theo trình tự trong script khi đã xác thực cluster và DB đích. Truyền thêm `community` cho `reset_outbox` nếu release đang chạy có Community, và thêm `moderation` nếu có Moderation. Kiểm tra settings KV, số outbox chưa phát và projection trước khi mở Tunnel. Purge broker trong kịch bản PITR bằng cách dùng broker mới, tránh sự kiện mới hơn DB khôi phục. P0 có projection mẫu và settings KV. Từ T11.15c, [đối soát nhật ký xoá từ B2](erasure.md#sau-khôi-phục-bản-sao-lưu) trước khi mở Tunnel.

## VPS Linux chết hẳn

- Khi chủ dự án quyết định chuyển máy, ghi `START=$(bash ops/scripts/recovery-clock.sh start)` ở máy quản trị. Sau từng bước, gọi `bash ops/scripts/recovery-clock.sh mark "$START" recovery.log <mốc>`. Dùng cùng epoch xuyên các máy, đồng bộ giờ UTC, đo thời gian phát hiện riêng.
- Cô lập VPS cũ ở Cloudflare/Tailscale trước khi dựng máy mới. Xoá connector cũ, đổi token Tunnel, thu hồi khoá Tailscale, ghi mốc `old-host-isolated`. Thuê VPS phù hợp rồi ghi `vps-rented`.
- Chạy `bootstrap.sh` từ console, mở phiên Tailscale và chạy `verify.sh`. Cài deploy agent và signer tin cậy. Nạp tag đúng bản đã chạy khi backup được tạo, credential B2 và khoá mã hoá cũ trước khi sinh bí mật. Giữ lại khoá ký ban đầu nếu cần duy trì hiệu lực chữ ký. Ghi `host-ready`.
- Qua Tailscale, chạy `sudo --preserve-env=SSH_CONNECTION bash ops/scripts/bootstrap-production ADMIN PUBKEY SHA256:FINGERPRINT m '' recover` (thay hồ sơ và UUID nếu có). Chế độ này từ chối volume PostgreSQL đã có. Sau khi phục hồi WAL, script kiểm fingerprint schema đích, dựng NATS rỗng, phát lại outbox, để Valkey trống và giữ Tunnel tắt. Xem mốc của `bootstrap-state.json` và biên bản `restore-*.log`. Ghi `postgres-and-apps-recovered`.
- Từ T11.15c, thực hiện [đối soát từ B2 và chờ job phát lại](erasure.md#sau-khôi-phục-bản-sao-lưu) khi Tunnel còn tắt.
- Chạy `sudo bash ops/scripts/p0-smoke.sh` và xác minh settings history qua `settings-cli`. Ghi `tailnet-smoke-passed`. Chỉ sau đó đặt public hostname và bật hai connector bằng `docker service scale ltt_cloudflared=2`. Với diễn tập thay máy có giao diện public, dùng bộ dữ liệu tổng hợp, một tunnel thử nghiệm và prefix B2 riêng. Baseline này dành cho P0, nơi probe ghi mẫu chạy nội bộ và hostname chỉ phục vụ healthcheck.
- Từ máy ngoài Tailnet, chạy `bash ops/scripts/recovery-clock.sh finish "$START" recovery.log p0-smoke-passed`. Script kiểm HTTPS `/healthz` và báo đạt hay vượt 14.400 giây. Biên bản phải ghi rõ đây là số đo P0. Từ P1, điểm dừng theo plan cần thêm đăng bài và nhắn tin qua tên miền thật. Dọn bỏ VPS diễn tập và tuyệt đối không khởi chạy lại stack trên VPS cũ.
