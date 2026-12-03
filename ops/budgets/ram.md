# Ngân sách RAM đến T11.12 (MiB)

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
| identity (gồm hai lượt Argon2id) | 255 | 320 | 285 | 384 |
| gateway | 115 | 160 | 130 | 192 |
| web (Next.js standalone) | 200 | 256 | 230 | 320 |
| **Tổng task thường trực** | **1940** | **2660** | **2460** | **3376** |
| Linux + Docker + Tailscale + kernel | 400 | — | 450 | — |
| Dự phòng một tác vụ vận hành | 320 | — | 480 | — |
| **Đỉnh dự trù** | **2660** | — | **3390** | — |
| **Ngưỡng 85% theo hồ sơ** | **3481** | — | **5222** | — |

Trần heap khởi điểm ở M/L là 104/128 MiB cho gateway và 160/208 MiB cho web, 112/144 MiB cho Identity. Dự phòng một tác vụ vận hành đủ cho trần của một task Identity mới khi cập nhật start-first. Plan 1 dự trù hệ thống đầy đủ tại M dùng 3742 MiB ở đỉnh, cao hơn ngưỡng 85% là 261 MiB. Đo `memory.current`, `memory.stat` và `memory.events` từng container ở hồ sơ M khi có tải và một tác vụ vận hành. Ghi số đo, workload và cỡ máy trước khi dùng ngân sách để chốt hồ sơ.
