'use strict';
// Tiny static file server for the web folder (no dependencies). Run: node web-server.js
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.WEB_PORT || 5173);
const ROOT = path.join(__dirname, 'web');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.webmanifest': 'application/manifest+json',
};
const PUBLIC = new Set(['index.html', 'style.css', 'app.js', 'config.js', 'badges.json', 'images/logo-mark-light.png', 'images/logo-mark-dark.png', 'images/logo-full-dark.png', 'images/logo-full-light.png', 'images/favicon-64-dark.png', 'images/favicon-64-light.png', 'favicon.ico', 'images/icon-192.png', 'images/icon-512.png', 'apple-touch-icon.png', 'images/og-preview.png', 'robots.txt', 'site.webmanifest', '.well-known/security.txt']);

http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch (e) {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    return res.end('Bad request');
  }
  let name = pathname === '/' ? 'index.html' : pathname.replace(/^\/+|\/+$/g, '');
  // /<github username> is the same page; the page reads the name from the address.
  // Anything that is not a file (no extension) is the page; it reads the username from the address.
  if (!PUBLIC.has(name)) name = 'index.html';
  fs.readFile(path.join(ROOT, name), (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)] || 'application/octet-stream', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com; img-src 'self' data: https://github.githubassets.com https://avatars.githubusercontent.com; connect-src 'self' http://localhost:3001 https://api.github.com https://vitals.vercel-insights.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-src 'none'; frame-ancestors 'none'" });
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`Web page on http://localhost:${PORT}`));
