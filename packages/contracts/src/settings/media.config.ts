import { z } from 'zod';
import { mediaType } from '../media-wire.js';
import { config, defineConfigSection } from './registry.js';

const mediaSection = defineConfigSection('media', 'Ảnh và media', {
  'media.api.assetBatchLimit': config(
    z.int().min(1).max(100),
    20,
    'Số media đọc mỗi lô',
    'Số ID tối đa trong một lần đọc nhiều media.',
    ['media'],
  ),
  'media.upload.ticketSeconds': config(
    z.int().min(30).max(600),
    600,
    'Hạn phiếu tải ảnh',
    'Thời hạn URL PUT của một phiếu tải ảnh.',
    ['media'],
    { unit: 'giây' },
  ),
  'media.worker.sweepSeconds': config(
    z.int().min(15).max(60),
    60,
    'Chu kỳ dọn ảnh',
    'Chu kỳ dọn ảnh mồ côi và hết hạn.',
    ['media'],
    { unit: 'giây' },
  ),
  'media.upload.imageTypes': config(
    z
      .array(mediaType)
      .min(1)
      .max(mediaType.options.length)
      .refine((types) => new Set(types).size === types.length),
    [...mediaType.options],
    'Định dạng ảnh cho phép',
    'Chỉ cấp phiếu cho các loại ảnh được cấu hình.',
    ['media'],
  ),
  'media.basemap.maxFileMB': config(
    z.int().min(1).max(512),
    128,
    'Dung lượng tối đa mỗi file nền bản đồ',
    'Giới hạn mỗi file (PMTiles, font, sprite) Campus được tải lên khi tạo nền bản đồ.',
    ['media'],
    { unit: 'MB' },
  ),
  'media.upload.maxImageMB': config(
    z.int().min(1).max(25),
    10,
    'Dung lượng tối đa mỗi ảnh',
    'Ảnh lớn hơn bị từ chối khi xin phiếu upload. Ứng dụng vẫn nén ảnh trước khi gửi.',
    ['media', 'web'],
    { unit: 'MB' },
  ),
  'media.upload.maxImageEdgePx': config(
    z.int().min(1).max(1600),
    1600,
    'Cạnh dài ảnh',
    'Cạnh dài tối đa của ảnh sau xử lý.',
    ['media'],
    { unit: 'px' },
  ),
  'media.upload.maxVideoMB': config(
    z.int().min(1).max(24),
    12,
    'Dung lượng video story',
    'Dung lượng tối đa cho video MP4 do trình duyệt nén.',
    ['media'],
    { unit: 'MiB' },
  ),
  'media.upload.maxVideoSeconds': config(
    z.int().min(1).max(15),
    15,
    'Độ dài video',
    'Giới hạn độ dài video tải lên.',
    ['media'],
    { unit: 'giây' },
  ),
  'media.upload.storyVideoOptionsCacheSeconds': config(
    z.int().min(1).max(30),
    15,
    'Thời gian giữ giới hạn video',
    'Số giây trình duyệt được giữ cấu hình tải video story của phiên.',
    ['media'],
    { unit: 'giây' },
  ),
  'media.scanner.sensitiveThreshold': config(
    z.number().min(0).max(0.99).nullable(),
    null,
    'Ngưỡng cảnh báo ảnh',
    'Chốt sau khi đo trên bộ ảnh thử ở P1.',
    ['media'],
    { scopes: ['platform', 'school'], risk: 'high' },
  ),
  'media.scanner.restrictedThreshold': config(
    z.number().min(0.5).max(0.99),
    0.85,
    'Ngưỡng ẩn ảnh chờ duyệt',
    'Điểm từ ngưỡng này đưa ảnh vào hàng chờ kiểm duyệt.',
    ['media'],
    { scopes: ['platform', 'school'], risk: 'high' },
  ),
  'media.signedUrlMinutes': config(
    z.int().min(1).max(60),
    60,
    'Hạn URL ký',
    'Hạn tối đa của URL xem media riêng tư.',
    ['media'],
    { unit: 'phút', risk: 'high' },
  ),
  'media.viewOnce.signedSeconds': config(
    z.int().min(1).max(30),
    30,
    'Hạn URL ảnh xem một lần',
    'Thời gian sống tối đa của URL sau khi người nhận mở ảnh.',
    ['media'],
    { unit: 'giây', risk: 'high' },
  ),
  'media.upload.orphanHours': config(
    z.int().min(1).max(24),
    24,
    'Hạn file mồ côi',
    'Dọn tệp tải lên chưa được gắn vào nội dung.',
    ['media'],
    { unit: 'giờ' },
  ),
  'media.worker.sweepBatchSize': config(
    z.int().min(1).max(1000),
    100,
    'Cỡ lô dọn ảnh',
    'Số tài sản hết hạn lấy trong một giao dịch dọn.',
    ['media'],
  ),
  'media.worker.expiredGraceMinutes': config(
    z.int().min(60).max(90),
    60,
    'Thời gian đệm ảnh hết hạn',
    'Chờ sau hạn của tài sản trước khi dọn.',
    ['media'],
    { unit: 'phút' },
  ),
  'media.worker.retryMs': config(
    z.int().min(100).max(3600000),
    1000,
    'Khoảng chờ xử lý ảnh lại',
    'Thời gian chờ sau lỗi tạm thời của tác vụ ảnh.',
    ['media'],
    { unit: 'ms' },
  ),
  'media.worker.blurhash': config(
    z.strictObject({
      previewEdge: z.int().min(8).max(128),
      componentsX: z.int().min(1).max(9),
      componentsY: z.int().min(1).max(9),
    }),
    { previewEdge: 32, componentsX: 4, componentsY: 3 },
    'Chất lượng ảnh xem trước',
    'Cạnh ảnh lấy mẫu và số thành phần màu của BlurHash.',
    ['media'],
  ),
  'media.worker.webp': config(
    z.strictObject({
      quality: z.int().min(1).max(100),
      alphaQuality: z.int().min(0).max(100),
      effort: z.int().min(0).max(6),
    }),
    { quality: 80, alphaQuality: 100, effort: 4 },
    'Chất lượng bản WebP',
    'Chất lượng màu, độ trong suốt và mức công sức nén ảnh.',
    ['media'],
  ),
  'media.worker.native': config(
    z.strictObject({
      threads: z.int().min(1).max(8),
      cacheMemoryMiB: z.int().min(0).max(128),
      cacheFiles: z.int().min(0).max(32),
      cacheItems: z.int().min(0).max(200),
    }),
    { threads: 1, cacheMemoryMiB: 0, cacheFiles: 0, cacheItems: 0 },
    'Tài nguyên bộ xử lý ảnh',
    'Số luồng cho mỗi ảnh, dung lượng MiB, số tệp và số mục cache native. Giá trị cache 0 tắt phần tương ứng.',
    ['media'],
    { risk: 'high' },
  ),
  'media.worker.pollMs': config(
    z.int().min(100).max(60000),
    1000,
    'Chu kỳ đọc hàng đợi ảnh',
    'Khoảng chờ khi không có ảnh cần xử lý.',
    ['media'],
    { unit: 'ms' },
  ),
  'media.worker.maxImageMegapixels': config(
    z.int().min(1).max(40),
    40,
    'Giới hạn ảnh đầu vào',
    'Giới hạn số pixel trước khi giải mã ảnh.',
    ['media'],
    { unit: 'MP' },
  ),
  'media.worker.videoValidation': config(
    z.strictObject({
      brands: z
        .array(
          z.enum([
            'isom',
            'iso2',
            'iso4',
            'iso5',
            'iso6',
            'mp41',
            'mp42',
            'avc1',
          ]),
        )
        .min(1)
        .max(8),
      maxBitrateKbps: z.int().min(128).max(20_000),
      maxMetadataKiB: z.int().min(16).max(512),
      maxBoxes: z.int().min(32).max(1024),
      maxDepth: z.int().min(6).max(12),
    }),
    {
      brands: ['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1'],
      maxBitrateKbps: 8000,
      maxMetadataKiB: 256,
      maxBoxes: 256,
      maxDepth: 8,
    },
    'Kiểm tra cấu trúc MP4',
    'Nhãn MP4 hợp lệ, bitrate tối đa (kbit/s), dung lượng hộp mô tả (KiB), số hộp và độ sâu tối đa.',
    ['media'],
  ),
  'media.worker.maxVideoHeight': config(
    z.int().min(1).max(1080),
    1080,
    'Chiều cao video đầu vào',
    'Giới hạn cạnh dài của khung hình video.',
    ['media'],
    { unit: 'px' },
  ),
  'media.worker.maxVideoFps': config(
    z.int().min(1).max(60),
    60,
    'Tốc độ khung hình',
    'Giới hạn tốc độ khung hình trung bình của video tải lên.',
    ['media'],
    { unit: 'fps' },
  ),
  'media.worker.imageTimeoutSeconds': config(
    z.int().min(1).max(20),
    20,
    'Hạn xử lý ảnh',
    'Huỷ tác vụ xử lý ảnh khi quá hạn.',
    ['media'],
    { unit: 'giây' },
  ),
  'media.worker.videoTimeoutSeconds': config(
    z.int().min(1).max(90),
    90,
    'Hạn xử lý video',
    'Huỷ kiểm tra video khi quá hạn.',
    ['media'],
    { unit: 'giây' },
  ),
  'media.worker.scanTimeoutSeconds': config(
    z.int().min(1).max(10),
    10,
    'Hạn quét ảnh',
    'Huỷ tác vụ quét ảnh khi quá hạn.',
    ['media'],
    { unit: 'giây' },
  ),
});

export const scannerThresholds = z
  .object({
    'media.scanner.sensitiveThreshold':
      mediaSection.entries['media.scanner.sensitiveThreshold'].schema,
    'media.scanner.restrictedThreshold':
      mediaSection.entries['media.scanner.restrictedThreshold'].schema,
  })
  .refine(
    (values) =>
      values['media.scanner.sensitiveThreshold'] === null ||
      values['media.scanner.restrictedThreshold'] >
        values['media.scanner.sensitiveThreshold'],
    {
      message: 'Ngưỡng ẩn ảnh phải lớn hơn ngưỡng cảnh báo.',
      path: ['media.scanner.restrictedThreshold'],
    },
  );

export const mediaConfig = {
  ...mediaSection,
  constraint: { id: 'media.scanner.thresholds', schema: scannerThresholds },
};
