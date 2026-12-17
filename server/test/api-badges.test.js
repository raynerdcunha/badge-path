'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { HttpError } = require('../src/github');

const githubFile = require.resolve('../src/github');
let impl = async () => ({});
const seen = [];
require.cache[githubFile] = {
  id: githubFile,
  filename: githubFile,
  loaded: true,
  exports: { lookup: (user, opts) => { seen.push([user, opts]); return impl(user, opts); } },
};
const handler = require(path.join(__dirname, '..', '..', 'api', 'badges.js'));

function call(query, method = 'GET') {
  const res = {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = String(v); },
    end(b) { this.body = b; },
  };
  return handler({ method, query }, res).then(() => ({ status: res.statusCode, headers: res.headers, body: JSON.parse(res.body) }));
}

test('only GET is accepted', async () => {
  const r = await call({ user: 'octocat' }, 'POST');
  assert.strictEqual(r.status, 405);
  assert.strictEqual(r.body.error, 'Use GET.');
  assert.strictEqual(r.headers['cache-control'], 'no-store');
});

test('only the user and api query parameters are known, and api must be skip when given', async () => {
  impl = async (user) => ({ user });
  for (const q of [{ user: 'octocat', x: '1' }, { user: 'octocat', api: 'other' }, { user: 'octocat', api: '' }]) {
    const r = await call(q);
    assert.strictEqual(r.status, 400, JSON.stringify(q));
    assert.strictEqual(r.body.error, 'Unknown query parameter.');
  }
});

test('api=skip is passed to lookup as skipApi, and no api parameter means false', async () => {
  impl = async (user) => ({ user });
  seen.length = 0;
  assert.strictEqual((await call({ user: 'octocat', api: 'skip' })).status, 200);
  assert.strictEqual((await call({ user: 'octocat' })).status, 200);
  assert.deepStrictEqual(seen.map(([, o]) => o.skipApi), [true, false]);
});

test('missing or malformed usernames are rejected before lookup', async () => {
  impl = async () => { throw new Error('should not run'); };
  seen.length = 0;
  const bad = [undefined, '', '   ', '-octo', 'octo-', 'octo--cat', 'octo_cat', '../etc', 'a'.repeat(40), 'oct cat'];
  for (const user of bad) {
    const r = await call(user === undefined ? {} : { user });
    assert.strictEqual(r.status, 400, String(user));
    assert.strictEqual(r.body.error, 'Invalid GitHub username.');
  }
  assert.strictEqual(seen.length, 0);
});

test('valid usernames reach lookup, with surrounding spaces trimmed', async () => {
  impl = async (user) => ({ user });
  seen.length = 0;
  for (const user of ['a', 'octocat', 'a-b', 'a'.repeat(39), '  octocat  ']) {
    assert.strictEqual((await call({ user })).status, 200, user);
  }
  assert.deepStrictEqual(seen.map(([u]) => u), ['a', 'octocat', 'a-b', 'a'.repeat(39), 'octocat']);
});

test('a successful lookup is returned as JSON with the shared cache policy', async () => {
  impl = async (user) => ({ user, earned: [] });
  const r = await call({ user: 'octocat' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.headers['content-type'], 'application/json; charset=utf-8');
  assert.strictEqual(r.headers['cache-control'], 'public, s-maxage=30, stale-while-revalidate=120');
  assert.deepStrictEqual(r.body, { user: 'octocat', earned: [] });
  assert.strictEqual(r.headers['retry-after'], undefined);
});

test('a rate-limited lookup sends Retry-After with the wait in seconds', async () => {
  impl = async () => { throw new HttpError(429, 'Too many lookups. Try again in 30 seconds.', 30); };
  const r = await call({ user: 'octocat' });
  assert.strictEqual(r.status, 429);
  assert.strictEqual(r.headers['retry-after'], '30');
  assert.strictEqual(r.body.error, 'Too many lookups. Try again in 30 seconds.');
  assert.strictEqual(r.headers['cache-control'], 'no-store');
});

test('a 429 without a wait time sends no Retry-After header', async () => {
  impl = async () => { throw new HttpError(429, 'Slow down.'); };
  const r = await call({ user: 'octocat' });
  assert.strictEqual(r.status, 429);
  assert.strictEqual(r.headers['retry-after'], undefined);
});

test('a not-found user keeps its status and message', async () => {
  impl = async () => { throw new HttpError(404, 'User not found.'); };
  const r = await call({ user: 'ghost' });
  assert.strictEqual(r.status, 404);
  assert.strictEqual(r.body.error, 'User not found.');
});

test('an unexpected failure is a generic 500 and is logged', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  impl = async () => { throw new Error('secret internal detail'); };
  const r = await call({ user: 'octocat' });
  assert.strictEqual(r.status, 500);
  assert.strictEqual(r.body.error, 'Something went wrong.');
  assert.strictEqual(r.headers['retry-after'], undefined);
  assert.strictEqual(logged.mock.callCount(), 1);
});
