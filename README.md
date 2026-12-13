![Badgepath: your next GitHub badge is closer than you think](web/images/og-preview.png)

# 🏅 Badgepath

**Track your GitHub achievements. Discover your progress. Reach the next tier.** 🚀

Badgepath is a lightweight GitHub achievement tracker. Enter a GitHub username or profile URL to explore earned achievements, estimated progress, profile statistics, and the public activity behind selected badges.

> Badgepath uses publicly available GitHub profile information. No GitHub login or account connection is required.

## ✨ Features

- **Achievement overview** — displays the achievements visible on a public GitHub profile.
- **Tier progression** — tracks Default, Bronze, Silver, and Gold tiers where GitHub provides measurable thresholds.
- **Progress timelines** — shows current counts, the next target, and how much remains.
- **Official award status** — keeps estimated progress separate from the badge GitHub actually displays.
- **Achievement history** — shows available unlock dates and public pull-request events.
- **Profile statistics** — includes public repositories, followers, contributions, and contribution streaks.
- **Repository insights** — highlights top repositories and language distribution.
- **Profile highlights** — displays supported GitHub profile highlights separately from achievements.
- **Live refresh** — re-checks the pull-request counts about every 30 seconds and keeps the profile and repository details for an hour, with a pause control.
- **Forgiving addresses** — `/username` opens that profile, and any other address that is not a real page or a valid username returns to the home page.
- **Light and dark themes** — switch with the theme button; your choice is remembered in the browser.
- **Responsive interface** — works on desktop and mobile, with a print-friendly layout.

## Interface

The landing page lets you search by GitHub username. A profile page presents the account summary, statistics, achievement progress cards, and additional profile information.

## 🖥️ Run locally

### 📋 Requirements

- [Node.js](https://nodejs.org/) 20 or newer
- Internet access to retrieve public GitHub data

There are no third-party npm dependencies.

### 🪟 Windows

Double-click `start.bat`. It starts the API and web server and opens the site in your browser.

### 💻 Any operating system

From the project root, run:

```bash
node run-all.js
```

Then open:

```text
http://localhost:5173
```

Press `Ctrl+C` in the terminal to stop both processes.

### 🔧 Run the servers separately

Open two terminal windows from the project root.

Terminal 1 — API:

```bash
node server/server.js
```

Terminal 2 — web page:

```bash
node web-server.js
```

The API listens on `http://localhost:3001` and the web page listens on `http://localhost:5173`.

### 🛠️ With make

If you have `make`, the same commands are available as targets:

| Command | Runs |
|---|---|
| `make start` | `npm start`, which starts the API and web server together |
| `make api` | `npm run server`, the API only |
| `make web` | `npm run web`, the web page only |
| `make test` | `npm test` |
| `make install` | `npm install`, which has nothing to fetch because there are no dependencies |

## ⚙️ Configuration

The application works without a `.env` file.

To customize the local API, copy `server/.env.example` to `server/.env` and change the values as needed:

| Variable | Default | Description |
|---|:---|---|
| `PORT` | `3001` | Port used by the local API server |
| `ALLOWED_ORIGINS` | `http://localhost:5173`<br>`http://127.0.0.1:5173` | Browser origins allowed to call the local API, separated by commas |
| `WEB_PORT` | `5173` | Port used by the local web server (set it in your shell; `server/.env` is not read by the web server) |

Environment variables already set by the hosting environment take precedence over values in `server/.env`.

### 🔑 Optional GitHub token

For a public deployment, you can set `GITHUB_TOKEN` to a GitHub personal access token with **no additional scopes**. This can increase the GitHub API rate limit available to the server.

Keep the token in the server environment. Never put it in frontend files or commit it to the repository.

## 🚀 Deploy to Vercel

The repository includes `vercel.json` and the serverless API function in `api/`.

1. Push the project to GitHub.
2. Import the repository into [Vercel](https://vercel.com/) and choose a project name (it becomes `<name>.vercel.app`).
3. Leave every setting at its default: no Root Directory, no Output Directory override.
4. Deploy. `vercel.json` publishes `web/` and runs the API from `api/`.

The Vercel configuration serves the static frontend from `web/` and exposes the API through `/api/badges`.

### 🌐 Deployment settings

The page and the API are served from the same Vercel address, so no CORS or origin setting is needed.

You may add `GITHUB_TOKEN` as a Vercel environment variable if GitHub's anonymous rate limit becomes a problem. Do not expose it to the browser.

## 🔌 API

### `GET /api/badges`

Looks up a GitHub user and returns profile, achievement, statistics, and repository data.

Example:

```text
/api/badges?user=octocat
```

The username must be a valid GitHub username.

Add `&api=skip` to leave GitHub's API out of the lookup. The response then has `apiSkipped: true`, and profile, repository and pull-request values are empty so that a browser can fill them in. Any other value for `api` is rejected with a `400`.

| Status | Meaning |
|:---:|---|
| `200` | Success |
| `400` | The username is not valid, or an unknown query parameter was sent (only `user` and `api=skip` are accepted) |
| `403` | Local server only: the browser origin is not allowed |
| `404` | GitHub user not found, or an unknown `/api/` path |
| `405` | Only `GET` is accepted |
| `429` | Too many requests. The `Retry-After` header says how many seconds to wait |
| `500` | Something unexpected went wrong. The response never contains details |
| `502` | GitHub returned an error or was unreachable |

Responses on Vercel are cached at the edge for 30 seconds, and a stale copy can be served for up to 120 more seconds while it refreshes. `/api/` is closed to search engines.

### `GET /api/health`

Returns a simple health response:

```json
{"ok":true}
```

## 🔍 How it works

1. The browser accepts a username, `@username`, or GitHub profile URL.
2. The frontend requests `/api/badges?user=<username>&api=skip`. The server reads the public GitHub profile page to identify achievements and profile highlights, plus the contribution graph, and does not use GitHub's API.
3. At the same time, the visitor's own browser asks GitHub's API for the profile, the repositories (one request per 100) and two pull-request counts. A small account costs 4 requests and a 1,100-repository account about 15, out of the visitor's 60 per hour. The profile and repositories are kept for an hour, while the two pull-request counts are asked again on every refresh, about every 30 seconds. GitHub rate limits its search requests separately from the 60 per hour.
4. If GitHub says the visitor's limit is reached, the frontend asks the server for the full lookup instead, up to 5 times per hour per browser. After that it shows a countdown and loads the missing numbers when it ends.
5. The frontend compares available counts with the thresholds in `web/badges.json`.
6. The dashboard displays estimated progress alongside the achievement status GitHub actually shows.

Achievement artwork is loaded from GitHub's asset CDN, so an internet connection is required.

## 🏆 Achievement coverage and limitations

- Progress can only be calculated for achievements with a usable public count.
- **Pair Extraordinaire** and **Quickdraw** cannot be reliably counted from public data; they are displayed when GitHub awards them.
- **Galaxy Brain**, **Public Sponsor**, and other achievements without a public count do not receive a numeric progress estimate.
- A profile with hidden achievements may appear to have none.
- Public profile data does not include activity from private repositories.
- Every page of an account's owned repositories is read (up to 2,000 repositories), so star totals, languages and top repositories are exact. If GitHub rate limits part of the read, or the account is larger than that, the star total is shown with a plus sign as a lower bound. A large account costs one GitHub request per 100 repositories, and the result is cached for an hour.
- If GitHub fails for longer than a minute, the last good result can be shown for up to six hours; after that the request returns an error instead of old data.
- GitHub may take time to update an achievement after its requirements have been met.
- Progress indicators are estimates, not a guarantee that GitHub will award a badge.
- When the visitor's browser reads GitHub's API, the dates on pull-request events are left out, because they need an extra request that only the server makes.
- The count of 5 free server lookups is kept in the browser, so it can be reset by the visitor. It only affects how quickly the server's shared GitHub limit is used.
- GitHub can change its page structure, API behavior, or rate limits. Such changes may affect data retrieval.
- Retired achievements are identified in the catalogue. Achievements not included in `web/badges.json` are not displayed.

## 📁 Project structure

```text
badge-path/
├── api/
│   ├── badges.js                                         # Vercel serverless badge lookup endpoint
│   └── health.js                                         # Vercel health endpoint
├── server/
│   ├── server.js                                         # Local HTTP API server
│   ├── .env.example                                      # Optional local configuration example
│   ├── src/
│   │   ├── cache.js                                      # In-memory response cache
│   │   └── github.js                                     # GitHub data retrieval, parsing and rate limit handling
│   └── test/                                             # API and utility tests (github, server, fixes)
├── web/                                                  # The published site: only files a visitor's browser needs
│   ├── index.html                                        # Frontend page
│   ├── app.js                                            # Search, rendering, and progress logic
│   ├── style.css                                         # Interface styling
│   ├── config.js                                         # Frontend runtime configuration
│   ├── badges.json                                       # Achievement catalogue and tier thresholds
│   ├── favicon.ico, apple-touch-icon.png                 # Fallback and home-screen icons, kept at the site root
│   ├── images/                                           # Logos, tab icons, app icons and the social preview
│   ├── robots.txt, sitemap.xml, site.webmanifest         # Crawler rules, sitemap and web app manifest
│   ├── llms.txt, humans.txt                              # Plain-text notes for AI tools and for people
│   └── .well-known/security.txt                          # How to report a security problem
├── .github/                                              # CI workflow, issue and pull request templates
├── .gitattributes                                        # Keeps line endings consistent (LF)
├── .gitignore                                            # Files Git should not track
├── .vercelignore                                         # Repo-only files kept out of the deployment
├── web-server.js                                         # Local static web server for the web folder
├── run-all.js                                            # Starts the local API and web servers
├── start.bat                                             # Windows launcher
├── Makefile                                              # Shortcuts for the npm scripts: make start, test, web, api
├── package.json                                          # Scripts, Node version and project details
├── vercel.json                                           # Vercel deployment configuration and security headers
├── LICENSE.md, NOTICE.md                                 # MIT license and what it does not cover
└── SECURITY.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md      # Security policy, contribution guide, code of conduct
```

## 🧪 Tests

Run the test suite from the project root:

```bash
npm test
```

`make test` runs the same command.

`npm test` lists the test files one by one. Node's test runner only understands patterns like `server/test/*.test.js` from Node 21 onwards, so a pattern would fail on Node 20, and pointing `node --test` at the `server/` folder can hang on newer Node versions. When you add a test file, add it to the `test` script in `package.json`. The same tests run on every push in GitHub Actions on Node 20 and 22.

The tests cover GitHub page parsing, contribution streak calculations, caching, GitHub rate limit handling, request validation, CORS behavior, and API responses.

## 🔒 Privacy and security

Full details and the reasons behind each choice are in [SECURITY.md](SECURITY.md). To report a problem privately, use the private vulnerability reporting link named there.

- No GitHub login is requested, and there are no cookies or analytics. Your browser saves your light or dark theme choice, and, for one hour, a short list of the usernames you looked up through the server (used only to count your 5 free server lookups).
- The application looks up public GitHub information only.
- The profile photo and badge pictures load directly from GitHub's image servers, so GitHub can see your IP address for those images. Your browser also asks GitHub's API directly for the profile, repository and pull-request counts, so GitHub sees your IP address and the username you looked up for those requests too. `Referrer-Policy: no-referrer` keeps the Badgepath page address out of them. The badges, contributions and streak are read by Badgepath's server from public GitHub pages.
- The hosting provider (Vercel) keeps normal request logs, which include the username in the address.
- The local API binds to `127.0.0.1`.
- The local API validates usernames, and checks browser origins.
- The local web server serves an explicit allowlist of frontend files.
- Both the local web server and Vercel send a Content-Security-Policy, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` and `Cross-Origin-Opener-Policy`. Vercel also sends `Strict-Transport-Security`.
- Requests to GitHub time out after 10 seconds. When GitHub says it is rate limiting, Badgepath stops calling that part of GitHub until the time GitHub gives, and shows saved results meanwhile. The page first reads GitHub's API from the visitor's own browser (60 requests an hour each). When that limit is reached it uses the server for up to 5 lookups per hour, then shows a countdown. The page shows a notice with a countdown, greys out the parts it could not load, and loads them again when the countdown reaches zero.
- Any optional GitHub token belongs in server-side environment variables only, and is never written to logs.
- Errors log only their message, and visitors only ever see short generic error text.

## 📄 License and contributing

The code is released under the [MIT License](LICENSE.md). [NOTICE.md](NOTICE.md) explains what the license does not cover (the Badgepath logo and GitHub's artwork). Small fixes are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## 🙌 Credits

Created by **Rayner Dcunha**.

Badgepath is an independent project and is **not affiliated with, endorsed by, or sponsored by GitHub**. GitHub and GitHub achievement names and artwork are the property of their respective owners.
