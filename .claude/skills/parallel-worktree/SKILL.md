---
name: parallel-worktree
description: "Sets up and tears down a separate git worktree and branch per agent so Claude Code and Codex can work on independent tasks at the same time without overwriting each other, including ports, database isolation and merging back through PRs. Use only when explicitly asked to run two agents in parallel or to give an agent its own checkout (chạy song song, worktree, hai agent cùng lúc)."
disable-model-invocation: true
---
<!-- agent-kit: bản sinh tự động từ .agents/skills/parallel-worktree/SKILL.md. Sửa ở bản gốc rồi chạy: node tools/agent-kit/skills.mjs sync -->

# parallel-worktree

Luật cứng (AGENTS.md mục 8): **không bao giờ để hai agent sửa cùng một working tree cùng lúc.** Mỗi agent ghi vào một worktree riêng, một nhánh riêng, ghép lại qua PR.

## Điều kiện để chạy song song

- Hai task độc lập: không cùng sửa một module; vùng chung (`packages/contracts`, `service-kit`, `ops/stack`) chỉ một PR mở cùng lúc (Plan 5 §4.8).
- Mỗi task có issue riêng và mục riêng trong `docs/ai/ACTIVE_TASK.md`.

## Tạo worktree (từ worktree chính, đã sạch)

```
git fetch origin
git worktree add ../ltt-<số-issue>-<short-english-name> -b feat/<service>/<số-issue>-<short-english-name> origin/main
```

- Thư mục worktree nằm **cạnh** repo (`../`), không nằm trong repo.
- Mở agent **tại gốc worktree mới** (để AGENTS.md, skill, MCP, hook dùng đúng thư mục). Codex hỏi trust thư mục mới: chỉ trust thư mục worktree của repo này.
- Trong worktree mới chạy `node tools/agent-kit/doctor.mjs` một lần rồi `handoff-start`.
- Đăng ký merge driver một lần cho repo (dùng chung mọi worktree): `node tools/agent-kit/ai-docs.mjs install-driver`.

## Cô lập môi trường chạy (từ P0, khi có stack dev)

- Mỗi worktree một tên project Compose và một dải cổng riêng (ví dụ worktree thứ hai cộng 100 vào mọi cổng), một DB dev riêng; không dùng chung volume.
- Postgres MCP của mỗi worktree trỏ vào DB của chính worktree đó.

## Ghép lại

1. Mỗi agent mở PR riêng từ nhánh của mình, qua review chéo (skill `cross-review`).
2. PR thứ hai sau khi PR đầu đã merge: `git fetch origin && git rebase origin/main`. Xung đột ở `docs/ai/*` thì `node tools/agent-kit/ai-docs.mjs resolve`; xung đột code thì giải quyết tay, chạy lại kiểm tra.
3. File sinh tự động xung đột thì sinh lại, không sửa tay.

## Dọn

```
git worktree remove ../ltt-<số-issue>-<short-english-name>
git branch -d feat/<service>/<số-issue>-<short-english-name>    # sau khi PR đã merge
git worktree prune
```

Không xoá worktree còn thay đổi chưa commit; hỏi trước.
