import { resolve } from 'node:path';
import type { NextConfig } from 'next';

// Plan 2 §5: một cách render ở mọi hồ sơ máy; không dùng tối ưu ảnh của Next.js trên server.
const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: resolve(import.meta.dirname, '../..'),
  agentRules: false,
  images: { unoptimized: true },
  poweredByHeader: false,
  transpilePackages: ['@ltt/design-tokens'],
};

export default config;
