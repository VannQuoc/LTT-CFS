import { z } from 'zod';
import { reactionKind } from '../p1-wire.js';
import { config, defineConfigSection } from './registry.js';

export const contentConfig = defineConfigSection(
  'content',
  'Bài viết và confession',
  {
    'content.story.overlayLength': config(
      z.int().min(1).max(1000),
      250,
      'Độ dài chữ trên story',
      'Số ký tự tối đa cho lớp chữ của story.',
      ['content'],
    ),
    'content.story.pageSize': config(
      z.int().min(1).max(100),
      30,
      'Cỡ trang story',
      'Số mục mỗi trang danh sách vòng story và người xem.',
      ['content', 'community'],
    ),
    'content.story.maxPerAuthor': config(
      z.int().min(1).max(100),
      20,
      'Số story còn hạn mỗi người',
      'Giới hạn số story đồng thời hiển thị của một người.',
      ['content', 'community', 'media'],
    ),
    'content.story.closeFriendsLimit': config(
      z.int().min(1).max(500),
      100,
      'Số bạn thân tối đa',
      'Số người được thêm vào danh sách người xem story riêng.',
      ['content', 'community'],
    ),
    'content.post.expiryHours': config(
      z.strictObject({
        hour: z.int().min(1).max(24),
        day: z.int().min(1).max(24),
        three_days: z.int().min(1).max(72),
        week: z.int().min(1).max(168),
      }),
      { hour: 1, day: 24, three_days: 72, week: 168 },
      'Các thời hạn tự xoá bài viết',
      'Số giờ ứng với mỗi lựa chọn khi tạo bài.',
      ['content'],
      { unit: 'giờ', scopes: ['platform', 'school'] },
    ),
    'content.post.optionsCacheSeconds': config(
      z.int().min(0).max(120),
      30,
      'Hạn cache tuỳ chọn bài viết',
      'Thời gian giữ phản hồi riêng tư của trình soạn bài.',
      ['content'],
      { unit: 'giây' },
    ),
    'content.hashtag.maxPerPost': config(
      z.int().min(0).max(50),
      10,
      'Giới hạn hashtag',
      'Số hashtag khác nhau được lập chỉ mục cho mỗi bài.',
      ['content'],
    ),
    'content.hashtag.trendingWindowHours': config(
      z.int().min(1).max(720),
      168,
      'Cửa sổ hashtag thịnh hành',
      'Chỉ đếm các bài đăng trong số giờ này.',
      ['content'],
      { unit: 'giờ' },
    ),
    'content.hashtag.trendingLimit': config(
      z.int().min(1).max(100),
      10,
      'Giới hạn hashtag thịnh hành',
      'Số hashtag tối đa mỗi lần đọc.',
      ['content'],
    ),
    'content.search.maxResults': config(
      z.int().min(1).max(100),
      20,
      'Giới hạn kết quả tìm kiếm',
      'Số kết quả tối đa trên mỗi loại tìm kiếm.',
      ['content', 'community', 'campus'],
    ),
    'content.moderation.contextComments': config(
      z.int().min(0).max(20),
      5,
      'Bình luận ngữ cảnh',
      'Số bình luận quanh mục bị báo cáo.',
      ['content'],
    ),
    'content.cleanup.batchSize': config(
      z.int().min(1).max(1000),
      100,
      'Lô dọn nội dung',
      'Số bản ghi tối đa trong một lô dọn nội dung.',
      ['content'],
    ),
    'content.cleanup.intervalSeconds': config(
      z.int().min(1).max(60),
      60,
      'Chu kỳ dọn nội dung',
      'Khoảng thời gian giữa hai lần dọn nội dung.',
      ['content'],
    ),
    'content.cleanup.expiryGraceHours': config(
      z.int().min(0).max(1),
      1,
      'Thời gian chờ dọn nội dung hết hạn',
      'Khoảng chờ để tiếp nhận báo cáo sát giờ.',
      ['content'],
    ),
    'content.mention.maxPerItem': config(
      z.int().min(0).max(50),
      10,
      'Giới hạn nhắc tên',
      'Số handle khác nhau tối đa được phân giải trong mỗi bài viết hoặc bình luận.',
      ['content'],
    ),
    'content.post.maxLength': config(
      z.int().min(1),
      2000,
      'Độ dài bài viết',
      'Số ký tự tối đa mỗi bài viết.',
      ['content'],
      { unit: 'ký tự' },
    ),
    'content.post.maxImages': config(
      z.int().min(1),
      10,
      'Số ảnh mỗi bài',
      'Số ảnh đính kèm tối đa.',
      ['content'],
    ),
    'content.comment.maxLength': config(
      z.int().min(1),
      2000,
      'Độ dài bình luận',
      'Số ký tự tối đa mỗi bình luận.',
      ['content'],
      { unit: 'ký tự' },
    ),
    'content.comment.pageSize': config(
      z.int().min(1).max(100),
      20,
      'Số bình luận mỗi trang',
      'Số bình luận mặc định mỗi trang.',
      ['content'],
    ),
    'content.comment.maxPageSize': config(
      z.int().min(1).max(100),
      50,
      'Số bình luận tối đa mỗi trang',
      'Số bình luận tối đa mỗi yêu cầu.',
      ['content'],
    ),
    'content.confession.roundingMinutes': config(
      z.int().min(1),
      60,
      'Làm tròn giờ confession',
      'Bước làm tròn thời gian đăng công khai.',
      ['content'],
      { unit: 'phút' },
    ),
    'content.confession.randomDelayMinutes': config(
      z
        .tuple([z.int().min(1).max(10), z.int().min(1).max(10)])
        .refine(([min, max]) => min <= max),
      [1, 10],
      'Khoảng chờ đăng confession',
      'Hai đầu của khoảng chờ ngẫu nhiên trước khi hiện bài.',
      ['content'],
      { unit: 'phút' },
    ),
    'content.reaction.kinds': config(
      z
        .array(reactionKind)
        .min(1)
        .max(12)
        .refine((values) => new Set(values).size === values.length),
      ['like', 'love', 'haha', 'wow', 'sad', 'angry'],
      'Loại cảm xúc',
      'Các loại cảm xúc người dùng được thả.',
      ['content', 'web'],
    ),
    'content.reaction.maxBatch': config(
      z.int().min(1).max(100),
      50,
      'Số đối tượng mỗi lần đọc cảm xúc',
      'Tổng số bài viết và bình luận tối đa trong một lần đọc cảm xúc.',
      ['content'],
    ),
    'content.post.expiryOptionsHours': config(
      z
        .array(z.int().min(1).max(168))
        .min(1)
        .refine((values) => new Set(values).size === values.length),
      [1, 24, 72, 168],
      'Mức hẹn giờ tự xoá',
      'Các hạn mà người đăng có thể chọn, tối đa bảy ngày.',
      ['content', 'web'],
      { unit: 'giờ' },
    ),
  },
);
