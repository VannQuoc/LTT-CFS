# Câu hỏi cần chủ dự án chốt

> Cập nhật: 07/12/2026. Mỗi câu có đề xuất. Khi chưa chốt, plan đã duyệt thắng; bản mẫu đang làm theo đề xuất.
> Chốt xong thì ghi "Đã chốt: …" vào câu đó và cập nhật file tính năng liên quan.

| ID | Câu hỏi | Đề xuất | Ảnh hưởng |
|---|---|---|---|
| Q01 | Tên hiển thị "LTT CFS" thay cho "LTT Confession" (Plan 2)? | Dùng LTT CFS cho UI, giữ tên kỹ thuật | overview, frontend |
| Q02 | Đăng ký có bắt buộc chọn khối không? | Bắt buộc với form, Google hỏi ở onboarding; cho chọn "Cựu HS" | F01 |
| Q03 | Xác minh khoá thế nào? | Không xác minh khi đăng ký; nhãn "đã xác minh" khi được duyệt vào nhóm khối hoặc lớp (F01.R3) | F01, F04 |
| Q04 | Font và màu của confession | **Đã chốt**, xem dưới | F03 |
| Q05 | Bảng màu sổ tay (giấy, note nhiều màu) khác accent xanh của `brand-explorer.html` | Giữ token gốc của brand-explorer làm khung; màu note chỉ dùng trong ConfessionNote và lưu bút | visual-language |
| Q06 | Gradient, bóng đổ trên trang cá nhân trái checklist chống "AI slop" (Plan 2 §2) | Chỉ cho trong **nội dung người dùng tự chọn** (theme hồ sơ, banner); khung app vẫn phẳng | F04 |
| Q07 | Radio ghép thành một file liền mạch (đã chốt). Nguồn nhạc nào được phép ghép? Không tải từ Spotify được: điều khoản Spotify cấm tải, lưu, ghép nội dung, và phát lại công khai cần giấy phép tác quyền (ở Việt Nam qua VCPMC hoặc chủ sở hữu) | Nguồn nhạc là registry: (a) thư viện nhạc miễn phí bản quyền có giấy phép rõ (mặc định), (b) bài do CLB hoặc học sinh tự sáng tác, tải lên kèm cam kết quyền, (c) bài thương mại chỉ khi trường có giấy phép. Bài hát người nghe yêu cầu mà không có nguồn hợp pháp: TTS đọc lời nhắn và gắn link "Nghe trên Spotify" ở danh sách bài | F05, F07 |
| Q08 | Khoá GIPHY: dùng gói nào, ai đăng ký? | Chủ dự án tạo key, server giữ, có ghi "Powered by GIPHY"; bộ lọc rating `g` | F05 |
| Q09 | Gắn thẻ người thật trong confession | **Đã chốt**, xem dưới | F02, F03 |
| Q10 | Ngày mở lưu bút "cuối khoá" | Khoá config `guestbook.sealOpenDate` theo khoá, mặc định ngày bế giảng khối 12 | F06 |
| Q11 | Ai thấy danh sách khách ghé trang cá nhân? | Chỉ chủ trang; mặc định tắt; khách ẩn danh khi người xem bật "Duyệt kín" | F04, F09 |
| Q12 | Bảng xếp hạng có cho rút tên không? | Có: `privacy.showOnLeaderboard` mặc định bật; tắt thì tên và bài của người đó không lên bảng. Điểm có chống buff (F08.R6) | F08, F09 |
| Q13 | Sticker do người dùng tạo có cần duyệt không? | Có, mod trường duyệt trước khi dùng chung; dùng riêng thì không cần | F05 |
| Q14 | Thành tựu do ai trao? | Người quản lý sự kiện (acc tổ chức có quyền mới `MANAGE_EVENTS`) và hệ thống (quy tắc tự động); không cho tự trao | F08 |
| Q15 | Radio có phát trực tiếp không, hay chỉ phát lúc 20:00 rồi nghe lại? | Công chiếu (premiere) 20:00 Chủ nhật, sau đó nghe lại; không livestream giọng thật ở giai đoạn đầu | F07 |
| Q16 | Thứ tự làm các tính năng mới (F05–F08) so với lộ trình Plan 5 | Giữ P1–P4 như cũ; lưu bút ưu tiên trước tháng 4/2027 cho khối 12 K59; radio và thành tựu sau | overview |
| Q17 | Logo Zalo, Locket không có trong bộ Phosphor | Dùng logo chính thức dạng SVG đơn sắc theo hướng dẫn thương hiệu của từng hãng, chỉ trong `SocialLinks`; ngoại lệ duy nhất của luật "một bộ icon" | F04, visual-language |
| Q18 | Khách chưa đăng nhập được xem bao nhiêu? | Hồ sơ công khai, bài công khai toàn nền tảng, confession khi trường bật `confession.publicWeb`; sau `web.guest.freeViews` lượt xem hoặc khi bấm tương tác thì hiện lời mời đăng ký; vẫn `noindex` như Plan 2 §6 | F11 |
| Q19 | Tính năng nào khoá theo cấp độ? | Chỉ tính năng dễ bị lạm dụng (tạo sticker, gửi lời nhắn radio, tạo bình chọn trong trường); không khoá tính năng cơ bản hay an toàn (báo cáo, chặn, confession) | F12 |

## Đã chốt

- **Q04** (07/12/2026): Confession một font viết tay duy nhất; màu giấy **ngẫu nhiên** do server gán khi đăng, người viết không chọn. Chỉnh font, màu nền chỉ áp dụng cho bài thường trên bảng tin (F02.R16). Cập nhật F03.R1–R2.
- **Q09** (07/12/2026): Confession chỉ hashtag, không gắn thẻ người thật (F02.R13).
- **Q07** (07/12/2026): Radio là **một file âm thanh liền mạch** do server ghép (TTS mở đầu, bài 1, TTS chuyển tiếp, bài 2, …, TTS kết). Chủ dự án muốn lấy bài theo yêu cầu trên Spotify và tải bằng công cụ như yt-dlp, chấp nhận rủi ro vì quy mô nhỏ. **Ghi chú của Claude:** tải và phát lại nhạc thương mại vi phạm điều khoản Spotify, YouTube và quyền tác giả; Claude không viết phần tải nhạc. Pipeline ghép và registry `RadioMusicSource` vẫn làm đầy đủ, nguồn nào được cắm vào là quyết định và trách nhiệm của chủ dự án (F07 §3b). Chủ dự án yêu cầu lần hai (07/12) viết đặc tả backend cho nguồn tải tạm thời; Claude vẫn không viết đặc tả hay code cho phần tải nhạc bản quyền.
- **Liên kết mạng xã hội trong bio, xem không cần đăng nhập, XP và cấp độ** (07/12/2026): chủ dự án yêu cầu; đặc tả ở F04 §6, F11, F12.
