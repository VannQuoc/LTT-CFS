import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkDatabaseUri, commandFor } from '../mcp-launch.mjs';

test('Postgres MCP chỉ nhận DB trên localhost với role agent_ro', () => {
  assert.equal(checkDatabaseUri('postgresql://agent_ro:x@localhost:5432/content'), null);
  assert.equal(checkDatabaseUri('postgres://agent_ro:x@127.0.0.1/content'), null);
  assert.match(checkDatabaseUri(''), /Chưa đặt/);
  assert.match(checkDatabaseUri('postgresql://agent_ro:x@db.lttcfs.xyz/content'), /localhost/);
  assert.equal(checkDatabaseUri('postgresql://agent_ro_content:x@localhost/content'), null);
  for (const user of ['postgres', 'root', 'admin', 'content_owner', 'agent_rw', 'agent_ro-x']) {
    assert.match(checkDatabaseUri(`postgresql://${user}:x@localhost/content`), /agent_ro/, user);
  }
  assert.match(checkDatabaseUri('postgresql://localhost/content'), /trống/);
  assert.match(checkDatabaseUri('mysql://a@localhost/x'), /postgresql/);
});

test('lệnh khởi động ghim phiên bản và đúng context theo agent', () => {
  assert.deepEqual(commandFor('serena', 'codex').args, ['start-mcp-server', '--context=codex', '--project-from-cwd']);
  assert.ok(commandFor('serena', 'claude').args.includes('--context=claude-code'));
  assert.match(commandFor('playwright', 'claude').args.join(' '), /@playwright\/mcp@\d+\.\d+\.\d+/);
  const pg = commandFor('postgres', 'codex', { LTT_AGENT_DATABASE_URI: 'postgresql://agent_ro:x@localhost/db' });
  assert.ok(pg.args.includes('--access-mode=restricted'));
  assert.equal(pg.env.DATABASE_URI, 'postgresql://agent_ro:x@localhost/db');
  assert.ok(commandFor('postgres', 'codex', {}).error);
  assert.ok(commandFor('khong-co', 'codex').error);
});
