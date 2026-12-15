# Badgepath

Badgepath shows which GitHub achievements a public profile has earned, how close each one is to its next tier, and the public activity behind the progress numbers. Live site: https://badge-path.vercel.app

No GitHub login, account, or token is needed to use it. It reads public GitHub data only.

## What it shows

- Achievements visible on the public profile, with the tier GitHub has awarded.
- For tiered achievements, the current count, the next threshold, and how much is left.
- The award status GitHub shows, kept separate from the estimated progress.
- Profile highlights (for example Pro or Developer Program Member), when GitHub lists them.
- Profile summary: followers, following, public repositories, merged pull requests, stars, contributions in the last year, and current and longest contribution streaks.
- Languages across the owner's repositories, and the top three repositories by stars.
- Unlock dates and the event behind each tier, where GitHub publishes them.

Achievements without a public count (for example Galaxy Brain or Public Sponsor) are shown as awarded or not, with no progress estimate. Pair Extraordinaire and Quickdraw are shown only when GitHub awards them. The catalogue of tiers and thresholds is in `web/badges.json`.

Visit `/<username>` (or `/@<username>`) to open a profile directly. An address with an invalid username shows a message and returns to the home page.

## How the data is fetched

GitHub data comes from three places:

1. **Server, page reads.** `GET /api/badges?user=<name>&api=skip` makes no GitHub API calls. The server reads `github.com/<name>` for the achievements and highlights, `github.com/users/<name>/contributions` for the contribution counts and streaks, and each badge's detail fragment for the unlock date and tier events.
2. **Browser, GitHub API.** The visitor's own browser calls `api.github.com` directly for the profile, the owner's repositories (one request per 100 repositories, up to 20 pages), and two search counts: merged pull requests, and merged pull requests with no review. A small account needs 4 requests per lookup. An account with 1,100 repositories needs 14 (1 profile, 11 repository pages, 2 searches). GitHub allows 60 unauthenticated requests per hour per IP address, so this is the visitor's own budget. The profile and repository results are kept for an hour. The search counts are kept for 20 seconds.
3. **Server fallback.** If the browser reports that GitHub's limit has been reached, the page asks the server for the full lookup, including the API calls. Each browser can do this for up to 5 different usernames per hour. The list of those usernames is stored in the browser's `localStorage` under `bp-server` and expires after an hour. This limit is intentional: it keeps the shared server quota from being used up by one visitor.

Once the page has its data, it compares the counts with the thresholds in `web/badges.json` and draws the progress.

Refresh interval: every 30 seconds on the hosted site, and every 5 seconds when run locally (`web/config.js`). The page pauses while the tab is hidden, and a Pause button stops refreshes.

## Run locally

Requirements: Node.js 20 or newer, and internet access to reach GitHub.

```bash
npm install
node run-all.js
```

Open http://localhost:5173. `run-all.js` starts the API on port 3001 and the web server on port 5173, and stops both on Ctrl+C.

Other ways to start:

- `start.bat` (Windows): checks for Node.js, starts `run-all.js`, and opens the browser.
- `make start`, `make api`, `make web`: the Makefile targets listed below.
- Two terminals: `node server/server.js` (API) and `node web-server.js` (web page).

| Command | Runs |
|---|---|
| `make install` | `npm install` |
| `make start` | `npm start`, which runs `node run-all.js` (API and web page) |
| `make api` | `npm run server`, which runs `node server/server.js` only |
| `make web` | `npm run web`, which runs `node web-server.js` only |
| `make test` | `npm test` |

### Configuration

The app runs without any configuration. To change local settings, copy `server/.env.example` to `server/.env`. The server reads it on start, and real environment variables take precedence.

| Variable | Default | Used by | Purpose |
|---|---|---|---|
| `PORT` | `3001` | API | Port for the local API |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | API | Browser origins allowed to call the local API |
| `WEB_PORT` | `5173` | Web server | Port for the local web page. Set it in the shell; the web server does not read `server/.env` |
| `GITHUB_TOKEN` | not set | API (server side) | Optional token with no scopes, to raise the server's GitHub limit on a public host. Never put it in frontend files |

## Tests

```bash
npm test
```

`make test` runs the same command. The test script in `package.json` lists the three test files by name: `server/test/fixes.test.js`, `server/test/github.test.js` and `server/test/server.test.js`. When you add a test file, add it to that list. The suite has 22 tests and covers page parsing, streaks, caching, rate limit handling, request validation, CORS, and API responses. GitHub Actions runs it on Node 20 and 22 for every push to `main` and every pull request.

## API

### `GET /api/badges`

Query parameters:

- `user` (required): a GitHub username, 1 to 39 characters, letters, digits and single hyphens.
- `api=skip` (optional): skip the GitHub API calls. The response then has `"apiSkipped": true`, and the profile, repository and pull-request count fields are empty or null so the browser can fill them in. Any other value is rejected with `400`.

Any other query parameter is rejected with `400`.

```text
/api/badges?user=octocat
```

Successful responses are JSON with the username, `earned` (achievements, with `tier`, `tone`, `firstUnlocked` and `events` where available), `highlights`, `profile`, `stats`, `languages`, `topRepos`, and `notice` (set when part of the lookup failed or was rate limited).

| Status | Meaning |
|:---:|---|
| `200` | Success |
| `400` | Invalid username, or an unknown query parameter or `api` value |
| `403` | Local API only: the browser origin is not in `ALLOWED_ORIGINS` |
| `404` | GitHub user not found, or an unknown path on the local API |
| `405` | Only `GET` is accepted |
| `429` | GitHub is rate limiting. `Retry-After` gives the wait in seconds |
| `500` | Unexpected error. The body is a generic message |
| `502` | GitHub returned an error or could not be reached |
| `504` | GitHub did not answer within 10 seconds |

Successful responses on Vercel are cached at the edge for 30 seconds, and a stale copy can be served for up to 120 more seconds while it refreshes. Errors are not cached.

### `GET /api/health`

Returns `{"ok":true}`.

## Project layout

```text
badge-path/
├── api/
│   ├── badges.js          Vercel serverless function for /api/badges (same lookup as the local server)
│   └── health.js          Vercel health endpoint
├── server/
│   ├── server.js          Local API server (Node http, no dependencies)
│   ├── .env.example       Optional local settings
│   ├── src/
│   │   ├── github.js      Reads GitHub pages and API, parses results, handles rate limits
│   │   └── cache.js       In-memory cache with in-flight sharing and stale fallback
│   └── test/              Node test runner files
├── web/                   Static site (the only folder deployed)
│   ├── index.html, app.js, style.css, config.js
│   ├── badges.json        Achievement catalogue and tier thresholds
│   └── images/, favicon and icon files, robots.txt, sitemap.xml, llms.txt, humans.txt, .well-known/security.txt
├── web-server.js          Local static server for web/ (port 5173)
├── run-all.js             Starts the API and the web server together
├── start.bat              Windows launcher
├── Makefile               Shortcuts for the npm scripts
├── package.json           Scripts, Node version, dependencies
├── vercel.json            Deployment output, function settings, security headers and rewrites
└── LICENSE.md, NOTICE.md, SECURITY.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md
```

## Deploy to Vercel

1. Import the repository into Vercel.
2. Keep the default settings. `vercel.json` publishes `web/` and runs `api/badges.js` with `server/src/` included.
3. Optionally add `GITHUB_TOKEN` as a Vercel environment variable, server side only.

The page and the API share one address, so no CORS setting is needed there.

## Limits

- Progress is an estimate. GitHub may take time to update an award after its conditions are met, and a badge is not guaranteed to be awarded.
- GitHub's pages, API and rate limits can change, and that can affect results.
- Private repository activity is not included.
- Hidden achievements do not appear, so a profile may look like it has none.
- Pull-request event dates are added only on the server path, because they need an extra API call.

## Privacy and security

See [SECURITY.md](SECURITY.md) for the full policy. The app uses no cookies and no analytics. The browser stores the theme choice and the server fallback username list described above. Badge images and the profile photo load from GitHub's image hosts. Vercel keeps normal request logs, which include the username in the address.

## License

MIT. See [LICENSE.md](LICENSE.md). The name and logo are covered separately in [NOTICE.md](NOTICE.md).
