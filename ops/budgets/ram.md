# Ngân sách RAM đến T10.4 (MiB)

Dự trù RSS lúc phục vụ và trần cgroup ban đầu theo Plan 1 §4.4, Plan 3 §7.5–7.7 và file profile. Các ô số đo chờ CI/VPS. Trần cập nhật của một bản cloudflared tính riêng cho mỗi task.

| Service | RSS M | Trần M | RSS L | Trần L |
|---|---:|---:|---:|---:|
| PostgreSQL | 680 | 900 | 950 | 1200 |
| NATS | 95 | 144 | 125 | 192 |
| Valkey | 100 | 144 | 170 | 224 |
| Caddy | 50 | 96 | 50 | 96 |
| Cloudflared (mỗi bản × 2) | 45 | 64 | 45 | 64 |
| Alloy (dự trù pipeline bước C) | 125 | 192 | 170 | 256 |
| sample | 115 | 160 | 130 | 192 |
| settings | 115 | 160 | 130 | 192 |
| gateway | 115 | 160 | 130 | 192 |
| **Tổng task thường trực** | **1485** | **2084** | **1945** | **2672** |
| Linux + Docker + Tailscale + kernel | 400 | — | 450 | — |
| Dự phòng một tác vụ vận hành | 300 | — | 480 | — |
| **Đỉnh dự trù** | **2185** | — | **2875** | — |
| **Ngưỡng 85% theo hồ sơ** | **3481** | — | **5222** | — |

Các số trên áp dụng cho stack đến T10.4. Trần heap gateway khởi điểm là 104 MiB ở M và 128 MiB ở L, chờ số đo P1. Plan 1 dự trù hệ thống đầy đủ tại M dùng 3742 MiB ở đỉnh, cao hơn ngưỡng 85% là 261 MiB. Đo `memory.current`, `memory.stat` và `memory.events` từng container ở hồ sơ M khi có tải và một tác vụ vận hành. Ghi số đo, workload và cỡ máy trước khi dùng ngân sách để chốt hồ sơ.
