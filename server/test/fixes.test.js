'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Cache } = require('../src/cache');
const { parseAchievements, parseAchievementDetail, parseHighlights } = require('../src/github');

test('failed keys are forgotten after the failure window', async () => {
  let t = 0;
  const c = new Cache(() => t);
  await assert.rejects(c.get('nouser', 1000, async () => { throw new Error('x'); }));
  assert.strictEqual(c.fails.size, 1);
  t = 61e3;
  await c.get('other', 1000, async () => 1); // any success triggers trim()
  assert.strictEqual(c.fails.size, 0);
});

test('badge image must come from GitHub\'s asset host', () => {
  const bad = '<img alt="Achievement: X" src="https://evil.example/?x=/assets/pull-shark-silver-0643f87ac9fd.png">';
  assert.deepStrictEqual(parseAchievements(bad), []);
});

test('event links with dot segments are dropped', () => {
  const html = '> History <div><a href="/../../x/pull/1">t</a> · <span>did it</span>';
  const { events } = parseAchievementDetail(html);
  assert.ok(events.every((e) => e.url === null));
});

test('highlight text has its HTML entities decoded once', () => {
  const html = '<h2>Highlights</h2><ul><li><svg></svg> Developer &amp; Member &#39;x&#39; &quot;q&quot; &amp;lt;</li></ul>';
  assert.deepStrictEqual(parseHighlights(html), ['Developer & Member \'x\' "q" &lt;']);
});

test('stale data is not served after the maximum stale age', async () => {
  let t = 0;
  const c = new Cache(() => t, 1000);
  await c.get('k', 100, async () => 'old');
  t = 500;
  assert.strictEqual(await c.get('k', 100, async () => { throw new Error('down'); }), 'old');
  t = 70e3;
  await assert.rejects(c.get('k', 100, async () => { throw new Error('down'); }));
});

test('every file the web server allows exists, and vercel.json is valid', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..', '..');
  const src = fs.readFileSync(path.join(root, 'web-server.js'), 'utf8');
  const list = /const PUBLIC = new Set\(\[(.*?)\]\);/s.exec(src)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1));
  assert.ok(list.length > 10);
  for (const f of list) assert.ok(fs.existsSync(path.join(root, 'web', f)), f);
  const v = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  const csp = v.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
  assert.ok(csp.includes("default-src 'self'") && csp.includes("frame-ancestors 'none'"));
});

test('unknown query parameters are rejected, and an unknown path is a JSON 404', async () => {
  const { createServer } = require('../server');
  const s = createServer({
    allowedOrigins: 'http://localhost:5173',
    lookup: async (user) => ({ user }),
  });
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${s.address().port}`;
    assert.strictEqual((await fetch(base + '/api/badges?user=octocat&x=1')).status, 400);
    assert.strictEqual((await fetch(base + '/api/badges?user=octocat')).status, 200);
    assert.strictEqual((await fetch(base + '/api/badges?user=octocat&api=skip')).status, 200);
    assert.strictEqual((await fetch(base + '/api/badges?user=octocat&api=other')).status, 400);
    const r = await fetch(base + '/api/nope');
    assert.strictEqual(r.status, 404);
    assert.ok((r.headers.get('content-type') || '').includes('application/json'));
  } finally {
    s.close();
  }
});

function mockGithub(handler) {
  const real = global.fetch;
  const calls = [];
  global.fetch = async (url, opts) => {
    calls.push(String(url));
    return handler(String(url), opts);
  };
  return { calls, restore: () => { global.fetch = real; } };
}

function repoPage(from, n, stars) {
  return Array.from({ length: n }, (_, i) => ({ name: 'r' + (from + i), stargazers_count: stars, language: 'JS', fork: false }));
}

test('stars add up across every page of repositories', async () => {
  const gh = require('../src/github');
  gh.resetLimits();
  const m = mockGithub((url) => {
    if (url === 'https://github.com/octo') return new Response('<html></html>', { status: 200 });
    if (url === 'https://api.github.com/users/octo') return Response.json({ login: 'octo', public_repos: 250 });
    if (url.includes('/users/octo/repos') && url.endsWith('page=1')) return Response.json(repoPage(0, 100, 2));
    if (url.includes('/users/octo/repos') && url.endsWith('page=2')) return Response.json(repoPage(100, 100, 2));
    if (url.includes('/users/octo/repos') && url.endsWith('page=3')) return Response.json(repoPage(200, 50, 2));
    if (url.includes('/search/issues')) return Response.json({ total_count: 3 });
    return new Response('{}', { status: 404 });
  });
  try {
    const r = await gh.lookup('octo');
    assert.strictEqual(r.stats.totalStars, 500);
    assert.strictEqual(r.stats.totalStarsPartial, false);
    assert.ok(!r.notice || !r.notice.missing.includes('repos'));
    assert.strictEqual(m.calls.filter((u) => u.includes('/users/octo/repos')).length, 3);
  } finally {
    m.restore();
  }
});

test('stars are marked partial when a page of repositories cannot be read', async () => {
  const gh = require('../src/github');
  gh.resetLimits();
  const m = mockGithub((url) => {
    if (url === 'https://github.com/pat') return new Response('<html></html>', { status: 200 });
    if (url === 'https://api.github.com/users/pat') return Response.json({ login: 'pat', public_repos: 200 });
    if (url.includes('/users/pat/repos') && url.endsWith('page=1')) return Response.json(repoPage(0, 100, 3));
    if (url.includes('/users/pat/repos')) return new Response('{}', { status: 500 });
    if (url.includes('/search/issues')) return Response.json({ total_count: 3 });
    return new Response('{}', { status: 404 });
  });
  try {
    const r = await gh.lookup('pat');
    assert.strictEqual(r.stats.totalStars, 300);
    assert.strictEqual(r.stats.totalStarsPartial, true);
    assert.ok(!r.notice || !r.notice.missing.includes('repos'));
  } finally {
    m.restore();
  }
});

test('when GitHub rate limits the API, calls stop until its reset time and badges still load', async () => {
  const gh = require('../src/github');
  gh.resetLimits();
  const reset = String(Math.floor(Date.now() / 1000) + 120);
  const m = mockGithub((url) => {
    if (url === 'https://github.com/aa' || url === 'https://github.com/bb') return new Response('<html></html>', { status: 200 });
    if (url.startsWith('https://api.github.com/users/')) {
      return new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset } });
    }
    if (url.includes('/search/')) return Response.json({ total_count: 0, items: [] });
    return new Response('', { status: 404 });
  });
  try {
    const first = await gh.lookup('aa');
    assert.deepStrictEqual(first.earned, []);
    assert.strictEqual(first.profile, null);
    assert.strictEqual(first.notice.kind, 'rate_limit');
    assert.ok(first.notice.missing.includes('profile') && first.notice.missing.includes('repos'));
    assert.ok(first.notice.retryAfter >= 100 && first.notice.retryAfter <= 121);
    const apiCalls = () => m.calls.filter((u) => u.startsWith('https://api.github.com/users/')).length;
    const before = apiCalls();
    await gh.lookup('bb');
    assert.strictEqual(apiCalls(), before);
  } finally {
    m.restore();
    gh.resetLimits();
  }
});

test('when GitHub rate limits the profile page, the error carries how long to wait', async () => {
  const gh = require('../src/github');
  gh.resetLimits();
  const m = mockGithub(() => new Response('', { status: 429, headers: { 'retry-after': '30' } }));
  try {
    await assert.rejects(() => gh.lookup('cc'), (e) => e.status === 429 && e.retryAfter === 30 && /30 seconds/.test(e.message));
    await assert.rejects(() => gh.lookup('dd'), (e) => e.status === 429 && e.retryAfter >= 1 && e.retryAfter <= 30);
    assert.strictEqual(m.calls.length, 1);
  } finally {
    m.restore();
    gh.resetLimits();
  }
});

test('rate limit messages use singular units for one minute or one second', async () => {
  const gh = require('../src/github');
  for (const [retry, text] of [['1', 'Try again in 1 second.'], ['60', 'Try again in 1 minute.'], ['121', 'Try again in 3 minutes.']]) {
    gh.resetLimits();
    const m = mockGithub(() => new Response('', { status: 429, headers: { 'retry-after': retry } }));
    try {
      await assert.rejects(() => gh.lookup('ee' + retry), (e) => e.status === 429 && e.message.endsWith(text));
    } finally {
      m.restore();
      gh.resetLimits();
    }
  }
});

test('api=skip makes no calls to the GitHub API', async () => {
  const gh = require('../src/github');
  gh.resetLimits();
  const m = mockGithub(async () => new Response('<html></html>', { status: 200 }));
  try {
    let r = null;
    try { r = await gh.lookup('skipcheck-user', { skipApi: true }); } catch (e) { r = { apiSkipped: true }; }
    assert.ok(m.calls.every((u) => !u.includes('api.github.com')));
    assert.strictEqual(r.apiSkipped, true);
  } finally {
    m.restore();
  }
});

test('getJson maps a missing user to 404 and a refused request to 403', async () => {
  const gh = require('../src/github');
  gh.resetLimits();
  const m = mockGithub(() => new Response('{}', { status: 404 }));
  try {
    await assert.rejects(() => gh.getJson('https://api.github.com/users/nobody', { notFound: 'User not found.' }), (e) => e.status === 404 && e.message === 'User not found.');
  } finally {
    m.restore();
  }
  const n = mockGithub(() => new Response('{}', { status: 403 }));
  try {
    await assert.rejects(() => gh.getJson('https://api.github.com/users/x'), (e) => e.status === 403 && /refused/.test(e.message));
  } finally {
    n.restore();
  }
});

test('getJson maps other upstream failures and unreadable bodies to 502', async () => {
  const gh = require('../src/github');
  gh.resetLimits();
  const m = mockGithub(() => new Response('oops', { status: 500 }));
  try {
    await assert.rejects(() => gh.getJson('https://api.github.com/users/x'), (e) => e.status === 502 && e.message === 'GitHub returned 500.');
  } finally {
    m.restore();
  }
  const n = mockGithub(() => new Response('<html>not json</html>', { status: 200 }));
  try {
    await assert.rejects(() => gh.getJson('https://api.github.com/users/x'), (e) => e.status === 502 && /cannot read/.test(e.message));
  } finally {
    n.restore();
    gh.resetLimits();
  }
});

test('getJson passes a rate limit through as 429 with the wait time', async () => {
  const gh = require('../src/github');
  gh.resetLimits();
  const m = mockGithub(() => new Response('', { status: 429, headers: { 'retry-after': '45' } }));
  try {
    await assert.rejects(() => gh.getJson('https://api.github.com/users/limited'), (e) => e.status === 429 && e.retryAfter === 45);
  } finally {
    m.restore();
    gh.resetLimits();
  }
});

test('fetchContributions maps unknown users, failures, limits and unknown pages to HTTP errors', async () => {
  const gh = require('../src/github');
  const cases = [
    [() => new Response('', { status: 404 }), (e) => e.status === 404 && e.message === 'User not found.'],
    [() => new Response('', { status: 500 }), (e) => e.status === 502 && e.message === 'GitHub returned 500.'],
    [() => new Response('<html>sign in</html>', { status: 200 }), (e) => e.status === 502 && /does not understand/.test(e.message)],
    [() => new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 90) } }), (e) => e.status === 429 && e.retryAfter >= 80],
  ];
  for (const [i, [handler, check]] of cases.entries()) {
    gh.resetLimits();
    const m = mockGithub(handler);
    try {
      await assert.rejects(() => gh.fetchContributions('contribs' + i), check);
    } finally {
      m.restore();
    }
  }
  gh.resetLimits();
});

function prEvents(owner, n) {
  return Array.from({ length: n }, (_, i) =>
    `<div><div><svg/></div><div><a href="/${owner}/repo/pull/${i + 1}">${owner}/repo#${i + 1}</a> · <span>${i + 1}th pull request merged</span></div></div>`).join('');
}

function prMock(user, owner, n, prHandler) {
  return mockGithub((url, opts) => {
    if (url === 'https://github.com/' + user) return new Response('<img alt="Achievement: Pull Shark" src="https://github.githubassets.com/assets/pull-shark-silver-0643f87ac9fd.png">', { status: 200 });
    if (url.includes('/achievements/pull-shark/detail')) return new Response('<h4>History</h4>' + prEvents(owner, n), { status: 200 });
    if (url.startsWith('https://api.github.com/repos/')) return prHandler(url, opts);
    return new Response('', { status: 404 });
  });
}

test('merged-PR dates are looked up for at most eight pull requests', async () => {
  const gh = require('../src/github');
  gh.resetLimits();
  const m = prMock('pralpha', 'alpha', 10, () => Response.json({ merged_at: '2024-03-01T12:00:00Z' }));
  try {
    const r = await gh.lookup('pralpha');
    const pulls = m.calls.filter((u) => u.includes('/pulls/'));
    assert.strictEqual(pulls.length, 8);
    assert.strictEqual(r.earned[0].events.filter((e) => e.date).length, 8);
  } finally {
    m.restore();
    gh.resetLimits();
  }
});

test('merged-PR lookups share one time budget and skip the rest when it runs out', async () => {
  const gh = require('../src/github');
  gh.resetLimits();
  const hang = (url, opts) => new Promise((resolve, reject) => {
    const fail = () => reject(Object.assign(new Error('timed out'), { name: 'TimeoutError' }));
    opts.signal.addEventListener('abort', fail);
    setTimeout(fail, 2000);
  });
  const m = prMock('prbeta', 'beta', 10, hang);
  try {
    const started = Date.now();
    const r = await gh.lookup('prbeta', { prBudgetMs: 300 });
    const took = Date.now() - started;
    assert.ok(took >= 250 && took < 1500, 'took ' + took + ' ms');
    assert.ok(m.calls.filter((u) => u.includes('/pulls/')).length <= 8);
    assert.ok(r.earned[0].events.every((e) => !e.date));
    assert.strictEqual(r.earned[0].events.length, 10);
  } finally {
    m.restore();
    gh.resetLimits();
  }
});
