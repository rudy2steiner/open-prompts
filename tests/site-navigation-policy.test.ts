import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  SITE_NAV_FALLBACK_MS,
  createNavigationFallback,
  scheduleIdlePrefetches,
} from '../src/lib/navigation/site-navigation';

test('stalled client navigation falls back to a document request after four seconds', () => {
  let scheduledDelay = -1;
  let scheduledTask: (() => void) | null = null;
  const assigned: string[] = [];

  createNavigationFallback('/zh/pricing', {
    schedule(task, delay) {
      scheduledTask = task;
      scheduledDelay = delay;
      return 7;
    },
    cancel() {},
    assign(href) {
      assigned.push(href);
    },
  });

  assert.equal(SITE_NAV_FALLBACK_MS, 4_000);
  assert.equal(scheduledDelay, 4_000);
  assert.ok(scheduledTask);
  (scheduledTask as () => void)();
  assert.deepEqual(assigned, ['/zh/pricing']);
});

test('completed navigation cancels the pending document fallback', () => {
  const cancelled: unknown[] = [];
  const fallback = createNavigationFallback('/zh/pricing', {
    schedule() {
      return 11;
    },
    cancel(handle) {
      cancelled.push(handle);
    },
    assign() {
      assert.fail('completed navigation must not request a document');
    },
  });

  fallback.cancel();
  assert.deepEqual(cancelled, [11]);
});

test('idle prefetches run one route at a time and skip duplicates', () => {
  const idleTasks: Array<() => void> = [];
  const prefetched: string[] = [];

  scheduleIdlePrefetches(
    ['/zh/pricing', '/zh/motion-prompts', '/zh/pricing', '/zh/image-prompts'],
    {
      scheduleIdle(task) {
        idleTasks.push(task);
        return idleTasks.length;
      },
      cancelIdle() {},
      prefetch(href) {
        prefetched.push(href);
      },
    },
  );

  assert.equal(idleTasks.length, 1);
  idleTasks.shift()?.();
  assert.deepEqual(prefetched, ['/zh/pricing']);
  assert.equal(idleTasks.length, 1);
  idleTasks.shift()?.();
  assert.deepEqual(prefetched, ['/zh/pricing', '/zh/motion-prompts']);
  idleTasks.shift()?.();
  assert.deepEqual(prefetched, ['/zh/pricing', '/zh/motion-prompts', '/zh/image-prompts']);
});

test('hashed Next chunks use an immutable one-year browser cache', () => {
  const headers = readFileSync('public/_headers', 'utf8');
  assert.match(
    headers,
    /\/_next\/static\/\*\s+Cache-Control: public, max-age=31536000, immutable/,
  );
});
