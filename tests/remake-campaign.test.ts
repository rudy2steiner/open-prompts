import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { test } from 'node:test';
import type { SQL } from 'drizzle-orm';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';
import type { Db } from '../src/db/client';
import { REMAKE_ATTEMPT_CAP, REMAKE_CAP, REMAKE_HOLD_MS, REMAKE_TEMPLATES, remakeCampaignActive, remakeCampaignEnd } from '../src/lib/generation/remake-campaign';
import { pickAtlasSize } from '../src/lib/generation/providers/atlascloud';
import { reserveRemake, settleRemake } from '../src/lib/generation/remake-store';

const template = 'gpt-image-2-on-chatgpt-f7a4c7af';
const now = Date.parse('2026-12-11T00:00:00Z');

test('curated templates use supported aspect ratios and have previews', () => {
  const entries = Object.entries(REMAKE_TEMPLATES);
  assert.equal(entries.length, 100);
  assert.equal(new Set(entries.map(([id]) => id)).size, entries.length);
  for (const [id, item] of entries) {
    assert.ok(pickAtlasSize(item.aspectRatio, '1k'), id);
    assert.ok(item.preview, id);
  }
  assert.deepEqual(pickAtlasSize(REMAKE_TEMPLATES[template].aspectRatio, '1k'), { width: 1024, height: 1536 });
});

function fixture() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('CREATE TABLE p_users (id TEXT PRIMARY KEY);');
  sqlite.exec(readFileSync('drizzle/d1/0005_remake_campaign.sql', 'utf8'));
  sqlite.exec(readFileSync('drizzle/d1/0006_remake_visitor.sql', 'utf8'));
  const dialect = new SQLiteSyncDialect();
  const db = {
    async run(statement: SQL) {
      const { sql, params } = dialect.sqlToQuery(statement);
      const result = sqlite.prepare(sql).run(...params as SQLInputValue[]);
      return { meta: { changes: Number(result.changes) } };
    },
  } as unknown as Db;
  return { db, sqlite, user: (id: string) => sqlite.prepare('INSERT INTO p_users (id) VALUES (?)').run(id) };
}

test('campaign window lasts seven days and starts closed without configuration', () => {
  const start = new Date(now).toISOString();
  assert.equal(remakeCampaignActive(undefined, now), false);
  assert.equal(remakeCampaignActive(start, now - 1), false);
  assert.equal(remakeCampaignActive(start, now), true);
  assert.equal(remakeCampaignActive(start, now + 7 * 86400000), false);
});

test('the configured campaign deadline overrides the default window and closes exactly at the deadline', () => {
  const start = '2026-12-10T17:52:38.649Z';
  const end = '2026-12-31T16:00:00.000Z';
  const deadline = remakeCampaignEnd(start, end);
  assert.equal(deadline, Date.parse(end));
  assert.equal(remakeCampaignActive(start, deadline - 1, end), true);
  assert.equal(remakeCampaignActive(start, deadline, end), false);
  assert.equal(remakeCampaignActive(start, deadline - 1, 'invalid'), false);
});

test('reservations are atomic per account and capped across concurrent users', async () => {
  const { db, sqlite, user } = fixture();
  try {
    const ids = Array.from({ length: REMAKE_CAP + 2 }, (_, i) => String(i));
    ids.forEach(user);
    const [owner, ...otherOwners] = ids;
    assert.equal(await reserveRemake(owner, `attempt-${owner}`, template, 'visitor-example', now, db), 'reserved');
    assert.equal(await settleRemake(owner, `attempt-${owner}`, 'succeeded', {
      now: now + 1, db, providerJobId: 'openai:test-job',
    }), true);
    assert.equal(await reserveRemake(owner, 'duplicate', template, null, now + REMAKE_HOLD_MS + 1, db), 'unavailable');
    const results = await Promise.all(otherOwners.map(id => reserveRemake(id, `attempt-${id}`, template, 'visitor-example', now + REMAKE_HOLD_MS + 1, db)));
    assert.equal(results.filter(status => status === 'reserved').length + 1, 200);
    assert.equal(await reserveRemake(ids.at(-1)!, 'over-budget', template, null, now + 2 * REMAKE_HOLD_MS, db), 'unavailable');
    assert.equal(sqlite.prepare('SELECT visitor FROM p_remake_claims WHERE owner_id = ?').get(owner)?.visitor, 'visitor-example');
    assert.equal(sqlite.prepare('SELECT provider_job_id FROM p_remake_claims WHERE owner_id = ?').get(owner)?.provider_job_id, 'openai:test-job');
  } finally { sqlite.close(); }
});

test('failed or expired attempts release the slot but still consume the US$10 submission budget', async () => {
  const { db, sqlite, user } = fixture();
  try {
    user('customer');
    for (let i = 0; i < REMAKE_ATTEMPT_CAP; i += 1) {
      const id = String(i);
      assert.equal(await reserveRemake('customer', id, template, null, now, db), 'reserved');
      assert.equal(await settleRemake('customer', id, 'failed', { now: now + 1, db }), true);
    }
    assert.equal(REMAKE_ATTEMPT_CAP, 200);
    assert.equal(await reserveRemake('customer', 'over-budget', template, null, now + 2, db), 'unavailable');
  } finally { sqlite.close(); }
});
