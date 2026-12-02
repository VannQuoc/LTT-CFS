# Skill bên thứ ba cho Claude Code

Các skill dưới đây chép nguyên văn từ nguồn mở, chỉ dành cho Claude (không có dòng "agent-kit: bản sinh tự động", nên `skills.mjs sync` không đụng tới). Không sửa nội dung; muốn cập nhật thì chép lại từ commit mới hơn, ghi lại commit ở bảng này và mở PR như khi nâng phiên bản thư viện (AGENTS.md mục 6).

Mỗi thư mục có file `LICENSE` (MIT) đi kèm như giấy phép yêu cầu.

| Thư mục | Nguồn | Commit | Giấy phép | Chép những gì |
|---|---|---|---|---|
| `vercel-react-best-practices/` | https://github.com/vercel-labs/agent-skills/tree/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/react-best-practices | `5a37a63` (20/11/2026) | MIT | `SKILL.md`, `AGENTS.md`, `rules/` (bỏ README, metadata.json là phần build) |
| `vercel-composition-patterns/` | https://github.com/vercel-labs/agent-skills/tree/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/composition-patterns | `5a37a63` | MIT | `SKILL.md`, `AGENTS.md`, `rules/` |
| `web-design-guidelines/` | https://github.com/vercel-labs/agent-skills/tree/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/web-design-guidelines | `5a37a63` | MIT | `SKILL.md`, `references/command.md` (bộ luật ghim theo SHA-256, không tải từ mạng khi chạy) |

## Plugin bật ở cấp dự án (`.claude/settings.json`)

| Plugin | Nguồn | Phiên bản | Ghi chú |
|---|---|---|---|
| `frontend-design@claude-plugins-official` | Marketplace chính thức của Anthropic | theo marketplace | Định hướng thiết kế trước khi code UI |
| `caveman@caveman` | https://github.com/JuliusBrussee/caveman (Apache-2.0/MIT) | tag `v5.1.0` | Trả lời ngắn trong chat; tự bật mỗi phiên và subagent, kể cả phiên `claude -p` nhờ `CAVEMAN_DEFAULT_MODE=caveman`. Telemetry tắt qua `env`. Xem D-008 |

Plugin chỉ được bật, không tự tải về: mỗi clone thêm marketplace và cài một lần theo `docs/process/mcp.md` mục 2.

Thứ tự ưu tiên khi mâu thuẫn: luật của dự án (`AGENTS.md`, Plan 2 §2 checklist chống "AI slop", design token, bộ font ở Plan 2 §3.2) luôn thắng hướng dẫn chung trong các skill này.
