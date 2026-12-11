import type { Metadata } from 'next';
import {
  ArrowDownIcon,
  ArrowRightIcon,
  LockSimpleIcon,
} from '@phosphor-icons/react/dist/ssr';
import { HomeRedirect } from '@/features/auth/components/home-redirect';
import { ConfessionNote } from '@/features/confession';
import { Button } from '@/shared/ui';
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

const examples = [
  {
    number: 1284,
    body: 'Bạn trực nhật lớp bên ơi, hôm mưa cảm ơn bạn đã chạy ra nhặt hộ mình chồng vở. Mình luống cuống quá, quên nói cảm ơn.',
  },
  {
    number: 1285,
    body: 'Có ai tập văn nghệ đến tối mà ra cổng vẫn còn hát không? Tụi mình đây.',
  },
  {
    number: 1286,
    body: 'Cuốn truyện để ở kệ thư viện có tờ giấy ghi “đọc đến trang 42 đi”. Đọc rồi. Bạn nói đúng.',
  },
];

export default function HomePage() {
  return (
    <>
      <HomeRedirect />
      <PublicHeader>
        <Button asChild variant="ghost" className="site-login">
          <ProgressLink href="/login">Đăng nhập</ProgressLink>
        </Button>
      </PublicHeader>
      <main id="main-content" className="public-main">
        <div className="home-grid">
          <section className="home-intro" aria-labelledby="home-title">
            <p className="school-name">THPT Lý Tự Trọng</p>
            <h1 id="home-title">
              Chuyện tụi mình
              <br />
              sau giờ tan học.
            </h1>
            <p className="home-description">
              Kể chuyện ở trường, tìm lại một lời cảm ơn hay gửi confession ẩn
              danh cho những điều bạn chưa kịp nói.
            </p>
            <div className="home-actions">
              <Button asChild>
                <ProgressLink href="/register">
                  Tạo tài khoản <ArrowRightIcon size={20} aria-hidden="true" />
                </ProgressLink>
              </Button>
              <a className="quiet-link" href="#examples">
                Đọc thử <ArrowDownIcon size={16} aria-hidden="true" />
              </a>
            </div>
            <p className="home-privacy">
              <LockSimpleIcon size={16} aria-hidden="true" />
              Tên của bạn được ẩn khi gửi confession.
            </p>
          </section>
          <section
            id="examples"
            className="sample-section"
            aria-labelledby="sample-title"
          >
            <div className="sample-heading">
              <h2 id="sample-title">Góc confession</h2>
              <span>Bài mẫu</span>
            </div>
            <div className="sample-list">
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
        </div>
      </main>
    </>
  );
}
