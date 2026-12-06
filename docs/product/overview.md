# Tổng quan sản phẩm

> Cập nhật: 07/12/2026 (thêm F11, F12) · Trạng thái: đề xuất, chờ chủ dự án duyệt PR.

## 1. Định vị

**LTT CFS** là mạng xã hội riêng của học sinh và cựu học sinh THPT Lý Tự Trọng. Điểm nhấn là **những thứ chỉ trường mình có**: bảng tin của trường, confession viết như giấy note, thời khoá biểu, đánh giá thầy cô, quán quanh trường, lưu bút, LTT Radio, thành tựu từ sự kiện của trường.

Ẩn danh là một tính năng an toàn của confession, **không phải** thông điệp chính. Câu chữ giới thiệu, splash, trang đăng ký nói về trường và tính năng, không quảng cáo "ẩn danh".

Tên hiển thị: **LTT CFS** (wordmark: chữ "LTT" trong ô đậm + "cfs" viết tay). Tên kỹ thuật của repo và service giữ nguyên. Đổi tên so với "LTT Confession" trong Plan 2 là câu hỏi Q01.

## 2. Người dùng

| Nhóm | Cần gì |
|---|---|
| Học sinh khối 10–12 | Xem tin trường, viết confession, chat, TKB, lưu bút, radio, khoe thành tựu |
| Cựu học sinh (theo khoá) | Giữ liên lạc với khoá, đọc lưu bút, sự kiện cựu học sinh |
| Người quản lý acc lớp, CLB, Đoàn trường | Đăng thay mặt tổ chức, chuyển nhanh giữa các acc, nhiều người cùng quản lý |
| Mod khối, admin trường | Duyệt confession và báo cáo, quản lý role, cài đặt trường |
| Admin hệ thống | Config, tính năng, tình trạng hệ thống (Plan 2 §8.11) |

## 3. Nguyên tắc sản phẩm

1. **Riêng của trường**: nội dung "trong trường" chỉ thấy khi đã vào nhóm trường (link mời hoặc được duyệt, Plan 4 §3). Khối và khoá tự khai chỉ để gợi ý.
2. **Cá nhân hoá kiểu Discord, phân cấp kiểu Facebook**: trang cá nhân tuỳ biến nhiều; menu và cài đặt chia nhóm rõ, ít tầng.
3. **Không lộ danh tính ẩn danh ở bất kỳ đâu** (AGENTS.md §5). Mọi lựa chọn trình bày mà người viết tự chọn được và lặp lại (font, màu, sticker riêng) đều là dấu vết, nên confession không cho chọn.
4. **Tính năng mới cắm vào điểm mở rộng** (Plan 1 §5): loại đính kèm, loại thông báo, loại thành tựu là registry, không thêm `if` theo loại.
5. **Không hardcode**: mốc khoá, ngày mở lưu bút, giờ phát radio, công thức độ hot là khoá config; bật tắt tính năng là khoá `release.*` hoặc khoá tính năng (Plan 1 §3.6).
6. **Dịch vụ bên ngoài đi qua server**: GIPHY, Spotify, AI, TTS gọi từ backend, có cache và rate limit; client không giữ khoá, không gửi dữ liệu người dùng thẳng cho bên thứ ba.

## 4. Thuật ngữ

| Từ | Nghĩa |
|---|---|
| Khối | Lớp 10, 11 hoặc 12 trong năm học hiện tại. Suy ra từ năm tốt nghiệp, không lưu riêng |
| Khoá (K) | Số khoá theo năm tốt nghiệp: `K = năm tốt nghiệp − community.school.cohortBaseYear`. Năm học 2026–2027: khối 12 là K59, 11 là K60, 10 là K61 |
| Acc cá nhân | Tài khoản đăng nhập trực tiếp (`personal`) |
| Acc tổ chức | Trang lớp, CLB, trường, trang confession (`group_page`, `school_page`, `confession_page`); nhiều người quản lý, đăng "với tư cách" qua `X-Act-As` |
| Confession | Bài ẩn danh đăng qua trang confession của trường, có số `#CFS` |
| Lưu bút | Trang viết cho một người, gửi ngay hoặc niêm phong tới ngày mở của khoá |
| Số radio | Một chương trình LTT Radio phát Chủ nhật 20:00 |
| Thành tựu | Ghi nhận do sự kiện hoặc hoạt động trao, hiện trên trang cá nhân. Khác **huy hiệu xác minh** của Community (Plan 4) |
| Độ hot | Điểm xếp hạng từ tương tác, giảm theo thời gian (F08) |
| XP, cấp độ | Điểm hoạt động tích luỹ và cấp suy ra từ đó (F12); khác thành tựu và huy hiệu |

## 5. Bản đồ tính năng

Giai đoạn theo Plan 5. "RFC" nghĩa là tính năng chưa có trong Plan 5, cần Feature RFC trước khi chia task.

| ID | Tính năng | Giai đoạn | Service chủ | Ghi chú |
|---|---|---|---|---|
| F01 | Đăng ký, khối và khoá, chuyển acc | P1 (khối, khoá: bổ sung) | identity, community | Chuyển acc dùng người quản lý đã có (T12) |
| F02 | Bảng tin, bài viết, hashtag, gắn thẻ | P1 (hashtag, gắn thẻ: bổ sung) | content | Gắn thẻ tạo thông báo (notification) |
| F03 | Confession giấy note | P1 | content | Thay đổi trình bày, không đổi dữ liệu |
| F04 | Trang cá nhân tuỳ biến, lượt ghé, thích trang, liên kết mạng xã hội | P1 phần cơ bản, phần tuỳ biến RFC | community, media | |
| F05 | GIF, emoji riêng, sticker, nhạc | RFC (P3 cùng story) | media, community, content | GIPHY, Spotify qua server |
| F06 | Lưu bút | RFC (P5+, cần trước cuối khoá 2027) | content | Niêm phong theo khoá |
| F07 | LTT Radio | RFC (P5+) | campus (module radio) | AI soạn kịch bản, TTS; vấn đề bản quyền nhạc (Q07) |
| F08 | Sự kiện, thành tựu, bảng xếp hạng | RFC (P5+) | community (sự kiện, thành tựu), content (độ hot) | |
| F09 | Cài đặt, quyền riêng tư | P1 | settings, community | Dựng từ registry (Plan 2 §8.10) |
| F10 | Mục Quản lý | P1 | moderation, community | Gom mọi vai vào một lối vào |
| F11 | Trang giới thiệu, xem không cần đăng nhập, lời mời đăng ký | P1 | gateway, content, community | Vẫn `noindex` (Plan 2 §6) |
| F12 | XP và cấp độ, khoá tính năng theo cấp | RFC (P5+) | community | Confession không cho XP (chống lộ người viết) |

## 6. Ngoài phạm vi (hiện tại)

App native, đa trường đầy đủ, ghép đôi ẩn danh, vị trí bạn bè: giữ như Plan 5 P5+. Mua bán, quảng cáo, livestream video: chưa có kế hoạch.
