// Personal dashboard: serves the page (doGet), takes updates from AIs (doPost),
// and reads Google Calendar, YouTube and Instagram directly (no AI, no tokens).
// Sheet tabs: "Items"   area | item | value | status | due | note | source | updated
//             "History" date | section | platform | metric | value   (written automatically, one row per day)

// ---------- settings you can change ----------

var SHEET_ID = 'PASTE_YOUR_SHEET_ID'; // from the Sheet's URL: docs.google.com/spreadsheets/d/<this part>/edit

// kind: school = classes + Canvas, clubs = one tab per club, brand = YouTube/Instagram/TikTok pages,
// internships = tracker sheet + deadlines, news = RSS headlines, work = Sheet items only.
// Instagram for a brand: script property IG_TOKEN_<name>, e.g. IG_TOKEN_Channel_1.
// TikTok for a brand: rows "TikTok followers" / "TikTok views" / "TikTok likes" (with a value) in one of its areas.
var SECTIONS = [
  { id: 'school',      name: 'School',         icon: 'school',   color: 'blue',   kind: 'school',      areas: ['Classwork'] },
  { id: 'clubs',       name: 'Clubs',          icon: 'users',    color: 'teal',   kind: 'clubs',       areas: ['Clubs', 'Org work'] },
  { id: 'channel1',    name: 'Channel 1',      icon: 'sparkles', color: 'violet', kind: 'brand',       areas: ['Channel 1'], youtube: '@your_channel', facebook: true },
  { id: 'channel2',    name: 'Channel 2',      icon: 'cube',     color: 'green',  kind: 'brand',       areas: ['Channel 2'], youtube: '@your_other_channel' },
  { id: 'betting',     name: 'Sports Betting', icon: 'ball',     color: 'amber',  kind: 'work',        areas: ['Sports Betting'] },
  { id: 'internships', name: 'Internships',    icon: 'briefcase', color: 'orange', kind: 'internships', areas: ['Internships', 'Exploratory Programs'] },
  { id: 'news',        name: 'News',           icon: 'news',     color: 'cyan',   kind: 'news',        areas: ['News'] },
  // Everything else: calendar events no other section claims, plus Sheet items whose area matches no section.
  { id: 'misc',        name: 'Miscellaneous',  icon: 'list',     color: 'pink',   kind: 'misc',        areas: ['Misc', 'Miscellaneous'] }
];

// One tab per club inside Clubs. An event belongs to a club if its title (or calendar) matches.
// Sheet items for a club use the club name as the area, e.g. area "Club A".
var CLUBS = [
  // cal (optional) = a calendar name pattern: every event in that calendar belongs to the club.
  { id: 'cluba', name: 'Club A', title: /\bclub a\b/i },
  { id: 'clubb', name: 'Club B', title: /\bclub b\b/i },
  { id: 'clubc', name: 'Club C', title: /\bclub c\b/i }
];

// Calendar event colors on Home. Classes and Canvas are always School; anything unmatched is gray ("other").
var CATEGORY_RULES = [
  { cat: 'channel1', title: /\bchannel 1\b/i },   // words in event titles that belong to each section
  { cat: 'channel2', title: /\bchannel 2\b/i },
  { cat: 'clubs',  title: /\bclub\b|\bgb?m\d*\b/i },
  { cat: 'internships', title: /^internships?\b|networks@|early talent|info session|coffee chat|superday|career fair|recruit/i }
];

// Optional: a sheet of programs to apply to, with columns Company, Program Name, Industry, Application Deadline,
// Deadline Status (open / rolling), Application Link, Deadline Sort Key. Leave '' to skip.
var INTERN_SHEET = '';
var INTERN_TAB = 'Sheet1';

var NEWS_FEEDS = [
  { name: 'Top stories', url: 'https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en' },
  { name: 'Business',    url: 'https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-US&gl=US&ceid=US:en' },
  { name: 'Tech',        url: 'https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en' },
  { name: 'Sports',      url: 'https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-US&gl=US&ceid=US:en' },
  { name: 'Semafor',     url: 'https://www.semafor.com/rss.xml' }
];

// Google Calendar's own event colors (used on the School tab).
var EVENT_COLORS = { '1': '#7986cb', '2': '#33b679', '3': '#8e24aa', '4': '#e67c73', '5': '#f6bf26', '6': '#f4511e',
                     '7': '#039be5', '8': '#616161', '9': '#3f51b5', '10': '#0b8043', '11': '#d50000' };
var ASSIGNMENT_CAL = /canvas/i;     // calendar whose events are assignments
var SKIP_CAL = /holiday/i;   // calendars to ignore

var CLASS_RE = /^[A-Z]{1,4}( [A-Z])?\s?\d{3}[A-Z]?\b/; // "GOV 312L – ..." / "B A 110G – ..." titles are classes
var COLS = ['area', 'item', 'value', 'status', 'due', 'note', 'source', 'updated'];
var HIST_COLS = ['date', 'section', 'platform', 'metric', 'value'];
var PLATFORM_NAMES = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook' };
// Class colors when Google Calendar gives two classes the same color (or gray).
var CLASS_PALETTE = ['#5b9dff', '#ff8a3d', '#f5c451', '#2dd4bf', '#ff5c9a', '#a78bfa', '#4ade80', '#38bdf8'];
// Long calendar events (weeks or months) that are programs you're in, shown under Internships > Exploratory Programs.
var PROGRAM_RE = /\b(launch|program|fellowship|externship|academy|insight|edge|scholars?)\b/i;
// Every-day to-dos for Home, used to start the "Daily" tab the first time (area | item). Edit them in the Sheet after that.
var DAILY_SEED = [['Channel 1', 'Post a video']];
var KEEP_DAYS = 92;
var DAY = 86400000;

// ---------- web endpoints ----------

function doGet(e) {
  var t = HtmlService.createTemplateFromFile('Index');
  // Printed raw into a <script>, so strip everything but safe key characters.
  t.urlKey = JSON.stringify(String((e && e.parameter && e.parameter.k) || '').replace(/[^\w-]/g, ''));
  return t.evaluate()
    .setTitle('Dashboard')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

function getData(key) {
  checkKey(key);
  var now = new Date();
  var rows = readRows();
  var hist = readHistory();
  var built = assembleSocial(rows, readYouTube(), readInstagram(), hist, now);
  saveSnapshots(hist, built.snaps);
  return buildView(rows, readEvents(now), now, built.social,
    { internships: readInternships(), news: readNews(), betting: readBetting(), links: readLinks(),
      daily: readDaily(), done: readDone(now) });
}

// Run once from the editor (pick "setup", click Run) after adding a service, to approve its permissions.
function setup() {
  CacheService.getScriptCache().removeAll(['yt', 'ig', 'intern', 'news']);
  readEvents(new Date());
  return [readYouTube(), readInstagram(), readHistory().length, readInternships().open, readNews().length, readBetting().length];
}

function doPost(e) {
  var out;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action === 'read') { // the dashboard page hosted outside Google asks for its data this way
      return ContentService.createTextOutput(JSON.stringify({ ok: true, data: getData(body.key) })).setMimeType(ContentService.MimeType.JSON);
    }
    out = { ok: true, changed: dashWrite(body.key, body) };
  } catch (err) {
    out = { ok: false, error: String(err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// Every write: AIs via doPost, and checklist ticks from the page (google.script.run inside Apps Script).
function dashWrite(key, body) {
  checkKey(key);
  return locked(function () {
    if (body.action === 'bet') return applyBets(body.days);
    if (body.action === 'link') return applyLinks(body.links);
    if (body.action === 'daily') return applyDaily(body.items);
    if (body.action === 'check') return applyCheck(body.check, body.done !== false);
    return applyUpdates(body.updates || [body]);
  });
}

function locked(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000); // two writers at once must not overwrite each other
  try { return fn(); } finally { lock.releaseLock(); }
}

// ---------- reading sources ----------

function tab(name, header) {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(header);
  }
  return sh;
}

function sheet() { return tab('Items', COLS); }

function readRows() {
  return sheet().getDataRange().getValues().slice(1).map(function (r) {
    var o = {};
    COLS.forEach(function (c, i) { o[c] = r[i]; });
    return o;
  });
}

function readHistory() {
  return tab('History', HIST_COLS).getDataRange().getValues().slice(1).map(function (r) {
    return { d: r[0] instanceof Date ? isoDay(r[0]) : String(r[0]), s: String(r[1]), p: String(r[2]), m: String(r[3]), v: +r[4] };
  }).filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x.d) && !isNaN(x.v); });
}

function saveSnapshots(hist, snaps) {
  var key = function (x) { return [x.d, x.s, x.p, x.m].join('|'); };
  var have = {};
  hist.forEach(function (h) { have[key(h)] = true; });
  var add = snaps.filter(function (x) { return !have[key(x)]; }).map(function (x) { return [x.d, x.s, x.p, x.m, x.v]; });
  if (!add.length) return;
  var sh = tab('History', HIST_COLS);
  sh.getRange(sh.getLastRow() + 1, 1, add.length, HIST_COLS.length).setValues(add);
}

function readEvents(now) {
  var start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var end = new Date(start.getTime() + 15 * DAY); // two weeks, for club meetings
  var out = [];
  CalendarApp.getAllCalendars().forEach(function (cal) {
    var name = cal.getName();
    if (SKIP_CAL.test(name)) return;
    try {
      var calColor = cal.getColor();
      cal.getEvents(start, end).forEach(function (ev) {
        var ad = ev.isAllDayEvent(); // all-day dates via getAllDay*: getStartTime() is UTC midnight on Canvas, a day early here
        out.push({ title: ev.getTitle(), start: ad ? ev.getAllDayStartDate() : ev.getStartTime(), end: ad ? ev.getAllDayEndDate() : ev.getEndTime(),
                   allDay: ad, cal: name, location: ev.getLocation() || '',
                   color: EVENT_COLORS[ev.getColor()] || calColor });
      });
    } catch (err) { /* one broken subscribed calendar shouldn't break the page */ }
  });
  return out;
}

function cached(key, seconds, fn) {
  var cache = CacheService.getScriptCache();
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var out = fn();
  try { cache.put(key, JSON.stringify(out), seconds); } catch (err) { /* over 100KB: just don't cache */ }
  return out;
}

function readInternships() {
  return cached('intern', 3600, function () {
    try {
      var values = SpreadsheetApp.openById(INTERN_SHEET).getSheetByName(INTERN_TAB).getDataRange().getDisplayValues();
      return shapeInternships(values);
    } catch (err) {
      return { open: 0, list: [], error: String(err.message || err) };
    }
  });
}

// News tab (feed | title | source | url | date), written by your AI each morning: shown instead of the RSS feeds.
// Not cached, so a new brief shows on the next refresh. Empty or missing tab = RSS only.
function readCustomNews() {
  var sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName('News');
  return sh ? shapeCustomNews(sh.getDataRange().getValues().slice(1)) : [];
}

function shapeCustomNews(rows) {
  var feeds = [], byName = {};
  rows.forEach(function (r) {
    var title = String(r[1] || '').trim(), url = String(r[3] || '').trim();
    if (!title) return;
    var name = String(r[0] || 'Brief').trim();
    var at = r[4] instanceof Date ? r[4].getTime() : Date.parse(String(r[4] || ''));
    if (!byName[name]) { byName[name] = { name: name, items: [] }; feeds.push(byName[name]); }
    if (byName[name].items.length < 8) {
      byName[name].items.push({ title: title, source: String(r[2] || '').trim(),
        url: /^https?:\/\//.test(url) ? url : '', at: isNaN(at) ? null : at });
    }
  });
  return feeds;
}

function readNews() {
  var custom = [];
  try { custom = readCustomNews(); } catch (err) { custom = [{ name: 'Brief', items: [], error: String(err.message || err) }]; }
  return custom.length ? custom : readRssNews(); // RSS only when the brief is missing
}

function readRssNews() {
  return cached('news', 1800, function () {
    return NEWS_FEEDS.map(function (f) {
      try {
        var res = UrlFetchApp.fetch(f.url, { muteHttpExceptions: true, followRedirects: true });
        if (res.getResponseCode() !== 200) throw new Error('HTTP ' + res.getResponseCode());
        return { name: f.name, items: parseRss(res.getContentText()).slice(0, 8) };
      } catch (err) {
        return { name: f.name, items: [], error: String(err.message || err) };
      }
    });
  });
}

// Daily tab: area | item  (to-dos that come back every day). Done tab: date | key  (what you checked off).
function readDaily() {
  var ss = SpreadsheetApp.openById(SHEET_ID), sh = ss.getSheetByName('Daily');
  if (!sh) {
    sh = ss.insertSheet('Daily');
    sh.getRange(1, 1, DAILY_SEED.length + 1, 2).setValues([['area', 'item']].concat(DAILY_SEED));
  }
  return sh.getDataRange().getValues().slice(1).map(function (r) { return { area: String(r[0] || '').trim(), item: String(r[1] || '').trim() }; })
    .filter(function (x) { return x.area && x.item; });
}

// Keys checked off: daily ones only count for today; assignment ones ("a:...") count forever.
function readDone(now) {
  var today = isoDay(now), done = {};
  tab('Done', ['date', 'key']).getDataRange().getValues().slice(1).forEach(function (r) {
    var d = r[0] instanceof Date ? isoDay(r[0]) : String(r[0]).trim(), k = String(r[1] || '');
    if (k && (d === today || k.indexOf('a:') === 0)) done[k] = true;
  });
  return done;
}

function applyCheck(key, isDone) {
  key = String(key || '').slice(0, 300);
  if (!/^(a|d):/.test(key)) throw new Error('"key" must come from the dashboard');
  var sh = tab('Done', ['date', 'key']), vals = sh.getDataRange().getValues(), today = isoDay(new Date());
  for (var i = vals.length - 1; i >= 1; i--) {
    var d = vals[i][0] instanceof Date ? isoDay(vals[i][0]) : String(vals[i][0]).trim();
    if (String(vals[i][1]) === key && (d === today || key.indexOf('a:') === 0)) {
      if (isDone) return 1; // already checked
      sh.deleteRow(i + 1);
    }
  }
  if (isDone) sh.appendRow([today, key]); // shortcut: daily rows pile up (~2/day); clear old ones by hand once a year
  return 1;
}

// Daily items: same area + item replaces; "remove": true deletes it.
function applyDaily(items) {
  if (!Array.isArray(items) || !items.length) throw new Error('Send "items": [{area, item}]');
  readDaily(); // makes the tab if needed
  var sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName('Daily');
  items.forEach(function (x) {
    var c = cleanUpdate({ area: x.area, item: x.item });
    var vals = sh.getDataRange().getValues(), idx = -1;
    for (var i = 1; i < vals.length; i++) {
      if (String(vals[i][0]).toLowerCase() === c.area.toLowerCase() && String(vals[i][1]).toLowerCase() === c.item.toLowerCase()) { idx = i; break; }
    }
    if (x.remove) { if (idx > 0) sh.deleteRow(idx + 1); }
    else if (idx < 0) sh.appendRow([c.area, c.item]);
  });
  return items.length;
}

// Links tab: area | title | url   (quick links shown at the top of a section; area = any section area or club name)
var LINK_COLS = ['area', 'title', 'url'];
function readLinks() {
  return shapeLinks(tab('Links', LINK_COLS).getDataRange().getValues().slice(1));
}

function shapeLinks(rows) {
  return rows.map(function (r) { return { area: String(r[0] || '').trim(), title: String(r[1] || '').trim(), url: String(r[2] || '').trim() }; })
    .filter(function (l) { return l.area && l.title && /^https?:\/\//.test(l.url); });
}

// Same area + title replaces that link; an empty url removes it.
function applyLinks(links) {
  if (!Array.isArray(links) || !links.length) throw new Error('Send "links": [{area, title, url}]');
  var sh = tab('Links', LINK_COLS);
  links.forEach(function (l) {
    var area = String(l.area || '').trim(), title = String(l.title || '').trim(), url = String(l.url || '').trim();
    if (!area || !title) throw new Error('Every link needs "area" and "title"');
    if (url && !/^https?:\/\//.test(url)) throw new Error('"url" must start with http:// or https://');
    var vals = sh.getDataRange().getValues(), idx = -1;
    for (var i = 1; i < vals.length; i++) {
      if (String(vals[i][0]).trim().toLowerCase() === area.toLowerCase() && String(vals[i][1]).trim().toLowerCase() === title.toLowerCase()) { idx = i; break; }
    }
    if (!url) { if (idx > 0) sh.deleteRow(idx + 1); return; }
    var row = [/^[=+\-@]/.test(area) ? "'" + area : area, /^[=+\-@]/.test(title) ? "'" + title : title, url];
    if (idx > 0) sh.getRange(idx + 1, 1, 1, 3).setValues([row]); else sh.appendRow(row);
  });
  return links.length;
}

// Betting tab: date | entries | paid | staked | returned   (one row per day; "paid" = entries that paid out)
var BET_COLS = ['date', 'entries', 'paid', 'staked', 'returned'];
function readBetting() {
  return tab('Betting', BET_COLS).getDataRange().getValues().slice(1).map(function (r) {
    return { d: r[0] instanceof Date ? isoDay(r[0]) : String(r[0]).trim(), e: +r[1] || 0, w: +r[2] || 0, s: +r[3] || 0, r: +r[4] || 0 };
  }).filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x.d); });
}

function applyBets(days) {
  if (!Array.isArray(days) || !days.length) throw new Error('Send "days": [{date, entries, paid, staked, returned}]');
  var sh = tab('Betting', BET_COLS);
  var have = readBetting().map(function (x) { return x.d; });
  days.forEach(function (b) {
    var d = String(b.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('"date" must look like 2026-12-05');
    var row = [d, +b.entries || 0, +b.paid || 0, +b.staked || 0, +b.returned || 0];
    var idx = have.indexOf(d);
    if (idx >= 0) sh.getRange(idx + 2, 1, 1, BET_COLS.length).setValues([row]);
    else { sh.appendRow(row); have.push(d); }
  });
  return days.length;
}

function readYouTube() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('yt');
  if (hit) return JSON.parse(hit);
  var out = {};
  SECTIONS.forEach(function (s) {
    if (!s.youtube) return;
    try {
      if (typeof YouTube === 'undefined') throw new Error('Turn on "YouTube Data API v3" under Services in Apps Script');
      var ch = (YouTube.Channels.list('snippet,statistics,contentDetails', { forHandle: s.youtube }).items || [])[0];
      if (!ch) throw new Error('Channel not found');
      var pl = YouTube.PlaylistItems.list('contentDetails',
        { playlistId: ch.contentDetails.relatedPlaylists.uploads, maxResults: 12 }).items || [];
      var ids = pl.map(function (p) { return p.contentDetails.videoId; });
      var vids = ids.length ? (YouTube.Videos.list('snippet,statistics', { id: ids.join(',') }).items || []) : [];
      var c = shapeChannel(s.youtube, ch, vids);
      c.analytics = ytAnalytics(ch.id);
      out[s.youtube] = c;
    } catch (err) {
      out[s.youtube] = { handle: s.youtube, error: String(err.message || err) };
    }
  });
  cache.put('yt', JSON.stringify(out), 900); // 15 min: a few hundred of the free 10,000 daily quota
  return out;
}

// Daily history straight from YouTube, so graphs work on day one. Only for channels your Google account manages.
function ytAnalytics(channelId) {
  if (typeof YouTubeAnalytics === 'undefined') return { error: 'Turn on "YouTube Analytics API" under Services for past history' };
  try {
    var end = new Date(), start = new Date(end.getTime() - KEEP_DAYS * DAY);
    var r = YouTubeAnalytics.Reports.query({ ids: 'channel==' + channelId, startDate: isoDay(start), endDate: isoDay(end),
      metrics: 'views,subscribersGained,subscribersLost', dimensions: 'day', sort: 'day' });
    return { rows: r.rows || [] };
  } catch (err) {
    return { error: String(err.message || err) };
  }
}

// Instagram: one script property per brand, named IG_TOKEN_<Name> (e.g. IG_TOKEN_Channel_2).
function readInstagram() {
  var props = PropertiesService.getScriptProperties();
  var all = props.getProperties();
  var keys = Object.keys(all).filter(function (k) { return /^IG_TOKEN_/.test(k); });
  if (!keys.length) return {};
  var cache = CacheService.getScriptCache();
  var hit = cache.get('ig');
  if (hit) return JSON.parse(hit);
  var out = {};
  keys.forEach(function (k) {
    var label = k.slice(9).replace(/_/g, ' ');
    try {
      var token = refreshIfOld(props, k, all[k]);
      var me = igGet('me', { fields: 'username,followers_count,media_count' }, token);
      var media = igGet('me/media', { fields: 'id,caption,media_type,permalink,timestamp,like_count,comments_count', limit: 12 }, token).data || [];
      var insights = {};
      media.forEach(function (m) {
        if (m.media_type === 'CAROUSEL_ALBUM') return; // albums have no insights
        try {
          insights[m.id] = {};
          igGet(m.id + '/insights', { metric: 'views,reach' }, token).data.forEach(function (d) {
            insights[m.id][d.name] = d.values && d.values[0] ? d.values[0].value : (d.total_value || {}).value;
          });
        } catch (err) { /* insights can lag up to 48h; show likes/comments anyway */ }
      });
      var acct = shapeInstagram(label, me, media, insights);
      try {
        var now = Date.now();
        var ins = igGet('me/insights', { metric: 'reach', period: 'day', metric_type: 'time_series',
          since: Math.floor((now - 28 * DAY) / 1000), until: Math.floor(now / 1000) }, token);
        acct.reach = (((ins.data || [])[0] || {}).values || []).map(function (v) {
          return { d: isoDay(new Date(Date.parse(v.end_time) - DAY)), v: +v.value || 0 }; // end_time is the day after
        });
      } catch (err) { acct.reach = []; }
      out[label.toLowerCase()] = acct;
    } catch (err) {
      out[label.toLowerCase()] = { handle: label, error: String(err.message || err) };
    }
  });
  cache.put('ig', JSON.stringify(out), 900);
  return out;
}

function igGet(path, params, token) {
  var q = Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); });
  q.push('access_token=' + encodeURIComponent(token));
  var res = UrlFetchApp.fetch('https://graph.instagram.com/v27.0/' + path + '?' + q.join('&'), { muteHttpExceptions: true });
  var json = JSON.parse(res.getContentText());
  if (json.error) throw new Error('Instagram: ' + json.error.message);
  return json;
}

// Tokens last 60 days; renew weekly so it never expires as long as the dashboard gets opened.
function refreshIfOld(props, key, token) {
  var stampKey = key.replace('IG_TOKEN_', 'IG_REFRESHED_');
  if (Date.now() - (+props.getProperty(stampKey) || 0) < 7 * DAY) return token;
  try {
    var res = UrlFetchApp.fetch('https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=' +
      encodeURIComponent(token), { muteHttpExceptions: true });
    var json = JSON.parse(res.getContentText());
    if (json.access_token) {
      props.setProperty(key, json.access_token);
      props.setProperty(stampKey, String(Date.now()));
      return json.access_token;
    }
  } catch (err) { /* a token under 24h old can't be refreshed yet; try again next load */ }
  return token;
}

// ---------- writing ----------

function applyUpdates(updates) {
  if (!Array.isArray(updates) || updates.length === 0) throw new Error('No updates sent');
  if (updates.length > 100) throw new Error('Max 100 updates per request');
  var sh = sheet();
  var rows = readRows();
  var now = new Date();
  updates.forEach(function (u) {
    var clean = cleanUpdate(u);
    var idx = findRow(rows, clean.area, clean.item);
    var row = idx >= 0 ? rows[idx] : { area: clean.area, item: clean.item };
    COLS.forEach(function (c) { if (clean[c] !== undefined) row[c] = clean[c]; });
    row.updated = now;
    var arr = COLS.map(function (c) { return row[c] === undefined ? '' : row[c]; });
    if (idx >= 0) {
      sh.getRange(idx + 2, 1, 1, COLS.length).setValues([arr]);
    } else {
      sh.appendRow(arr);
      rows.push(row);
    }
  });
  return updates.length;
}

function checkKey(key) {
  var real = PropertiesService.getScriptProperties().getProperty('KEY');
  if (!real) throw new Error('Set a KEY in Project Settings > Script properties first');
  if (key !== real) throw new Error('Wrong key');
}

// ---------- pure logic (tested in test.js) ----------

function cleanUpdate(u) {
  if (!u || typeof u !== 'object') throw new Error('Each update must be an object');
  var out = {};
  ['area', 'item', 'value', 'status', 'due', 'note', 'source'].forEach(function (c) {
    if (u[c] === undefined || u[c] === null) return;
    var v = String(u[c]).trim().slice(0, 500);
    // Stop text from an AI being run as a spreadsheet formula.
    out[c] = /^[=+\-@]/.test(v) ? "'" + v : v;
  });
  if (!out.area || !out.item) throw new Error('Every update needs "area" and "item"');
  if (out.due && !/^\d{4}-\d{2}-\d{2}$/.test(out.due)) throw new Error('"due" must look like 2026-12-05');
  return out;
}

function findRow(rows, area, item) {
  var a = String(area).toLowerCase(), it = String(item).toLowerCase();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].area).toLowerCase() === a && String(rows[i].item).toLowerCase() === it) return i;
  }
  return -1;
}

function toDate(v) {
  if (v instanceof Date) return isNaN(v) ? null : v;
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || '').trim());
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}

function isoDay(d) {
  var p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function addDays(day, n) {
  var d = toDate(day);
  return isoDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}

function daysUntil(d, now) {
  var a = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  var b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - b) / DAY);
}

function parseNum(v) {
  if (typeof v === 'number') return v;
  var m = /^\s*([\d.,]+)\s*([kmb])?\s*$/i.exec(String(v == null ? '' : v));
  if (!m) return null;
  var n = parseFloat(m[1].replace(/,/g, ''));
  return isNaN(n) ? null : Math.round(n * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[2] || '').toLowerCase()] || 1));
}

function fmtTime(d) {
  var h = d.getHours(), m = d.getMinutes();
  return (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + (h < 12 ? ' AM' : ' PM');
}

function shortDate(d) {
  return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] + ' ' + d.getDate();
}

// Where an internship application stands, from its status ('' = not an application, just a to-do).
function appStage(st) {
  st = String(st || '').toLowerCase();
  return /reject|declin|denied/.test(st) ? 'rejected' : /offer|accept/.test(st) ? 'offer' :
    /interview|assessment|\boa\b|superday/.test(st) ? 'interview' : /^appl|submit/.test(st) ? 'applied' : '';
}

function dayLabel(days, d) {
  if (days < 0) return 'overdue ' + -days + 'd';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days < 7) return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
  return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] + ' ' + d.getDate();
}

function toneFor(days) {
  if (days === null || days === undefined) return 'muted';
  if (days < 0) return 'bad';
  if (days <= 1) return 'warn';
  return 'muted';
}

function categorize(ev) {
  if (ASSIGNMENT_CAL.test(ev.cal) || CLASS_RE.test(ev.title)) return 'school';
  for (var i = 0; i < CATEGORY_RULES.length; i++) {
    var r = CATEGORY_RULES[i];
    if ((r.title && r.title.test(ev.title)) || (r.cal && r.cal.test(ev.cal))) return r.cat;
  }
  return 'other';
}

// "STA 301 – INTRO..." / "STA 301" / "B A 110G" -> "STA 301" (or '' if not a course code)
function courseOf(s) {
  var m = /^([A-Z]{1,4}(?: [A-Z])?)\s?(\d{3}[A-Z]?)\b/.exec(String(s || '').trim());
  return m ? m[1] + ' ' + m[2] : '';
}

function clubOf(ev) {
  for (var i = 0; i < CLUBS.length; i++) {
    var c = CLUBS[i];
    if ((c.title && c.title.test(ev.title)) || (c.cal && c.cal.test(ev.cal))) return c.id;
  }
  return null;
}

function buildCalendar(events, now, done) {
  done = done || {};
  var schedule = [], assignments = [], deadlines = [], misc = [], internDeadlines = [], programs = [], club = {}, week = [];
  CLUBS.forEach(function (c) { club[c.id] = []; });
  // Each class's color = its lecture's color in Google Calendar; its assignments take the same color.
  var classColors = {};
  events.forEach(function (ev) {
    var c = !ASSIGNMENT_CAL.test(ev.cal) && CLASS_RE.test(ev.title) ? courseOf(ev.title) : '';
    if (c && !classColors[c]) classColors[c] = ev.color || '';
  });
  // Keep each class's own color unless another class already has it or it's gray; then use a palette color.
  var used = {};
  Object.keys(classColors).sort().forEach(function (c) {
    var col = String(classColors[c]).toLowerCase(), m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(col);
    var gray = m ? Math.max(parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)) - Math.min(parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)) < 30 : !col;
    if (gray || used[col]) col = CLASS_PALETTE.filter(function (p) { return !used[p]; })[0] || CLASS_PALETTE[0];
    used[col] = true;
    classColors[c] = col;
  });
  for (var i = 0; i < 7; i++) {
    var day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    week.push({ d: isoDay(day), label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayLabel(i, day), date: day.getDate(), events: [] });
  }
  events.forEach(function (ev) {
    var days = daysUntil(ev.start, now);
    var long = (!ev.allDay && ev.end - ev.start > 12 * 3600000) || (ev.allDay && ev.end - ev.start > DAY);
    if (long) {                                                        // months-long programs, multi-day banners
      if (ev.end > now && (categorize(ev) === 'internships' || PROGRAM_RE.test(ev.title))) {
        programs.push({ title: ev.title, at: +ev.start, color: ev.color || '', right: ev.start <= now ? 'now' : dayLabel(days, ev.start),
          sub: shortDate(ev.start) + ' – ' + shortDate(new Date(+ev.end - (ev.allDay ? DAY : 0))) });
      }
      return;
    }
    if (days < 0) return;                                              // started before today
    var cat = categorize(ev);
    var assign = ASSIGNMENT_CAL.test(ev.cal);
    var m = assign ? /\s*\[([^\]]+)\]\s*$/.exec(ev.title) : null;
    var title = m ? ev.title.slice(0, m.index) : ev.title;
    var course = assign ? courseOf(m ? m[1] : '') : cat === 'school' ? courseOf(ev.title) : '';
    var color = classColors[course] || ev.color || '';
    var lateNight = !ev.allDay && ev.start.getHours() === 23 && ev.start.getMinutes() === 59;
    var akey = assign ? 'a:' + title + '|' + course + '|' + isoDay(ev.start) : '';
    if (akey && done[akey]) return;                                    // checked off on the dashboard
    if (days < 7) {
      week[days].events.push({ title: title, cat: cat, color: color, course: course, assign: assign, at: +ev.start, key: akey,
        time: ev.allDay ? (assign ? 'due' : 'all day') : lateNight ? 'due 11:59 PM' : fmtTime(ev.start), allDay: ev.allDay || lateNight });
    }
    if (assign) {
      if (days <= 7) assignments.push({ title: title, sub: m ? m[1] : '', color: color, course: course, key: akey,
        right: dayLabel(days, ev.start) + (!ev.allDay && !lateNight ? ' ' + fmtTime(ev.start) : ''), tone: toneFor(days), days: days, at: +ev.start });
      return;
    }
    var row = { title: ev.title, right: dayLabel(days, ev.start), tone: ev.allDay ? toneFor(days) : 'muted', days: days, at: +ev.start, color: ev.color || '',
      sub: ev.allDay ? ev.cal : [fmtTime(ev.start) + ' - ' + fmtTime(ev.end), ev.location.trim()].filter(String).join(' · ') };
    if (cat === 'internships' && days <= 14) internDeadlines.push(row);
    if (cat === 'other' && days < 7) misc.push(row);
    if (ev.allDay) {
      if (days <= 3) deadlines.push(row);
      return;
    }
    var cid = clubOf(ev);
    if (cid && days <= 14) club[cid].push(row);
    if (days === 0) {
      schedule.push({ title: ev.title, time: fmtTime(ev.start), end: fmtTime(ev.end), location: ev.location.trim(), cat: cat,
        color: color, course: course, state: now >= ev.end ? 'past' : now >= ev.start ? 'now' : 'next', at: +ev.start, startMs: +ev.start });
    }
  });
  var byAt = function (a, b) { return a.at - b.at; };
  week.forEach(function (w) { w.events.sort(function (a, b) { return (b.allDay - a.allDay) || (a.at - b.at); }); });
  Object.keys(club).forEach(function (k) { club[k].sort(byAt); });
  var upcoming = [];
  week.forEach(function (w) { w.events.forEach(function (e) { if (!e.allDay && e.at > +now) upcoming.push({ title: e.title, time: e.time, cat: e.cat, at: e.at, day: w.label }); }); });
  return { schedule: schedule.sort(byAt), assignments: assignments.sort(byAt), deadlines: deadlines.sort(byAt),
           misc: misc.sort(byAt), internDeadlines: internDeadlines.sort(byAt), club: club, week: week,
           nextUp: upcoming.sort(byAt)[0] || null, classColors: classColors, programs: programs.sort(byAt) };
}

// "Early Career Programs List" rows (display values, first row = headers) -> open/rolling programs, soonest first.
function shapeInternships(values) {
  var h = (values[0] || []).map(function (x) { return String(x).trim().toLowerCase(); });
  var col = function (name) { return h.indexOf(name); };
  var c = { company: col('company'), program: col('program name'), industry: col('industry'), deadline: col('application deadline'),
            status: col('deadline status'), link: col('application link'), sort: col('deadline sort key') };
  // shortcut: date parsing uses the sheet's display text ("Nov 1, 2026"); other formats show as written
  var get = function (r, k) { return c[k] >= 0 ? String(r[c[k]] || '').trim() : ''; };
  var open = values.slice(1).filter(function (r) { return get(r, 'company') && /open|rolling/i.test(get(r, 'status')); })
    .sort(function (a, b) { return (+get(a, 'sort') || 1e9) - (+get(b, 'sort') || 1e9); });
  return {
    open: open.length,
    list: open.slice(0, 20).map(function (r) {
      var dl = get(r, 'deadline'), when = Date.parse(dl);
      return { title: get(r, 'company'), sub: [get(r, 'program'), get(r, 'industry')].filter(String).join(' · '),
               right: isNaN(when) ? (dl || 'Rolling') : shortDate(new Date(when)), dated: !isNaN(when),
               status: get(r, 'status'), url: /^https?:\/\//.test(get(r, 'link')) ? get(r, 'link') : '' };
    })
  };
}

// Minimal RSS reader (Google News, Semafor...): title, link, date, source per <item>.
function parseRss(xml) {
  var decode = function (s) {
    return String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;|&apos;/g, "'")
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
  };
  var field = function (item, tag) {
    var m = new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)</' + tag + '>', 'i').exec(item);
    return m ? m[1] : '';
  };
  return (String(xml).match(/<item\b[\s\S]*?<\/item>/gi) || []).map(function (it) {
    var source = decode(field(it, 'source'));
    var title = decode(field(it, 'title'));
    if (source && title.slice(-(source.length + 3)) === ' - ' + source) title = title.slice(0, -(source.length + 3));
    var at = Date.parse(decode(field(it, 'pubDate')));
    return { title: title, url: decode(field(it, 'link')), source: source, at: isNaN(at) ? null : at };
  }).filter(function (x) { return x.title && /^https?:\/\//.test(x.url); });
}

// Betting days + cash numbers -> the numbers and series the Sports Betting page draws.
function bettingView(days, cashRows) {
  var money = function (v) { var n = parseFloat(String(v == null ? '' : v).replace(/[$,\s]/g, '')); return isNaN(n) ? null : n; };
  var r2 = function (x) { return Math.round(x * 100) / 100; };
  var cash = {};
  cashRows.forEach(function (x) { cash[x.label.trim().toLowerCase()] = money(x.value); });
  var sorted = days.slice().sort(function (a, b) { return a.d < b.d ? -1 : 1; });
  var cum = 0, staked = 0, returned = 0, entries = 0, paid = 0, best = null;
  var out = sorted.map(function (x) {
    var net = r2(x.r - x.s);
    cum = r2(cum + net); staked += x.s; returned += x.r; entries += x.e; paid += x.w;
    if (!best || net > best.n) best = { d: x.d, n: net };
    return { d: x.d, e: x.e, w: x.w, n: net, c: cum };
  });
  var hasCash = cash.balance != null && cash.withdrawn != null && cash.deposited != null;
  return {
    days: out, entries: entries, best: best,
    entryProfit: r2(returned - staked),
    rate: entries ? paid / entries : null,
    cashProfit: hasCash ? r2(cash.balance + cash.withdrawn - cash.deposited) : null
  };
}

// ----- social: current numbers + graph series -----

function byNewest(a, b) { return a.published < b.published ? 1 : -1; }
function byDay(a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; }
function numOrNull(v) { return v === undefined || v === null || v === '' ? null : +v; }

function shapeChannel(handle, ch, vids) {
  var s = ch.statistics || {};
  return {
    handle: handle, title: ch.snippet.title, id: ch.id,
    subs: +s.subscriberCount || 0, views: +s.viewCount || 0, videos: +s.videoCount || 0,
    recent: vids.map(function (v) {
      var vs = v.statistics || {};
      return { title: v.snippet.title, published: v.snippet.publishedAt, url: 'https://youtu.be/' + v.id,
               nums: [{ label: 'views', value: numOrNull(vs.viewCount) }, { label: 'likes', value: numOrNull(vs.likeCount) },
                      { label: 'comments', value: numOrNull(vs.commentCount) }] };
    }).sort(byNewest)
  };
}

function shapeInstagram(label, me, media, insights) {
  return {
    handle: '@' + me.username, title: label,
    followers: +me.followers_count || 0, posts: +me.media_count || 0,
    recent: media.map(function (m) {
      var first = String(m.caption || '').split('\n')[0].trim();
      return { title: first ? first.slice(0, 90) : (m.media_type === 'VIDEO' ? 'Reel' : 'Post'), published: m.timestamp, url: m.permalink || '',
               nums: [{ label: 'views', value: numOrNull((insights[m.id] || {}).views) }, { label: 'likes', value: numOrNull(m.like_count) },
                      { label: 'comments', value: numOrNull(m.comments_count) }] };
    }).sort(byNewest)
  };
}

// YouTube Analytics rows [day, views, gained, lost] -> daily views + subscriber count per day (walked back from today's count).
function analyticsToSeries(rows, subsNow) {
  var views = [], aud = [], s = subsNow;
  for (var i = rows.length - 1; i >= 0; i--) {
    aud.unshift({ d: String(rows[i][0]), v: s });
    s -= (+rows[i][2] || 0) - (+rows[i][3] || 0);
  }
  rows.forEach(function (r) { views.push({ d: String(r[0]), v: +r[1] || 0 }); });
  return { views: views, aud: aud };
}

// Daily snapshots of a running total -> amount gained per day (a gap of several days is spread evenly).
function diffSeries(snaps) {
  var out = [];
  for (var i = 1; i < snaps.length; i++) {
    var a = snaps[i - 1], b = snaps[i];
    var gap = Math.round((toDate(b.d) - toDate(a.d)) / DAY);
    if (gap < 1) continue;
    var per = Math.max(0, b.v - a.v) / gap;
    for (var k = 1; k <= gap; k++) out.push({ d: addDays(a.d, k), v: Math.round(per) });
  }
  return out;
}

function dedupeDays(points) {
  var seen = {};
  points.forEach(function (p) { seen[p.d] = p.v; }); // last value of a day wins
  return Object.keys(seen).sort().map(function (d) { return { d: d, v: seen[d] }; });
}

function tiktokFromRows(rows, areas, platform) {
  var out = { followers: null, views: null, likes: null };
  var re = new RegExp('^' + (platform || 'tiktok') + '\\s+(followers|views|likes)$', 'i');
  rows.forEach(function (r) {
    var inArea = areas.some(function (a) { return a.toLowerCase() === String(r.area).trim().toLowerCase(); });
    var m = re.exec(String(r.item).trim());
    if (inArea && m) out[m[1].toLowerCase()] = parseNum(r.value);
  });
  return out;
}

function assembleSocial(rows, yt, ig, hist, now) {
  var today = isoDay(now), cutoff = addDays(today, -KEEP_DAYS);
  var social = {}, snaps = [];
  var clip = function (pts) { return dedupeDays(pts).filter(function (p) { return p.d >= cutoff; }); };
  SECTIONS.forEach(function (s) {
    if (s.kind !== 'brand') return;
    var past = function (p, m) {
      return dedupeDays(hist.filter(function (h) { return h.s === s.id && h.p === p && h.m === m; }).sort(byDay));
    };
    var snap = function (p, m, v) { if (v !== null && v !== undefined) snaps.push({ d: today, s: s.id, p: p, m: m, v: v }); };
    var stub = function (p, note, status) {
      return { id: p, name: PLATFORM_NAMES[p], status: status || 'setup', note: note, totals: [], views: [], aud: [], recent: [] };
    };
    var live = function (p, handle, audience, audLabel, totals, viewsLabel, views, aud, recent, note) {
      return { id: p, name: PLATFORM_NAMES[p], status: 'live', handle: handle, audience: audience, audienceLabel: audLabel,
               totals: totals, viewsLabel: viewsLabel, views: clip(views), aud: clip(aud), recent: (recent || []).slice(0, 12), note: note || '' };
    };
    var plats = [];

    var c = s.youtube ? (yt || {})[s.youtube] : null;
    if (!s.youtube) plats.push(stub('youtube', 'No channel yet. Add its handle to this section in Code.gs.'));
    else if (!c || c.error) plats.push(stub('youtube', c ? c.error : 'Not loaded', 'error'));
    else {
      var an = c.analytics && c.analytics.rows && c.analytics.rows.length ? analyticsToSeries(c.analytics.rows, c.subs) : null;
      plats.push(live('youtube', c.handle, c.subs, 'subscribers',
        [{ label: 'Total views', value: c.views }, { label: 'Videos', value: c.videos }], 'Views',
        an ? an.views : diffSeries(past('youtube', 'views')), an ? an.aud : past('youtube', 'audience').concat([{ d: today, v: c.subs }]),
        c.recent, an ? '' : 'History builds up one day at a time' + (c.analytics && c.analytics.error ? ' (' + c.analytics.error + ')' : '')));
      snap('youtube', 'audience', c.subs);
      snap('youtube', 'views', c.views);
    }

    var g = (ig || {})[s.name.toLowerCase()];
    if (!g) plats.push(stub('instagram', 'Not connected. Add script property IG_TOKEN_' + s.name.replace(/ /g, '_') + ' (see SETUP.md).'));
    else if (g.error) plats.push(stub('instagram', g.error, 'error'));
    else {
      plats.push(live('instagram', g.handle, g.followers, 'followers', [{ label: 'Posts', value: g.posts }], 'Reach',
        g.reach || [], past('instagram', 'audience').concat([{ d: today, v: g.followers }]), g.recent));
      snap('instagram', 'audience', g.followers);
    }

    // TikTok (and Facebook where the section has facebook: true): numbers your AI posts as Sheet rows.
    ['tiktok'].concat(s.facebook ? ['facebook'] : []).forEach(function (pid) {
      var name = PLATFORM_NAMES[pid];
      var t = tiktokFromRows(rows, s.areas, pid);
      if (t.followers === null && t.views === null) {
        plats.push(stub(pid, 'Have your AI post "' + name + ' followers" and "' + name + ' views" (with a value) to the ' + s.areas[0] + ' area.'));
        return;
      }
      var totals = [];
      if (t.views !== null) totals.push({ label: 'Total views', value: t.views });
      if (t.likes !== null) totals.push({ label: 'Likes', value: t.likes });
      var tAud = past(pid, 'audience'), tViews = past(pid, 'views');
      if (t.followers !== null) tAud = tAud.concat([{ d: today, v: t.followers }]);
      if (t.views !== null) tViews = tViews.concat([{ d: today, v: t.views }]);
      plats.push(live(pid, '', t.followers, 'followers', totals, 'Views', diffSeries(dedupeDays(tViews)), tAud, [],
        'Numbers come from your AI or the Sheet'));
      snap(pid, 'audience', t.followers);
      snap(pid, 'views', t.views);
    });
    social[s.id] = { platforms: plats };
  });
  return { social: social, snaps: snaps };
}

function buildView(rows, events, now, social, extras) {
  extras = extras || {};
  var tasks = [], stats = [], apps = [], last = null, done = extras.done || {};
  rows.forEach(function (r) {
    if (!r.area || !r.item) return;
    var updated = toDate(r.updated) || (r.updated ? new Date(r.updated) : null);
    if (updated && !isNaN(updated) && (!last || updated > last.at)) last = { at: updated, source: String(r.source || '') };
    var status = String(r.status || '').trim().toLowerCase();
    if (status === 'done') return;
    var area = String(r.area).trim();
    if (r.value !== '' && r.value !== undefined && r.value !== null) {
      stats.push({ area: area, label: String(r.item).trim(), value: String(r.value), sub: String(r.note || '') });
      return;
    }
    var due = toDate(r.due);
    // Internship applications: "due" holds the date you applied; they're not to-dos.
    if (/^internships$/i.test(area) && appStage(status)) {
      apps.push({ title: String(r.item), sub: String(r.note || ''), stage: appStage(status), area: area, status: status,
        at: due ? +due : 0, dated: !!due });
      return;
    }
    var days = due ? daysUntil(due, now) : null;
    tasks.push({ area: area, title: String(r.item), status: status, days: days, at: updated && !isNaN(updated) ? +updated : 0,
      sub: [status, String(r.note || '')].filter(String).join(' · '),
      right: due ? dayLabel(days, due) : '', source: String(r.source || ''),
      tone: status === 'blocked' ? 'bad' : toneFor(days) });
  });
  var cal = buildCalendar(events, now, done);
  // Daily to-dos: show until checked off today; they also show in their own section's checklist.
  (extras.daily || []).forEach(function (x) {
    var key = 'd:' + x.area.toLowerCase() + '|' + x.item.toLowerCase();
    if (done[key]) return;
    tasks.push({ area: x.area, title: x.item, status: '', days: null, daily: true, key: key, at: 0,
      sub: 'every day', right: 'today', source: '', tone: 'warn' });
  });
  var rank = function (x) { return x.days === null || x.days === undefined ? 1e9 : x.days; };
  var byDays = function (a, b) { return rank(a) - rank(b); };
  var same = function (a, b) { return String(a).toLowerCase() === String(b).toLowerCase(); };
  var inAreas = function (areas) { return function (x) { return areas.some(function (a) { return same(a, x.area); }); }; };
  var urgent = function (x) { return (x.days !== null && x.days <= 2) || x.status === 'blocked' || x.status === 'needs reply'; };
  // Numbers shown elsewhere, not as stat tiles: TikTok (platform card) and betting cash (betting page).
  var special = function (x) { return /^(tiktok|facebook)\b/i.test(x.label) || /^(balance|withdrawn|deposited)$/i.test(x.label); };

  var areasOf = function (d) { return d.kind === 'clubs' ? d.areas.concat(CLUBS.map(function (c) { return c.name; })) : d.areas; };
  var known = [];
  SECTIONS.forEach(function (d) { known = known.concat(areasOf(d)); });
  var orphan = function (x) { return !inAreas(known)(x); };   // area matches no section -> Miscellaneous
  var nextClass = cal.schedule.filter(function (x) { return x.cat === 'school' && x.state !== 'past'; })[0];

  var sections = SECTIONS.map(function (d) {
    var mine = function (x) { return inAreas(areasOf(d))(x) || (d.kind === 'misc' && orphan(x)); };
    var list = tasks.filter(mine).sort(byDays);
    var s = { id: d.id, name: d.name, icon: d.icon, color: d.color, kind: d.kind, rows: list,
              links: (extras.links || []).filter(function (l) { return mine(l) && !(d.kind === 'clubs' && CLUBS.some(function (c) { return same(l.area, c.name); })); }),
              stats: stats.filter(function (x) { return mine(x) && !special(x); }),
              headline: { value: String(list.length), label: 'open items' },
              summary: list[0] ? list[0].title : 'nothing open', badge: list.length + ' open', tone: list.length ? 'ok' : 'idle' };
    var soon = list.filter(function (x) { return x.days !== null && x.days >= 0 && x.days <= 2; }).length;
    if (soon) { s.badge = soon + ' due soon'; s.tone = 'warn'; }
    if (list.some(function (x) { return x.days !== null && x.days < 0; })) { s.badge = 'overdue'; s.tone = 'bad'; }
    if (list.some(function (x) { return x.status === 'blocked'; })) { s.badge = 'blocked'; s.tone = 'bad'; }

    if (d.kind === 'school') {
      var classes = cal.schedule.filter(function (x) { return x.cat === 'school'; }).length;
      s.headline = { value: String(cal.assignments.length), label: 'due this week' };
      s.summary = classes + ' class' + (classes === 1 ? '' : 'es') + ' today' + (nextClass ? ' · next ' + nextClass.time : '');
      s.schedule = cal.schedule.filter(function (x) { return x.cat === 'school'; });
      s.assignments = cal.assignments;
      var byCourse = {};
      s.classes = [];
      var addClass = function (c) {
        if (!c || byCourse[c]) return;
        byCourse[c] = { course: c, color: cal.classColors[c] || '', name: '', next: null, assignments: [], meetings: [] };
        s.classes.push(byCourse[c]);
      };
      cal.week.forEach(function (w) {
        w.events.forEach(function (e) {
          if (e.cat !== 'school' || e.assign || !e.course) return;
          addClass(e.course);
          var k = byCourse[e.course];
          k.name = k.name || e.title.split(/\s[–-]\s/).slice(1).join(' - ');
          k.meetings.push({ title: e.time, sub: e.title, right: w.label, at: e.at, color: k.color });
          if (!k.next && e.at > +now) k.next = w.label + ' ' + e.time;
        });
      });
      cal.assignments.forEach(function (a) {
        if (!a.course) return;
        addClass(a.course);
        byCourse[a.course].color = byCourse[a.course].color || a.color;
        byCourse[a.course].assignments.push(a);
      });
      s.classes.sort(function (a, b) { return a.course < b.course ? -1 : 1; });
      if (cal.assignments.some(function (a) { return a.days === 0; }) && s.tone !== 'bad') { s.badge = 'due today'; s.tone = 'warn'; }
    } else if (d.kind === 'clubs') {
      s.clubs = CLUBS.map(function (c) {
        var cl = list.filter(function (x) { return same(x.area, c.name); });
        return { id: c.id, name: c.name, meetings: cal.club[c.id], rows: cl,
                 links: (extras.links || []).filter(function (l) { return same(l.area, c.name); }),
                 stats: s.stats.filter(function (x) { return same(x.area, c.name); }) };
      });
      s.general = list.filter(function (x) { return !CLUBS.some(function (c) { return same(x.area, c.name); }); });
      var weekMeetings = [];
      s.clubs.forEach(function (c) { c.meetings.forEach(function (m) { if (m.days < 7) weekMeetings.push({ m: m, club: c.name }); }); });
      weekMeetings.sort(function (a, b) { return a.m.at - b.m.at; });
      s.headline = { value: String(weekMeetings.length), label: 'meetings this week' };
      s.summary = weekMeetings.length ? 'next: ' + weekMeetings[0].club + ' ' + weekMeetings[0].m.right : 'no meetings this week';
    } else if (d.kind === 'brand') {
      var plats = ((social || {})[d.id] || { platforms: [] }).platforms;
      var liveP = plats.filter(function (p) { return p.status === 'live'; });
      s.platforms = plats;
      s.headline = { value: liveP.length ? String(liveP.reduce(function (n, p) { return n + (p.audience || 0); }, 0)) : '-', label: 'followers', compact: true };
      s.summary = plats.map(function (p) { return { youtube: 'YT', instagram: 'IG', tiktok: 'TT', facebook: 'FB' }[p.id] + ' ' +
        (p.status === 'live' && p.audience !== null ? p.audience : '-'); }).join(' · ');
      if (s.tone === 'idle' || s.tone === 'ok') { s.badge = liveP.length + '/' + plats.length + ' live'; s.tone = liveP.length ? 'ok' : 'idle'; }
    } else if (d.id === 'betting') {
      s.betting = bettingView(extras.betting || [], stats.filter(function (x) { return mine(x) && special(x); }));
      var b = s.betting, money = b.cashProfit !== null ? b.cashProfit : (b.days.length ? b.entryProfit : null);
      s.headline = { value: money === null ? '-' : (money >= 0 ? '+$' : '-$') + Math.abs(money).toFixed(2), label: 'profit' };
      s.summary = b.days.length ? b.entries + ' entries · last ' + b.days[b.days.length - 1].d.slice(5) : 'no entries yet';
      if (money !== null && s.tone !== 'bad' && s.tone !== 'warn') { s.badge = money >= 0 ? 'up' : 'down'; s.tone = money >= 0 ? 'ok' : 'bad'; }
    } else if (d.kind === 'internships') {
      var prog = extras.internships || { open: 0, list: [] };
      s.programs = prog;
      s.deadlines = cal.internDeadlines;
      s.apps = apps.sort(function (a, b) { return b.at - a.at; }); // newest applied first; undated last
      // Exploratory programs: long calendar programs (e.g. BCG Launch) + items with area "Exploratory Programs".
      var expl = function (x) { return same(x.area, 'Exploratory Programs'); };
      s.exploratory = cal.programs.concat(list.filter(expl));
      s.rows = list.filter(function (x) { return !expl(x); });
      s.headline = { value: String(s.apps.length), label: 'applied' };
      s.summary = cal.internDeadlines.length ? 'next: ' + cal.internDeadlines[0].title.replace(/^internships?\s*[—–-]\s*/i, '') + ' ' + cal.internDeadlines[0].right
        : (prog.list[0] ? prog.list[0].title : 'nothing open');
      if (cal.internDeadlines.some(function (x) { return x.days <= 2; }) && s.tone !== 'bad') { s.badge = 'deadline soon'; s.tone = 'warn'; }
      else if (s.tone === 'idle') { s.badge = prog.error ? 'error' : 'tracking'; s.tone = prog.error ? 'bad' : 'ok'; }
    } else if (d.kind === 'news') {
      var feeds = extras.news || [];
      var top = (feeds[0] && feeds[0].items[0]) || null;
      s.feeds = feeds;
      s.headline = { value: String(feeds.reduce(function (n, f) { return n + f.items.length; }, 0)), label: 'headlines' };
      s.summary = top ? top.title : 'no headlines';
      s.badge = 'live'; s.tone = 'ok';
    } else if (d.kind === 'misc') {
      s.events = cal.misc;
      s.headline = { value: String(cal.misc.length + list.length), label: 'this week' };
      s.summary = cal.misc[0] ? cal.misc[0].title + ' ' + cal.misc[0].right : s.summary;
    }
    return s;
  });

  var due = cal.assignments.filter(function (a) { return a.days <= 2; })
    .concat(tasks.filter(urgent).map(function (x) {
      return { title: x.title, sub: [x.area, x.sub].filter(String).join(' · '), right: x.right || x.status, tone: x.tone, days: x.days };
    }))
    .concat(cal.deadlines.filter(function (x) { return x.days <= 2; }))
    .sort(byDays).slice(0, 10);

  // Home "today" checklist: daily to-dos, Sheet items due today or overdue, assignments due today.
  var todayList = tasks.filter(function (x) { return x.daily || (x.days !== null && x.days <= 0); })
    .concat(cal.assignments.filter(function (a) { return a.days === 0; }).map(function (a) {
      return { title: a.title, sub: a.sub, right: a.right, tone: a.tone, color: a.color, key: a.key };
    }));

  return {
    today: isoDay(now),
    todayList: todayList,
    strip: {
      classesToday: cal.schedule.filter(function (x) { return x.cat === 'school'; }).length,
      nextClass: nextClass ? nextClass.title.split(/\s[–-]\s/)[0] + ' · ' + nextClass.time : 'none left',
      dueWeek: cal.assignments.length + tasks.filter(function (x) { return x.days !== null && x.days <= 7; }).length,
      dueToday: cal.assignments.filter(function (a) { return a.days === 0; }).length,
      attention: tasks.filter(function (x) { return x.status === 'blocked' || x.status === 'needs reply'; }).length,
      nextUp: cal.nextUp
    },
    schedule: cal.schedule,
    week: cal.week,
    due: due,
    sections: sections,
    lastUpdate: last ? { at: last.at.toISOString(), source: last.source } : null
  };
}

if (typeof module !== 'undefined') {
  module.exports = { buildView: buildView, buildCalendar: buildCalendar, categorize: categorize, assembleSocial: assembleSocial,
                     analyticsToSeries: analyticsToSeries, diffSeries: diffSeries, parseNum: parseNum, tiktokFromRows: tiktokFromRows,
                     shapeChannel: shapeChannel, shapeInstagram: shapeInstagram, shapeInternships: shapeInternships,
                     parseRss: parseRss, courseOf: courseOf, bettingView: bettingView, shapeCustomNews: shapeCustomNews, shapeLinks: shapeLinks, appStage: appStage, cleanUpdate: cleanUpdate, findRow: findRow,
                     toDate: toDate, isoDay: isoDay };
}
