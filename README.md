# Personal dashboard: how it works and how to build your own

A personal dashboard that works on a phone and a computer. It pulls in your Google Calendar, Canvas assignments
and any other daily activities you want to add, and an AI assistant can update it for you.
It's free to run: everything lives in your own Google account.

## What it looks like
- **Home:** greeting and clock, "Next up", classes today, things due this week, a timeline of today,
  a to-do list for today, "Due soon", the rest of the week, then one tile per section.
- **Sections** you tap into (each has its own color, quick links at the top and a to-do checklist). Examples:
  - **School:** a tile per class, assignments for the next 7 days (colored by class, and you can check them off), and the week's schedule.
  - **Clubs:** a tile per club, each with upcoming meetings and a checklist.
  - **Internships:** a big "applied to" number, plus upcoming deadlines, interviews, offers, rejections, exploratory programs and open programs.
  - **News:** a colored tile per newsletter (e.g. Morning Brew, Tech Brew, Semafor); tap one for its stories.
  - **Miscellaneous:** everything else on the calendar this week, plus errands.
- **Checklists:** checked items fade away, with an Undo button (or Ctrl+Z) if you change your mind.
- **Home-screen app:** a copy hosted on GitHub Pages, so it opens full screen with a real icon on iPhone/Android.

## How it's built
```
Google Calendar ─┐
Google Sheet ────┴──> Google Apps Script web app ──> the page (Index.html)
   ▲                        (Code.gs)                  ├─ inside Apps Script (computer)
   │                                                   └─ GitHub Pages copy (phone app)
   └── AI assistant (ChatGPT, Claude...) writes rows here by POSTing to the web app
```
- **Code.gs** (server, Apps Script): reads the sources, shapes everything into one JSON object, and handles writes.
  - `doGet` serves the page.
  - `doPost` takes `{"key", "action": "read"}` to read, `{"key", "updates": [...]}` for tasks,
    `{"key", "action": "link", "links": [...]}` for quick links, `{"key", "action": "daily", "items": [...]}` for every-day to-dos.
  - Everything is checked against a secret **KEY** stored in Script properties.
- **Index.html** (page): plain HTML/CSS/JS, no frameworks.
- **Google Sheet** (the database), with these tabs (each is made automatically the first time it's needed):
  - **Items** (`area | item | value | status | due | note | source | updated`): tasks and numbers.
    The same area + item updates the existing row; status "done" hides it.
  - **Daily** (`area | item`): to-dos that come back every day on Home.
  - **Done** (`date | key`): what you checked off (daily to-dos and assignments).
  - **News** (`feed | title | source | url | date`): an AI can write a morning brief here; if empty, RSS headlines show.
  - **Links** (`area | title | url`): quick links per section.
- **build.js** turns Index.html into a standalone `site/` folder (with icons and a manifest) for GitHub Pages.

## Build your own (about an hour)
1. **Sheet:** make a new Google Sheet. Copy its ID from the URL.
2. **Apps Script:** go to script.google.com > New project. Add `Code.gs` and an HTML file named `Index`, then paste
   the code in.
3. **Make it yours:** at the top of Code.gs, change:
   - `SHEET_ID` to your Sheet
   - `SECTIONS` (names, colors; delete the sections you don't need)
   - `CLUBS`, `CATEGORY_RULES` (which calendar events go where), `NEWS_FEEDS`, `DAILY_SEED`
   - `INTERN_SHEET` (or leave it empty)
   - `NAME` in Index.html, for the greeting
4. **Secret key:** Project Settings > Script properties > add `KEY` = a long random string. Treat it like a password.
5. **Approve permissions:** pick the `setup` function in the toolbar and click Run once.
6. **Deploy:** Deploy > New deployment > Web app.
   - Execute as **Me**; access: **Anyone**. The key protects the data.
   - Open the URL and enter your key.
7. **Phone app (optional):**
   - Put your web-app URL in `EXEC_URL` in Index.html.
   - Run `node build.js`, then upload the `site/` folder to a GitHub repo with Pages turned on.
   - Open it on your phone as `https://<you>.github.io/<repo>/?k=<your key>` once, then Share > Add to Home Screen.

To change code later: edit, save, then Deploy > Manage deployments > pencil > Version: **New version** > Deploy.
The URL stays the same.

## Letting an AI update it
Give your assistant your web-app URL, your key, and these rules:
- POST JSON to the URL. For a task: `{"key": "...", "updates": [{"area": "Misc", "item": "Haircut", "status": "book it", "due": "2026-12-05", "source": "AI"}]}`.
- `area` must be one of your section areas. Reuse exact item names to update an item. Status `done` hides it.
- Anything due today (or overdue) shows on Home's to-do list.
- Internship applications: area "Internships", status `applied` / `interview` / `offer` / `rejected`, and `due` = the date you applied.
- Programs you're part of: area "Exploratory Programs".
- Quick links: `{"key": "...", "action": "link", "links": [{"area": "Classwork", "title": "Canvas", "url": "https://..."}]}`.
- Every-day to-dos: `{"key": "...", "action": "daily", "items": [{"area": "Misc", "item": "Go to the gym"}]}` (add `"remove": true` to delete one).
- If the assistant can't send web requests but can edit Google Sheets, have it add rows to the tabs above instead.

Only give the key to assistants you trust: anyone with it can read and change your dashboard.

## Gotchas we hit
- **All-day Canvas events showed a day early:** they're stored at UTC midnight. Use `getAllDayStartDate()`
  for all-day events, not `getStartTime()`.
- **The project uses the older Apps Script runtime:** keep Code.gs to old-style JavaScript (`var`, `function`,
  no arrow functions).
- **CORS from the GitHub Pages copy:** send the POST with no Content-Type header (plain text), so the browser
  doesn't send a preflight request that Apps Script can't answer.
