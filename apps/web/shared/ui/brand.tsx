import { ChatsCircleIcon } from '@phosphor-icons/react/dist/ssr';
import { ProgressLink } from './progress-link';

export const brandName = 'LTT Confession';

export function Wordmark() {
  return (
    <span className="wordmark">
      <span className="brand-mark">
        <ChatsCircleIcon size={24} aria-hidden="true" />
      </span>
      <span>{brandName}</span>
    </span>
  );
}

export function BrandLink() {
  return (
    <ProgressLink
      className="brand-link"
      href="/"
      aria-label="LTT Confession, trang chủ"
    >
      <Wordmark />
    </ProgressLink>
  );
}
