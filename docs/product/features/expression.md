# F05 · GIF, emoji riêng, sticker, nhạc

> Trạng thái: đề xuất, cần RFC · Giai đoạn: đề xuất cùng P3 (story) · Service chủ: media (proxy GIPHY và Spotify, lưu ảnh sticker), community (bộ emoji, bộ sticker), content (đính kèm) · Bản mẫu: sheet `#picker` (GIF / Sticker / Emoji LTT), sheet `#music` trong `?s=compose` và bình luận ở `?s=post`

## 1. Mục tiêu

Thêm cách biểu đạt riêng của trường: GIF, emoji và sticker của LTT, gắn bài hát vào bài, story, hồ sơ.

## 2. Bộ chọn

- **R1** Một sheet có ba tab: GIF, Sticker, Emoji LTT. Có ô tìm, mục "Gần đây". Mở từ thanh công cụ soạn bài, bình luận, chat.
- **R2** Nội dung chèn vào là một **loại đính kèm** trong registry (`gif`, `sticker`) hoặc mã emoji `:ten:` trong văn bản; không thêm nhánh xử lý riêng trong lõi.

## 3. GIF (GIPHY)

- **R3** Client gọi `GET /media/gifs/search?q=` và `/media/gifs/trending` của media; media gọi GIPHY bằng khoá ở biến môi trường, cache kết quả `media.gif.cacheTtlSec`, giới hạn `media.gif.rateLimitPerMin` mỗi người.
- **R4** Bộ lọc nội dung `media.gif.rating` (mặc định `g`). Hiện "Powered by GIPHY" theo điều khoản.
- **R5** Bài chỉ lưu `gifId` và kích thước; ảnh tải từ CDN của GIPHY. Không gửi định danh người dùng cho GIPHY.

## 4. Emoji và sticker riêng

- **R6** Bộ của trường do người có quyền mới `MANAGE_EMOJI` (bit quyền **thêm vào**, không đổi bit cũ) quản lý trong mục Quản lý.
- **R7** Người dùng tạo sticker riêng: dùng riêng ngay; muốn đưa vào bộ chung thì gửi duyệt (Q13). Ảnh qua kiểm duyệt ảnh như avatar.
- **R8** Giới hạn: `media.sticker.maxBytes`, `media.sticker.maxPerUser`, `community.emoji.maxPerSchool`. Chỉ PNG, WebP, GIF động.

## 5. Nhạc (Spotify)

- **R9** Tìm bài qua `GET /media/tracks/search?q=`; media gọi Spotify Web API bằng client credentials ở server. Lưu `trackId`, tên, nghệ sĩ, ảnh bìa.
- **R10** Trong bài, story, hồ sơ: phát bằng **trình nhúng chính thức** của Spotify trên client; app không tải, lưu hay ghép âm thanh từ Spotify (điều khoản nhà phát triển Spotify). Radio dùng nguồn nhạc riêng (F07 §3b, Q07).
- **R11** Dùng ở: bài viết (một bài hát), story, widget "Đang nghe" trên hồ sơ, lời nhắn radio (F07).
- **R12** Confession không gắn nhạc (F03.R4).

## 6. Khoá config và bí mật

Config: `media.gif.cacheTtlSec`, `media.gif.rateLimitPerMin`, `media.gif.rating`, `media.sticker.maxBytes`, `media.sticker.maxPerUser`, `community.emoji.maxPerSchool`, `media.track.cacheTtlSec`. Bí mật (biến môi trường của media): `GIPHY_API_KEY`, `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`. Tính năng: `media.gifs`, `media.stickers`, `media.tracks`.

## 7. Câu hỏi mở

Q07, Q08, Q13. Trước khi viết code: tra Context7 hoặc tài liệu chính thức của GIPHY và Spotify Web API (điều khoản, preview, nhúng).
