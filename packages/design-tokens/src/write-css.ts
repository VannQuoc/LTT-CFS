import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tokensCss } from './css.js';

// Chạy sau `tsc`: ghi dist/tokens.css cạnh file JS đã build.
writeFileSync(
  fileURLToPath(new URL('./tokens.css', import.meta.url)),
  tokensCss(),
);
