import { ProgressLink } from './progress-link';

export const brandName = 'LTT CFS';

/** Wordmark đã chốt: "LTT" trong ô đặc màu nhấn và "cfs" viết tay (visual-language §1). */
export function Wordmark() {
  return (
    <span className="wordmark" aria-label={brandName}>
      <span className="brand-mark" aria-hidden="true">
        LTT
      </span>
      <span className="brand-hand" aria-hidden="true">
        cfs
      </span>
    </span>
  );
}

export function BrandLink({ href = '/' }: { href?: string }) {
  return (
    <ProgressLink
      className="brand-link"
      href={href}
      aria-label={brandName + ', trang chủ'}
    >
      <Wordmark />
    </ProgressLink>
  );
}
