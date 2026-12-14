// Next thay hai biến công khai lúc đóng gói trình duyệt.
/* eslint-disable no-restricted-syntax */
export const useLocalFixtures =
  process.env.NODE_ENV === 'development' &&
  process.env.NEXT_PUBLIC_LTT_FIXTURES === '1';

/** Dev: thư mục nền bản đồ thử (tiles.pmtiles, fonts/, sprites/) cho dữ liệu giả. */
export const fixtureBasemapBase = useLocalFixtures
  ? (process.env.NEXT_PUBLIC_LTT_FIXTURE_BASEMAP ?? '')
  : '';
/* eslint-enable no-restricted-syntax */
