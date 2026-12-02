import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { diffClaudeCopies, lintSkill, syncClaudeCopies } from '../skills.mjs';
import { tempRepo, writeFiles } from './helpers.mjs';

const skill = (name, desc = 'Does a thing for the project. Use when testing the kit.', extra = '') =>
  `---\nname: ${name}\ndescription: ${desc}\n${extra}---\n\n# ${name}\n\nXem references/guide.md.\n`;

function repo() {
  return tempRepo({
    '.agents/skills/alpha/SKILL.md': skill('alpha'),
    '.agents/skills/alpha/references/guide.md': 'guide\n',
    '.agents/skills/alpha/agents/openai.yaml': 'policy:\n  allow_implicit_invocation: false\n',
    'tools/agent-kit/claude-overrides.json': JSON.stringify({ skills: { alpha: { 'disable-model-invocation': true } } }),
  });
}

test('sync sinh bản sao cho Claude: bỏ openai.yaml, thêm trường riêng và dấu sinh tự động', () => {
  const root = repo();
  assert.equal(syncClaudeCopies(root), 1);
  const text = readFileSync(join(root, '.claude/skills/alpha/SKILL.md'), 'utf8');
  assert.match(text, /disable-model-invocation: true/);
  assert.match(text, /agent-kit: bản sinh tự động/);
  assert.equal(readFileSync(join(root, '.claude/skills/alpha/references/guide.md'), 'utf8'), 'guide\n');
  assert.throws(() => readFileSync(join(root, '.claude/skills/alpha/agents/openai.yaml')));
  assert.deepEqual(diffClaudeCopies(root), []);
});

test('check phát hiện bản sao bị sửa tay, bị thiếu và bản sao thừa', () => {
  const root = repo();
  syncClaudeCopies(root);
  writeFileSync(join(root, '.claude/skills/alpha/references/guide.md'), 'sửa tay\n');
  assert.ok(diffClaudeCopies(root).some((p) => p.startsWith('lệch')));
  syncClaudeCopies(root);
  rmSync(join(root, '.agents/skills/alpha'), { recursive: true });
  writeFileSync(join(root, 'tools/agent-kit/claude-overrides.json'), '{"skills":{}}');
  assert.ok(diffClaudeCopies(root).some((p) => p.startsWith('thừa')));
});

test('sync giữ nguyên skill riêng của Claude và từ chối trùng tên', () => {
  const root = repo();
  writeFiles(root, { '.claude/skills/only-claude/SKILL.md': skill('only-claude') });
  syncClaudeCopies(root);
  assert.ok(readFileSync(join(root, '.claude/skills/only-claude/SKILL.md'), 'utf8').includes('only-claude'));
  assert.deepEqual(diffClaudeCopies(root), []);
  writeFiles(root, { '.agents/skills/only-claude/SKILL.md': skill('only-claude') });
  assert.throws(() => syncClaudeCopies(root), /trùng tên/);
});

test('lint: đạt với skill đúng luật', () => {
  const root = repo();
  assert.deepEqual(lintSkill(root, 'alpha').errors, []);
});

test('lint: bắt trường riêng của Claude, tên lệch thư mục, ngôi thứ nhất, file tham chiếu thiếu, CRLF', () => {
  const root = tempRepo({
    '.agents/skills/beta/SKILL.md': skill('gamma', 'I do things. Use when needed.', 'allowed-tools: Bash\n').replace('\n\n# ', '\r\n\n# '),
  });
  const { errors } = lintSkill(root, 'beta');
  const joined = errors.join('\n');
  assert.match(joined, /allowed-tools/);
  assert.match(joined, /trùng tên thư mục/);
  assert.match(joined, /ngôi thứ ba/);
  assert.match(joined, /references\/guide\.md/);
  assert.match(joined, /CR/);
});

test('lint: SKILL.md quá 500 dòng thì lỗi', () => {
  const root = tempRepo({ '.agents/skills/long/SKILL.md': `${skill('long').replace('Xem references/guide.md.', '')}${'dòng\n'.repeat(500)}` });
  assert.ok(lintSkill(root, 'long').errors.some((e) => e.includes('500')));
});
