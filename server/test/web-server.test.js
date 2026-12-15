'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.join(__dirname, '..', '..');
const web = path.join(root, 'web');
const index = fs.readFileSync(path.join(web, 'index.html'));

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

function startWeb(port) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'web-server.js')], {
      env: { ...process.env, WEB_PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => {
      out += d;
      if (out.includes('Web page on')) resolve(child);
    });
    child.once('exit', (code) => reject(new Error('web-server exited with ' + code)));
  });
}

describe('web-server.js', () => {
  let child;
  let base;

  before(async () => {
    const port = await freePort();
    child = await startWeb(port);
    base = `http://127.0.0.1:${port}`;
  });

  after(() => {
    if (child) child.kill();
  });

  const get = (p) => fetch(base + p, { redirect: 'manual' }).then(async (r) => ({
    status: r.status,
    headers: r.headers,
    body: Buffer.from(await r.arrayBuffer()),
  }));

  it('every page response carries the Content-Security-Policy with the locked-down defaults', async () => {
    for (const p of ['/', '/style.css', '/badges.json']) {
      const r = await get(p);
      const csp = r.headers.get('content-security-policy');
      assert.ok(csp, p);
      assert.ok(csp.includes("default-src 'self'"), p);
      assert.ok(csp.includes("object-src 'none'"), p);
      assert.ok(csp.includes("frame-ancestors 'none'"), p);
      assert.ok(csp.includes("base-uri 'self'"), p);
    }
  });

  it('the other security headers are sent with every response', async () => {
    const r = await get('/style.css');
    assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(r.headers.get('x-frame-options'), 'DENY');
    assert.strictEqual(r.headers.get('referrer-policy'), 'no-referrer');
    assert.strictEqual(r.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.ok((r.headers.get('permissions-policy') || '').includes('camera=()'));
    assert.strictEqual(r.headers.get('cache-control'), 'no-store');
  });

  it('listed files are served with their content type', async () => {
    const css = await get('/style.css');
    assert.strictEqual(css.status, 200);
    assert.strictEqual(css.headers.get('content-type'), 'text/css; charset=utf-8');
    assert.ok(css.body.equals(fs.readFileSync(path.join(web, 'style.css'))));

    const json = await get('/badges.json');
    assert.strictEqual(json.headers.get('content-type'), 'application/json; charset=utf-8');

    const txt = await get('/.well-known/security.txt');
    assert.strictEqual(txt.status, 200);
    assert.strictEqual(txt.headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.ok(txt.body.equals(fs.readFileSync(path.join(web, '.well-known', 'security.txt'))));
  });

  it('the root and an address without an extension both serve the page', async () => {
    assert.ok((await get('/')).body.equals(index));
    const user = await get('/octocat');
    assert.strictEqual(user.status, 200);
    assert.ok(user.body.equals(index));
  });

  it('files that exist in web/ but are not on the allowlist are not served', async () => {
    for (const p of ['/llms.txt', '/humans.txt', '/sitemap.xml', '/images/favicon.png', '/config.js.bak', '/nope.txt']) {
      const r = await get(p);
      assert.strictEqual(r.status, 200, p);
      assert.ok(r.body.equals(index), p);
    }
  });

  it('path traversal never leaves the web folder', async () => {
    const attempts = [
      '/../web-server.js',
      '/../package.json',
      '/..%2fweb-server.js',
      '/..%2f..%2fpackage.json',
      '/%2e%2e/web-server.js',
      '/%2e%2e%2fweb-server.js',
      '/%2e%2e%2f%2e%2e%2fpackage.json',
      '/images/../../package.json',
      '/.well-known/../../package.json',
    ];
    for (const p of attempts) {
      const r = await get(p);
      assert.strictEqual(r.status, 200, p);
      assert.ok(r.body.equals(index), p);
      assert.ok(!r.body.includes('createServer'), p);
      assert.ok(!r.body.includes('"name": "badgepath"'), p);
    }
  });

  it('a malformed percent-encoding is a 400', async () => {
    const r = await get('/%E0%A4%A');
    assert.strictEqual(r.status, 400);
    assert.strictEqual(r.body.toString(), 'Bad request');
  });
});
