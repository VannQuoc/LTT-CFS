// Next thay hai biến công khai lúc đóng gói trình duyệt.
/* eslint-disable no-restricted-syntax */
export const useLocalFixtures =
  process.env.NODE_ENV === 'development' &&
  process.env.NEXT_PUBLIC_LTT_FIXTURES === '1';
/* eslint-enable no-restricted-syntax */
