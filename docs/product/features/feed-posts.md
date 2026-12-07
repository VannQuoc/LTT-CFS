# F02 · Bảng tin, bài viết, hashtag, gắn thẻ

> Trạng thái: đề xuất · Giai đoạn: P1 (bảng tin, bài, bình luận, cảm xúc đã có trong Plan 5); hashtag và gắn thẻ là bổ sung · Service chủ: content (bài, hashtag, gắn thẻ), notification (báo khi được gắn thẻ) · Bản mẫu: `?s=home`, `?s=compose`, `?s=post`, `?s=explore` · Plan liên quan: Plan 2 §8.2–§8.4, Plan 4 §4

## 1. Mục tiêu

Một bảng tin chung cho bài thường và confession, chia tab Dành cho bạn / Đang theo dõi / Tin trường. Không có tab Confession riêng: nút **+** mở sheet chọn loại (bài viết, confession, story, Khoảnh khắc, lưu bút). Hashtag gom chủ đề, gắn thẻ kéo bạn bè vào cuộc trò chuyện.

## 2. Bảng tin

- **R1** Ba tab: `for-you` (xếp theo độ hot và quan hệ, F08), `following` (theo thời gian, acc đang theo dõi và nhóm đã vào), `school` (bài của acc trường, Đoàn, CLB đã xác minh). Tab mặc định: `feed.defaultTab` (config, mặc định `for-you`).
- **R2** Confession hiện trong bảng tin như giấy note (F03), xen giữa bài thường theo cùng thuật toán.
- **R3** Thẻ bài: avatar, tên, nhãn acc tổ chức hoặc huy hiệu xác minh, thời gian, nội dung, đính kèm (ảnh, bình chọn, địa điểm, sự kiện, nhạc, GIF), thanh cảm xúc nhấn giữ, bình luận, chia sẻ, lưu.
- **R4** Phân trang bằng con trỏ, không dùng offset (Plan 4).

## 3. Soạn bài

- **R5** Đăng với acc đang dùng (F01.R9). Phạm vi: Công khai trong trường, Nhóm, Bạn bè.
- **R6** Thanh công cụ: `#` chèn hashtag, `@` chèn gắn thẻ, GIF, sticker, emoji riêng, nhạc (F05); hàng chip: bình chọn, địa điểm, sự kiện. Mỗi loại đính kèm là một mục trong registry đính kèm (Plan 1 §5), không thêm nhánh `if` trong lõi.
- **R7** Mỗi bài tối đa `content.post.maxAttachments` đính kèm và một bản nhạc.
- **R16** Bài thường (không phải confession) được **chỉnh trình bày**: nền màu cho bài chữ ngắn (bộ nền có sẵn, như status nền màu), chọn font trong bộ đã duyệt cho bài chữ ngắn. Chỉ áp dụng trên bảng tin, không áp vào confession (đã chốt Q04). Bài dài hơn `content.post.styledMaxChars` thì tự về kiểu thường.

## 4. Hashtag

- **R8** Cú pháp `#` + chữ, số, gạch dưới, hỗ trợ tiếng Việt có dấu; so khớp không phân biệt hoa thường, bỏ dấu khi so (`#ThiHK1` = `#thihk1`). Lưu dạng chuẩn hoá và dạng hiển thị đầu tiên.
- **R9** Tối đa `content.hashtag.maxPerPost` (mặc định 10). Trang hashtag `/tag/[tag]`: bài mới nhất, bài hot, số bài trong 7 ngày.
- **R10** Gợi ý khi gõ `#`: hashtag hot trong trường (cache Valkey, TTL `content.hashtag.suggestTtlSec`).
- **R11** Mod trường chặn được một hashtag (không gợi ý, không có trang); bài vẫn còn.

## 5. Gắn thẻ (mention)

- **R12** `@handle` trong bài và bình luận thường. Gợi ý: bạn bè, người theo dõi nhau, thành viên nhóm hiện tại.
- **R13** **Confession không gắn thẻ được** (nút `@` tắt, server từ chối `@handle` hợp lệ trong confession và hiện như chữ thường). Lý do và đề xuất: Q09.
- **R14** Người bị gắn thẻ nhận thông báo loại `post.mentioned` qua registry loại thông báo. Người đó chặn tác giả, hoặc tắt "Cho phép gắn thẻ" (F09), thì không nhận và tên không thành link.
- **R15** Tối đa `content.mention.maxPerPost` (mặc định 20). Gỡ thẻ của chính mình được từ menu bài.

## 6. Dữ liệu và sự kiện

| Dữ liệu | Ghi chú |
|---|---|
| `post_hashtags(post_id, tag_norm)` | content; chỉ mục theo `tag_norm, created_at` |
| `post_mentions(post_id, account_id)` | content; xoá khi người đó gỡ thẻ |

Sự kiện mới (qua outbox): `content.post.mentioned.v1` `{postId, mentionedAccountId, actorAccountId}`. Không phát cho confession.

## 7. Khoá config

`feed.defaultTab`, `content.post.maxAttachments`, `content.hashtag.maxPerPost`, `content.hashtag.suggestTtlSec`, `content.mention.maxPerPost`, `content.post.styledMaxChars`. Tính năng: `content.hashtags`, `content.mentions`.

## 8. Câu hỏi mở

Q09.
