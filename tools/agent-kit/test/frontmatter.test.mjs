import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFrontmatter, stringifyFrontmatter } from '../lib/frontmatter.mjs';

test('đọc chuỗi thường, chuỗi trong ngoặc và map metadata', () => {
  const r = parseFrontmatter('---\nname: handoff-start\ndescription: "Loads memory: in order."\nmetadata:\n  owner: kit\n---\n# body\n');
  assert.deepEqual(r.errors, []);
  assert.equal(r.data.name, 'handoff-start');
  assert.equal(r.data.description, 'Loads memory: in order.');
  assert.deepEqual(r.data.metadata, { owner: 'kit' });
  assert.equal(r.body, '# body\n');
});

test('đọc chuỗi khối gấp dòng >-', () => {
  const r = parseFrontmatter('---\nname: a\ndescription: >-\n  Dòng một\n  dòng hai.\n---\n');
  assert.deepEqual(r.errors, []);
  assert.equal(r.data.description, 'Dòng một dòng hai.');
});

test('đọc chuỗi thường viết trên nhiều dòng thụt lề như skill của bên thứ ba', () => {
  const { data, errors } = parseFrontmatter('---\nname: x\ndescription:\n  React composition patterns. Use when\n  refactoring components.\nmetadata:\n  author: v\n---\nbody\n');
  assert.deepEqual(errors, []);
  assert.equal(data.description, 'React composition patterns. Use when refactoring components.');
  assert.deepEqual(data.metadata, { author: 'v' });
});

test('báo lỗi khi giá trị nhiều dòng thật ra là danh sách YAML', () => {
  const { errors } = parseFrontmatter('---\nname: x\ndescription:\n  - một\n  - hai\n---\nbody\n');
  assert.ok(errors.some((e) => e.includes('danh sách')), errors.join('; '));
});

test('báo lỗi chuỗi thường có ": " vì YAML chuẩn sẽ hiểu khác', () => {
  const r = parseFrontmatter('---\nname: a\ndescription: Does X: then Y\n---\n');
  assert.equal(r.errors.length, 1);
});

test('báo lỗi khi không bắt đầu bằng --- hoặc không đóng', () => {
  assert.ok(parseFrontmatter('# no frontmatter\n').errors.length);
  assert.ok(parseFrontmatter('---\nname: a\n').errors.length);
});

test('ghi lại rồi đọc lại cho cùng giá trị', () => {
  const data = { name: 'x', description: 'Has: colon, "quotes" and (parens).', 'disable-model-invocation': true };
  const r = parseFrontmatter(`${stringifyFrontmatter(data)}body\n`);
  assert.deepEqual(r.errors, []);
  assert.equal(r.data.description, data.description);
  assert.equal(r.data['disable-model-invocation'], 'true');
});
