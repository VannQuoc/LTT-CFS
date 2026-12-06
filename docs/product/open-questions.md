# Câu hỏi cần chủ dự án chốt

> Cập nhật: 07/12/2026. Mỗi câu có đề xuất. Khi chưa chốt, plan đã duyệt thắng; bản mẫu đang làm theo đề xuất.
> Chốt xong thì ghi "Đã chốt: …" vào câu đó và cập nhật file tính năng liên quan.

| ID | Câu hỏi | Đề xuất | Ảnh hưởng |
|---|---|---|---|
| Q01 | Tên hiển thị "LTT CFS" thay cho "LTT Confession" (Plan 2)? | Dùng LTT CFS cho UI, giữ tên kỹ thuật | overview, frontend |
| Q02 | Đăng ký có bắt buộc chọn khối không? | Bắt buộc với form, Google hỏi ở onboarding; cho chọn "Cựu HS" | F01 |
| Q03 | Xác minh khoá thế nào? | Không xác minh khi đăng ký; nhãn "đã xác minh" khi được duyệt vào nhóm khối hoặc lớp (F01.R3) | F01, F04 |
| Q04 | Confession dùng một font viết tay cố định, trong khi Plan 2 §3.2 giới hạn font tay ở tiêu đề ≤ 2 dòng | Cho phép riêng thân confession dùng Patrick Hand (tối đa `content.confession.maxChars`), người viết không chọn font hay màu (màu theo số `#CFS`, Plan 2 §4.1; bản mẫu đang dùng 5 màu, plan ghi 6: theo plan) | F03, visual-language |
| Q05 | Bảng màu sổ tay (giấy, note nhiều màu) khác accent xanh của `brand-explorer.html` | Giữ token gốc của brand-explorer làm khung; màu note chỉ dùng trong ConfessionNote và lưu bút | visual-language |
| Q06 | Gradient, bóng đổ trên trang cá nhân trái checklist chống "AI slop" (Plan 2 §2) | Chỉ cho trong **nội dung người dùng tự chọn** (theme hồ sơ, banner); khung app vẫn phẳng | F04 |
| Q07 | Spotify không cho phát lại nhạc qua radio của mình (bản quyền phát sóng); preview 30 giây có thể không còn cho app mới (chưa kiểm chứng) | Một số radio = các đoạn giọng TTS + danh sách bài dạng nhúng Spotify mà mỗi người nghe tự bấm phát; không tự ghép nhạc vào file âm thanh | F05, F07 |
| Q08 | Khoá GIPHY: dùng gói nào, ai đăng ký? | Chủ dự án tạo key, server giữ, có ghi "Powered by GIPHY"; bộ lọc rating `g` | F05 |
| Q09 | Confession có được gắn thẻ người thật không? | Không: chỉ hashtag. Gắn thẻ trong confession dễ thành bắt nạt và không kiểm duyệt kịp | F02, F03 |
| Q10 | Ngày mở lưu bút "cuối khoá" | Khoá config `guestbook.sealOpenDate` theo khoá, mặc định ngày bế giảng khối 12 | F06 |
| Q11 | Ai thấy danh sách khách ghé trang cá nhân? | Chỉ chủ trang; mặc định tắt; khách ẩn danh khi người xem bật "Duyệt kín" | F04, F09 |
| Q12 | Bảng xếp hạng có cho rút tên không? | Có: `privacy.showOnLeaderboard` mặc định bật; tắt thì tên và bài của người đó không lên bảng. Điểm có chống buff (F08.R6) | F08, F09 |
| Q13 | Sticker do người dùng tạo có cần duyệt không? | Có, mod trường duyệt trước khi dùng chung; dùng riêng thì không cần | F05 |
| Q14 | Thành tựu do ai trao? | Người quản lý sự kiện (acc tổ chức có quyền mới `MANAGE_EVENTS`) và hệ thống (quy tắc tự động); không cho tự trao | F08 |
| Q15 | Radio có phát trực tiếp không, hay chỉ phát lúc 20:00 rồi nghe lại? | Công chiếu (premiere) 20:00 Chủ nhật, sau đó nghe lại; không livestream giọng thật ở giai đoạn đầu | F07 |
| Q16 | Thứ tự làm các tính năng mới (F05–F08) so với lộ trình Plan 5 | Giữ P1–P4 như cũ; lưu bút ưu tiên trước tháng 4/2027 cho khối 12 K59; radio và thành tựu sau | overview |

## Đã chốt

(chưa có)
