# Quan sát P0

## Kiểm tra Alloy và dữ liệu

Alloy nhận OTLP gRPC/HTTP trên overlay ứng dụng. Cổng nhận và giao diện kiểm tra không publish ra host. Docker dùng driver `local`. Alloy lấy log bằng API Docker, do đó quyền truy cập socket Docker tương đương quyền quản trị máy. Chỉ dùng image đã ghim và cấu hình được review. Log SQL PostgreSQL và log Alloy được xem tại VPS. Alloy gửi các log P0 đã chọn, metrics và trace qua OTLP/TLS tới Grafana Cloud. Trace lấy toàn bộ ca lỗi hoặc chậm hơn 800 ms và 10% ca thường trong giới hạn bộ đệm 2.000 trace. Nếu bộ đệm đầy, một trace có thể bị loại trước khi phân loại. [Grafana Alloy](https://grafana.com/docs/alloy/latest/reference/components/otelcol/otelcol.processor.tail_sampling/)

1. Kiểm tra `systemctl status ltt-observability.timer`, tệp `/var/lib/ltt/observability/operations.prom` và `docker service ps ltt_alloy`. Timer đọc RAM host và RAM từng service từ cgroup v2, dung lượng ổ root và ổ dữ liệu Docker, số task khoẻ và trạng thái WAL từ PostgreSQL. Tệp metrics tự thay thế sau mỗi lần đo thành công.
2. Trong Grafana Explore, xem `ltt_host_memory_ratio`, `ltt_swarm_memory_bytes`, `ltt_host_disk_ratio`, `ltt_wal_pending`, `ltt_wal_oldest_pending_timestamp_seconds`, `ltt_wal_last_success_timestamp_seconds` và `ltt_backup_failure`. Lọc bằng `ltt_environment` và `instance` khi có nhiều VPS. Với Loki, tìm `service_name` và `trace_id` trong structured metadata hoặc bản ghi.
3. Qua SSH Tailscale, chạy `sudo bash ops/scripts/p0-smoke.sh`. Xác minh trên Tempo các span HTTP, outbox publish và consumer JetStream có cùng trace ID. Với tỷ lệ 10%, lặp probe nếu trace thường bị lọc. Gateway công khai và các đường đi liên service đầy đủ thuộc P1.
4. Trên VPS diễn tập, scale `ltt_sample` về 0 và giữ tới khi nhận cảnh báo. Scale lại 1 và xác minh nhận thông báo phục hồi. Đối với cảnh báo máy chết, dùng Better Stack hoặc UptimeRobot giám sát `https://ltt.vannquoc.xyz/healthz` từ bên ngoài và gửi thông báo về Telegram/email.

## Nhập cảnh báo vào Grafana Cloud

1. Trong **Alerting → Contact points**, tạo điểm nhận `ltt-p0`. Thêm Telegram, dùng token từ `telegram_bot_token` và Chat ID trong `ops/env/production.env`. Thêm Email bằng địa chỉ vận hành của chủ dự án. Bấm Test cho cả hai. Chỉ nhập token trong màn hình cấu hình được xác thực.
2. Tạo thư mục cảnh báo P0. Lấy UID thư mục và UID nguồn dữ liệu Prometheus/Mimir từ Grafana. Điền vào bản sao cục bộ của `ops/observability/grafana-rule-group.json` thay cho `REPLACE_FOLDER_UID` và `REPLACE_PROMETHEUS_UID`. Dùng service account được cấp quyền ghi alert provisioning hoặc tạo thủ công từng rule từ các phần `title`, `data[0].model.expr`, `evaluator.params` và `for`. [Grafana provisioning API](https://grafana.com/docs/grafana/latest/alerting/set-up/provision-alerting-resources/http-api-provisioning/)
3. Với API, gửi `PUT /api/v1/provisioning/folder/<folderUid>/rule-groups/ltt-p0` với JSON đã thay UID và Bearer token của service account. Ví dụ Bash, dùng giá trị URL thư mục và file đã điền tại máy quản trị.

   ```bash
   read -r -s -p 'Grafana service account token: ' grafana_token; printf '\n'
   printf 'header = "Authorization: Bearer %s"\n' "$grafana_token" |
     curl --config - --request PUT --fail --silent --show-error \
       --header 'Content-Type: application/json' --header 'X-Disable-Provenance: true' \
       --data-binary @ltt-p0.local.json \
       "$GRAFANA_URL/api/v1/provisioning/folder/$FOLDER_UID/rule-groups/ltt-p0"
   unset grafana_token
   ```

4. Kiểm tra nhóm rule chạy mỗi phút và trạng thái Normal sau khi có dữ liệu production. Rule Alloy kiểm số tín hiệu bị từ chối hoặc lỗi gửi. Rule mất telemetry vẫn báo được nếu cả Alloy hay VPS ngừng gửi. Rule WAL trì hoãn đo từ marker `.ready` lâu nhất. Rule deploy kiểm trạng thái lỗi của `ltt-deploy.service`. Rule container báo OOM hoặc từ ba lần thoát lỗi trong năm phút, dựa trên lịch sử 256 sự kiện gần nhất của Docker. [Chỉ số nội bộ Alloy](https://grafana.com/docs/grafana-cloud/send-data/alloy/set-up/deploy/) · [Docker events](https://docs.docker.com/reference/cli/docker/system/events/)

## Hạn mức ở 70%

Kiểm tra mỗi tuần và ghi giá trị, mẫu số của gói, tỷ lệ và thời điểm. Nếu chạm 70% ở bất kỳ dòng nào, gửi cảnh báo vận hành qua Telegram/email và kiểm tra lại sau khi điều chỉnh. Đối với Grafana, có thể cấu hình thêm alert qua nguồn `grafanacloud-usage` sau khi đối chiếu đúng đơn vị và phạm vi stack.

| Dịch vụ | Nơi kiểm tra và ngưỡng |
|---|---|
| Grafana Cloud | Cost Management and Billing → Usage. Theo Plan 3, mốc ban đầu là 7.000 chuỗi hoạt động, 35 GB log/tháng, 35 GB trace/tháng. Đối chiếu giới hạn thực tế trên gói. [Grafana Cloud Usage](https://grafana.com/docs/grafana-cloud/platform/cost-management-and-billing/understand-usage-cost/) |
| GitHub Actions | Billing and licensing → Usage. So với hạn mức compute hoặc artifact storage hiện hành. Runner chuẩn của repo public không tính phút vào quota. Kiểm tra riêng runner trả phí và thời lượng lưu artifact khi dùng. [GitHub Actions billing](https://docs.github.com/en/actions/concepts/billing-and-usage) |
| Cloudflare R2 | R2 → Usage, xem Standard Storage và Class A/B. Với miễn phí 10 GB-tháng, 1 triệu Class A và 10 triệu Class B, mốc là 7 GB-tháng, 700 nghìn Class A và 7 triệu Class B. [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/) |
