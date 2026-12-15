import type { Metadata } from 'next';
import {
  BookOpenIcon,
  CaretRightIcon,
  ChalkboardTeacherIcon,
  EyeSlashIcon,
  FlagIcon,
  ForkKnifeIcon,
  LockSimpleIcon,
  MapPinIcon,
  PencilSimpleIcon,
  RadioIcon,
  ShieldCheckIcon,
  TrophyIcon,
} from '@phosphor-icons/react/dist/ssr';
import type { Icon } from '@phosphor-icons/react';
import { confessionColorFor } from '@ltt/design-tokens';
import { HomeRedirect } from '@/features/auth/components/home-redirect';
import { ConfessionNote } from '@/features/confession';
import { Button } from '@/shared/ui';
import { BrandLink } from '@/shared/ui/brand';
import { ProgressLink } from '@/shared/ui/progress-link';
import { PublicHeader } from '@/shared/ui/public-header';
import { siteDescription } from './site';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  openGraph: {
    title: 'LTT CFS',
    description: siteDescription,
    url: '/',
    type: 'website',
    locale: 'vi_VN',
  },
};

/** Bài mẫu minh hoạ, không phải dữ liệu thật của trường. */
const examples = [
  {
    number: 1286,
    body: 'Gửi bạn nam áo khoác xám hay ngồi bàn cuối thư viện tầng 2: hôm mưa cảm ơn bạn đã cho mình đứng chung ô tới cổng. Mình quên hỏi tên.',
  },
  {
    number: 1285,
    body: 'Mong thầy dạy Lý đọc được: tụi em hiểu bài hơn hẳn từ khi thầy cho làm thí nghiệm trên lớp.',
  },
  {
    number: 1284,
    body: 'Bạn nào để quên hộp cơm có hình con vịt ở phòng Tin học thì xuống lấy nhé, con vịt đang nhìn mình rất tội.',
  },
];

type Feature = { icon: Icon; title: string; body: string; soon?: boolean };

const features: Feature[] = [
  {
    icon: PencilSimpleIcon,
    title: 'Confession giấy note',
    body: 'Viết điều khó nói, dán lên bảng tin của trường. Ban quản lý duyệt trước khi đăng.',
  },
  {
    icon: ChalkboardTeacherIcon,
    title: 'Thầy cô',
    body: 'Đánh giá cách dạy theo kiểu dễ thương, có thể ẩn danh.',
  },
  {
    icon: ForkKnifeIcon,
    title: 'Ăn gì quanh trường',
    body: 'Bản đồ quán quanh cổng trường, có giá, giờ mở cửa và review của bạn bè.',
  },
  {
    icon: BookOpenIcon,
    title: 'Lưu bút',
    body: 'Viết cho bạn ngay hôm nay, hoặc niêm phong tới ngày bế giảng.',
    soon: true,
  },
  {
    icon: RadioIcon,
    title: 'LTT Radio',
    body: 'Gửi lời nhắn kèm bài hát, nghe lên sóng lúc 20:00 mỗi Chủ nhật.',
    soon: true,
  },
  {
    icon: TrophyIcon,
    title: 'Thành tựu và xếp hạng',
    body: 'Tham gia sự kiện của trường để nhận thành tựu và lên cấp.',
    soon: true,
  },
];

const safety: { icon: Icon; title: string; body: string }[] = [
  {
    icon: ShieldCheckIcon,
    title: 'Duyệt trước khi đăng',
    body: 'Confession qua ban quản lý của trường.',
  },
  {
    icon: EyeSlashIcon,
    title: 'Giấu tên thật sự',
    body: 'Không ai, kể cả bạn bè, biết bạn là người viết.',
  },
  {
    icon: FlagIcon,
    title: 'Báo cáo một chạm',
    body: 'Nội dung xấu được gỡ nhanh, có người phụ trách.',
  },
  {
    icon: LockSimpleIcon,
    title: 'Bạn quyết định ai thấy',
    body: 'Hồ sơ và bài viết đều có chế độ riêng tư.',
  },
];

function Actions() {
  return (
    <div className="ld-actions">
      <Button asChild size="md" className="ld-cta">
        <ProgressLink href="/register">Tạo tài khoản</ProgressLink>
      </Button>
      <Button asChild variant="secondary" size="md" className="ld-cta">
        <ProgressLink href="/login">Đăng nhập</ProgressLink>
      </Button>
    </div>
  );
}

/** Landing theo màn `landing` của bản mẫu cfs (docs/product/features/public-web.md §1a). */
export default function HomePage() {
  return (
    <>
      <HomeRedirect />
      <PublicHeader>
        <nav className="ld-nav" aria-label="Mục trên trang">
          <a href="#features">Tính năng</a>
          <a href="#confession">Confession</a>
        </nav>
        <Button asChild variant="secondary" size="sm">
          <ProgressLink href="/login">Đăng nhập</ProgressLink>
        </Button>
        <Button asChild size="sm" className="ld-head-register">
          <ProgressLink href="/register">Đăng ký</ProgressLink>
        </Button>
      </PublicHeader>
      <main id="main-content" className="landing">
        <section className="ld-hero" aria-labelledby="home-title">
          <div className="ld-hero-text">
            <p className="ld-eyebrow">
              <MapPinIcon size={16} aria-hidden="true" />
              Chỉ dành cho học sinh và cựu học sinh THPT Lý Tự Trọng
            </p>
            <h1 id="home-title">
              Góc nhỏ của <span className="ld-hand">Lý Tự Trọng</span>
            </h1>
            <p className="ld-lead">
              Bảng tin của trường, confession viết như giấy note, thầy cô và cả
              quán ăn quanh cổng. Tất cả ở một chỗ.
            </p>
            <Actions />
            <a className="ld-peek" href="#confession">
              Xem thử confession <CaretRightIcon size={14} aria-hidden="true" />
            </a>
          </div>
          <div className="ld-stack" aria-hidden="true">
            {examples.map(({ number, body }, index) => {
              const color = confessionColorFor(number);
              return (
                <div
                  key={number}
                  className="ld-paper"
                  data-index={index}
                  style={{
                    background: 'var(--color-' + color + ')',
                    color: 'var(--color-' + color + '-fg)',
                  }}
                >
                  <span className="note-tape" />
                  <b>#CFS {number}</b>
                  <p>{body}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section
          id="confession"
          className="ld-section"
          aria-labelledby="hot-title"
        >
          <div className="ld-section-head">
            <h2 id="hot-title">Confession viết như giấy note</h2>
            <span>Bài mẫu</span>
          </div>
          <div className="ld-notes">
            {examples.map(({ number, body }) => (
              <ConfessionNote
                key={number}
                colorIndex={number}
                number={number}
                body={body}
                headingLevel="h3"
              />
            ))}
          </div>
        </section>

        <section
          id="features"
          className="ld-section"
          aria-labelledby="features-title"
        >
          <h2 id="features-title">Mọi thứ của trường, trong một app</h2>
          <ul className="ld-features">
            {features.map(({ icon: FeatureIcon, title, body, soon }) => (
              <li key={title}>
                <span className="shortcut-icon">
                  <FeatureIcon size={20} aria-hidden="true" />
                </span>
                <h3>
                  {title}
                  {soon && <span className="ld-soon">Sắp có</span>}
                </h3>
                <p>{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="ld-section" aria-labelledby="safety-title">
          <h2 id="safety-title">Vui nhưng an toàn</h2>
          <ul className="ld-safety">
            {safety.map(({ icon: SafetyIcon, title, body }) => (
              <li key={title}>
                <SafetyIcon size={20} aria-hidden="true" />
                <span>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="ld-final" aria-labelledby="join-title">
          <h2 id="join-title">Vào trường thôi</h2>
          <p>Mất chưa tới một phút.</p>
          <Actions />
        </section>
      </main>
      <footer className="ld-footer">
        <BrandLink />
        <p>© 2026 LTT CFS · Do học sinh làm cho học sinh</p>
      </footer>
    </>
  );
}
