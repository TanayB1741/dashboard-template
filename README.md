# Personal dashboard: how it works and how to build your own

A personal dashboard that works on a phone and a computer. It pulls in your Google Calendar, Canvas assignments,
YouTube stats, Instagram, betting results, internship applications and a morning news brief, and an AI assistant
can update it for you. It's free to run: everything lives in your own Google account.

## What it looks like
- **Home:** greeting and clock, "Next up", classes today, things due this week, a timeline of today,
  "Due soon", the rest of the week, then one tile per section.
- **Sections** you tap into (each has its own color, quick links at the top and a to-do checklist):
  - **School:** a tile per class, assignments for the next 7 days (colored by class), and the week's schedule.
  - **Clubs:** a tile per club, each with upcoming meetings and a checklist.
  - **Content channels:** YouTube / Instagram / TikTok tiles. Each one opens graphs with axis labels,
    7/28/90-day ranges, and a post list you can sort by views, likes or comments.
  - **Sports betting:** profit, paid-out rate, a running-profit line (green above break-even, red below),
    daily bars and a month calendar.
  - **Internships:** a big "applied to" number, plus upcoming deadlines, interviews, offers, rejections and open programs.
  - **News:** a colored tile per newsletter (e.g. Morning Brew, Tech Brew, Semafor); tap one for its stories.
  - **Miscellaneous:** everything else on the calendar this week, plus errands.
- **Home-screen app:** a copy hosted on GitHub Pages, so it opens full screen with a real icon on iPhone/Android.

## How it's built
```
Google Calendar ─┐
YouTube API ─────┤
Instagram API ───┼──> Google Apps Script web app ──> the page (Index.html)
Google Sheet ────┘        (Code.gs)                    ├─ inside Apps Script (computer)
   ▲                                                   └─ GitHub Pages copy (phone app)
   └── AI assistant (ChatGPT, Claude...) writes rows here by POSTing to the web app
```
- **Code.gs** (server, Apps Script): reads the sources, shapes everything into one JSON object, and handles writes.
  - `doGet` serves the page.
  - `doPost` takes `{"key", "action": "read"}` to read, `{"key", "updates": [...]}` for tasks/numbers,
    `{"key", "action": "bet", "days": [...]}` for betting days, `{"key", "action": "link", "links": [...]}` for quick links.
  - Everything is checked against a secret **KEY** stored in Script properties.
- **Index.html** (page): plain HTML/CSS/JS, no frameworks. Charts are hand-drawn SVG.
- **Google Sheet** (the database), with these tabs:
  - **Items** (`area | item | value | status | due | note | source | updated`): tasks and numbers.
    The same area + item updates the existing row; status "done" hides it.
  - **History:** daily snapshots that the graphs build from (written automatically).
  - **Betting** (`date | entries | paid | staked | returned`)
  - **News** (`feed | title | source | url | date`): an AI writes a morning brief here; if empty, RSS headlines show.
  - **Links** (`area | title | url`): quick links per section.
- **build.js** turns Index.html into a standalone `site/` folder (with icons and a manifest) for GitHub Pages.
- **test.js** checks the logic with fake data (`node test.js`) and writes a local preview.

## Build your own (about an hour)
1. **Sheet:** make a new Google Sheet. Copy its ID from the URL.
2. **Apps Script:** go to script.google.com > New project. Add `Code.gs` and an HTML file named `Index`, then paste
   the code in.
3. **Make it yours:** at the top of Code.gs, change:
   - `SHEET_ID` to your Sheet
   - `SECTIONS` (names, colors, YouTube handles)
   - `CLUBS`, `CATEGORY_RULES` (which calendar events go where), `NEWS_FEEDS`
   - `INTERN_SHEET` (or remove it)
   - the greeting name in Index.html
4. **Secret key:** Project Settings > Script properties > add `KEY` = a long random string. Treat it like a password.
5. **Services** (left sidebar, +): add **YouTube Data API v3** (and **YouTube Analytics API** for history on channels you own).
6. **Approve permissions:** pick the `setup` function in the toolbar and click Run once.
7. **Deploy:** Deploy > New deployment > Web app.
   - Execute as **Me**; access: **Anyone**. The key protects the data.
   - Open the URL and enter your key.
8. **Phone app (optional):**
   - Put your web-app URL in `EXEC_URL` in Index.html.
   - Run `node build.js`, then upload the `site/` folder to a GitHub repo with Pages turned on.
   - Open it on your phone as `https://<you>.github.io/<repo>/?k=<your key>` once, then Share > Add to Home Screen.
9. **Instagram (optional):** needs a Professional account and a Meta developer app.
   - Put one token per brand in Script properties as `IG_TOKEN_<SectionName>`.
   - The dashboard renews the tokens on its own.

To change code later: edit, save, then Deploy > Manage deployments > pencil > Version: **New version** > Deploy.
The URL stays the same.

## Letting an AI update it
Give your assistant your web-app URL, your key, and these rules:
- POST JSON to the URL. For a task: `{"key": "...", "updates": [{"area": "Misc", "item": "Haircut", "status": "book it", "due": "2026-12-05", "source": "AI"}]}`.
- `area` must be one of your section areas. Reuse exact item names to update an item. Status `done` hides it.
- Internship applications: area "Internships", status `applied` / `interview` / `offer` / `rejected`.
- Quick links: `{"key": "...", "action": "link", "links": [{"area": "Classwork", "title": "Canvas", "url": "https://..."}]}`.
- If the assistant can't send web requests but can edit Google Sheets, have it add rows to the tabs above instead.

Only give the key to assistants you trust: anyone with it can read and change your dashboard.

## Gotchas we hit
- **All-day Canvas events showed a day early:** they're stored at UTC midnight. Use `getAllDayStartDate()`
  for all-day events, not `getStartTime()`.
- **The project uses the older Apps Script runtime:** keep Code.gs to old-style JavaScript (`var`, `function`,
  no arrow functions).
- **CORS from the GitHub Pages copy:** send the POST with no Content-Type header (plain text), so the browser
  doesn't send a preflight request that Apps Script can't answer.
- **TikTok:** no free API, so the AI adds `TikTok followers` / `TikTok views` / `TikTok likes` rows with a value.
- **YouTube history:** the Analytics API only works for channels your Google account owns. Otherwise graphs fill in
  from daily snapshots.
