'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Cache } = require('../src/cache');

test('a stored value is served until its TTL passes, then fn runs again', async () => {
  let t = 0;
  let calls = 0;
  const c = new Cache(() => t);
  const fn = async () => ++calls;
  assert.strictEqual(await c.get('k', 100, fn), 1);
  t = 99;
  assert.strictEqual(await c.get('k', 100, fn), 1);
  assert.strictEqual(calls, 1);
  t = 100;
  assert.strictEqual(await c.get('k', 100, fn), 2);
  assert.strictEqual(calls, 2);
});

test('callers that arrive during one refresh share its result', async () => {
  let calls = 0;
  let finish;
  const c = new Cache(() => 0);
  const fn = () => {
    calls++;
    return new Promise((resolve) => { finish = () => resolve('v'); });
  };
  const a = c.get('k', 100, fn);
  const b = c.get('k', 100, fn);
  finish();
  assert.deepStrictEqual(await Promise.all([a, b]), ['v', 'v']);
  assert.strictEqual(calls, 1);
  assert.strictEqual(c.pending.size, 0);
});

test('a failed refresh serves the last good value and does not retry for a minute', async () => {
  let t = 0;
  let calls = 0;
  const c = new Cache(() => t, 1e6);
  await c.get('k', 100, async () => 'good');
  t = 200;
  const failing = async () => { calls++; throw new Error('down'); };
  assert.strictEqual(await c.get('k', 100, failing), 'good');
  assert.strictEqual(calls, 1);
  t = 200 + 59e3;
  assert.strictEqual(await c.get('k', 100, failing), 'good');
  assert.strictEqual(calls, 1);
  t = 200 + 60e3;
  assert.strictEqual(await c.get('k', 100, failing), 'good');
  assert.strictEqual(calls, 2);
});

test('a failed refresh with no stored value rethrows the error', async () => {
  let t = 0;
  let calls = 0;
  const c = new Cache(() => t);
  const err = new Error('down');
  const failing = async () => { calls++; throw err; };
  await assert.rejects(c.get('k', 100, failing), err);
  t = 30e3;
  await assert.rejects(c.get('k', 100, failing), err);
  assert.strictEqual(calls, 1);
  t = 60e3;
  await assert.rejects(c.get('k', 100, failing), err);
  assert.strictEqual(calls, 2);
  assert.strictEqual(c.has('k'), false);
});

test('a successful refresh replaces the stored value and clears the failure', async () => {
  let t = 0;
  const c = new Cache(() => t, 1000);
  await c.get('k', 100, async () => 'one');
  t = 150;
  assert.strictEqual(await c.get('k', 100, async () => { throw new Error('down'); }), 'one');
  assert.strictEqual(c.fails.size, 1);
  t = 150 + 60e3;
  assert.strictEqual(await c.get('k', 100, async () => 'two'), 'two');
  assert.strictEqual(c.fails.size, 0);
  assert.strictEqual(await c.get('k', 100, async () => 'three'), 'two');
});

test('has() reports only keys that hold a stored value', async () => {
  const c = new Cache(() => 0);
  assert.strictEqual(c.has('k'), false);
  await c.get('k', 100, async () => 1);
  assert.strictEqual(c.has('k'), true);
  await assert.rejects(c.get('bad', 100, async () => { throw new Error('x'); }));
  assert.strictEqual(c.has('bad'), false);
});

test('above 2000 entries the 500 oldest are dropped', async () => {
  let t = 0;
  const c = new Cache(() => t);
  for (let i = 0; i < 2001; i++) {
    t = i;
    await c.get('k' + i, 1e9, async () => i);
  }
  assert.strictEqual(c.items.size, 1501);
  assert.strictEqual(c.has('k0'), false);
  assert.strictEqual(c.has('k499'), false);
  assert.strictEqual(c.has('k500'), true);
  assert.strictEqual(c.has('k2000'), true);
});

test('at 2000 entries nothing is evicted', async () => {
  let t = 0;
  const c = new Cache(() => t);
  for (let i = 0; i < 2000; i++) {
    t = i;
    await c.get('k' + i, 1e9, async () => i);
  }
  assert.strictEqual(c.items.size, 2000);
  assert.strictEqual(c.has('k0'), true);
});
