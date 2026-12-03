'use client';

import { Button } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { PublicHeader } from '@/shared/ui/public-header';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <>
      <PublicHeader />
      <main className="status-page">
        <p className="status-code">LTT Confession</p>
        <h1>Chưa mở được trang này</h1>
        <p>Bạn thử tải lại trang hoặc quay về trang chủ nhé.</p>
        <div className="home-actions">
          <Button onClick={reset}>Thử lại</Button>
          <Button asChild variant="secondary">
            <ProgressLink href="/">Về trang chủ</ProgressLink>
          </Button>
        </div>
      </main>
    </>
  );
}
