import { colors, confessionColors } from '@ltt/design-tokens';
import { Avatar, Button, EmptyState, Input, Skeleton } from '@/shared/ui';

// Bảng tham chiếu design system (Plan 5 P0, hạng mục Thiết kế). Màn hình sản phẩm làm từ P1.
export default function ReferencePage() {
  return (
    <main className="mx-auto flex max-w-[600px] flex-col gap-8 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-[28px] font-semibold">
          LTT Confession
        </h1>
        <p className="text-fg-muted">
          Bảng tham chiếu design system v1 (bản nháp, chờ duyệt).
        </p>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-[20px] font-semibold">Màu</h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Object.keys(colors).map((name) => (
            <li key={name} className="flex items-center gap-2 text-[13px]">
              <span
                className="size-6 rounded-sm border border-border"
                style={{ background: `var(--color-${name})` }}
              />
              {name}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-[20px] font-semibold">
          Thẻ confession
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {Object.keys(confessionColors).map((name, index) => (
            <article
              key={name}
              className="rounded-card p-4"
              style={{
                background: `var(--color-${name})`,
                color: `var(--color-${name}-fg)`,
              }}
            >
              <p className="font-heading text-[13px] font-semibold tabular-nums">
                #CFS{1024 + index}
              </p>
              <p>
                Ở lớp mình có ai thấy hôm nay sân trường đẹp lạ không? Ồ, ặc, Ỗ.
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-[20px] font-semibold">Thành phần</h2>
        <div className="flex flex-wrap gap-2">
          <Button>Gửi confession</Button>
          <Button variant="secondary">Lưu nháp</Button>
          <Button variant="ghost">Xem thêm</Button>
          <Button variant="danger">Xoá bài</Button>
        </div>
        <Input label="Biệt danh" hint="Hiện trên hồ sơ của bạn." />
        <div className="flex items-center gap-3">
          <Avatar name="Nguyễn Văn An" online />
          <Avatar anonymous />
          <Skeleton className="h-4 w-40" />
        </div>
        <EmptyState
          title="Chưa có bài viết nào"
          description="Bài viết của bạn bè và nhóm sẽ hiện ở đây."
        />
      </section>
    </main>
  );
}
