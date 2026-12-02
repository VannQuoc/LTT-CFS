// Lệnh gọi script của kit từ gốc repo, dùng cho cấu hình Codex (hook, MCP).
// Vì sao cần: Codex chạy lệnh hook và MCP với thư mục làm việc của phiên; mở Codex ở thư mục con thì
// đường dẫn tương đối `tools/agent-kit/...` không còn đúng. Codex không có biến kiểu $CLAUDE_PROJECT_DIR.
// Cách giải: `node -e` tìm gốc bằng `git rev-parse --show-toplevel` rồi nạp script ngay trong tiến trình đó,
// với process.argv giống hệt khi chạy `node <script> ...`.
// Đoạn mã không chứa nháy kép, $, %, !, dấu huyền, &, |, <, > nên đặt trong nháy kép chạy được như nhau
// ở sh/bash, cmd.exe và PowerShell (đã thử trên máy Windows của dự án và trong CI).

/** Đoạn mã cho `node -e`: tìm gốc repo rồi chạy `<gốc>/<script>` với các tham số còn lại. */
export function fromRootCode(script) {
  return [
    "let r='.';",
    "try{r=require('child_process').execSync('git rev-parse --show-toplevel',{stdio:['ignore','pipe','ignore']}).toString().trim()}catch(e){}",
    `process.argv.splice(1,0,r+'/${script}');`,
    "import(require('url').pathToFileURL(process.argv[1]).href)",
  ].join('');
}

export const HOOKS_SCRIPT = 'tools/agent-kit/hooks.mjs';
export const MCP_SCRIPT = 'tools/agent-kit/mcp-launch.mjs';

/** Lệnh hook của Codex cho một sự kiện, chạy qua shell. */
export function codexHookCommand(event) {
  return `node -e "${fromRootCode(HOOKS_SCRIPT)}" ${event} --agent codex`;
}

/** Tham số `args` của một MCP server stdio trong .codex/config.toml (command = "node", không qua shell). */
export function codexMcpArgs(server) {
  return ['-e', fromRootCode(MCP_SCRIPT), server, '--client', 'codex'];
}
