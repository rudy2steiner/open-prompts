import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import type { Db } from '../src/db/client';
import { issueCode, consumeCode, normalizeEmail } from '../src/lib/auth/email-code';

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync('drizzle/d1/0008_email_codes.sql', 'utf8'));
  const db = drizzle(async (sql, params) => {
    const rows = sqlite.prepare(sql).all(...params as SQLInputValue[]);
    return { rows: rows.map(row => Object.values(row)) };
  }) as unknown as Db;
  const email = 'user@163.com';
  let code = '';
  return {
    sqlite,
    issue: (purpose: 'reset' | 'register', fail = false) => issueCode(db, email, 'test', purpose, async value => {
      if (fail) throw new Error('send failed');
      code = value;
    }),
    use: (purpose: 'register' | 'reset' | 'ticket', value = code) => consumeCode(db, email, value, 'test', purpose),
  };
}

test('邮箱规范化，拒绝多收件人', () => {
  assert.equal(normalizeEmail(' User@163.COM '), 'user@163.com');
  assert.equal(normalizeEmail('a@b.com,c@d.com'), null);
});

test('同一邮箱冷却，注册和重置隔离，并发仅核销一次', async () => {
  const f = setup();
  assert.equal(await f.issue('register'), true);
  assert.equal(await f.issue('reset'), false);
  assert.equal(await f.use('reset'), null);
  const results = await Promise.all([f.use('register'), f.use('register')]);
  assert.equal(results.filter(Boolean).length, 1);
});

test('重置凭证只能交换和消费一次', async () => {
  const f = setup();
  await f.issue('reset');
  const ticket = await f.use('reset');
  assert.ok(ticket);
  assert.equal(await f.use('reset'), null);
  assert.ok(await f.use('ticket', ticket));
  assert.equal(await f.use('ticket', ticket), null);
});

test('投递失败允许重试，五次失败和过期均拒绝', async () => {
  const f = setup();
  await assert.rejects(f.issue('reset', true), /send failed/);
  assert.ok(await f.issue('reset'));
  for (let i = 0; i < 5; i++) assert.equal(await f.use('register'), null);
  assert.equal(await f.use('reset'), null);
  f.sqlite.exec('UPDATE p_email_codes SET expires = 0, attempts = 0');
  assert.equal(await f.use('reset'), null);
  assert.ok(await f.issue('register'));
});
