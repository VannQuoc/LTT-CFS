import { Button } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { PublicHeader } from '@/shared/ui/public-header';

export default function NotFound() {
  return (
    <>
      <PublicHeader />
      <main className="status-page">
        <p className="status-code">404</p>
        <h1>Trang này không còn ở đây</h1>
        <p>Đường dẫn có thể đã đổi hoặc nội dung đã được gỡ.</p>
        <Button asChild>
          <ProgressLink href="/">Về trang chủ</ProgressLink>
        </Button>
      </main>
    </>
  );
}
