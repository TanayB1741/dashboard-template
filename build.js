// Run: node build.js   -> site/ (the home-screen app version; reads data from the Apps Script web app)
const fs = require('fs');
const html = fs.readFileSync('Index.html', 'utf8');
if (!html.includes('<?!= urlKey ?>') || !html.includes('<head>')) throw new Error('Index.html markers missing');
// Icons inlined as data URLs so the site is text-only (the GitHub connector can't upload binary files).
const icon = n => 'data:image/png;base64,' + fs.readFileSync('site/icon-' + n + '.png').toString('base64');
const meta = [
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
  '<meta name="apple-mobile-web-app-title" content="Dashboard">',
  '<link rel="apple-touch-icon" href="' + icon(180) + '">',
  '<link rel="icon" href="' + icon(180) + '">',
  '<link rel="manifest" href="manifest.json">',
  '<title>Dashboard</title>'
].join('\n');
fs.mkdirSync('site', { recursive: true });
fs.writeFileSync('site/index.html', html.replace('<head>', '<head>\n' + meta)
  .replace('<?!= urlKey ?>', "new URLSearchParams(location.search).get('k')")
  // room under the iPhone status bar
  .replace('</style>', '  main { padding-top: calc(22px + env(safe-area-inset-top)); }\n</style>'));
fs.writeFileSync('site/manifest.json', JSON.stringify({
  name: 'Dashboard', short_name: 'Dashboard', start_url: './', display: 'standalone',
  background_color: '#0a0d12', theme_color: '#0a0d12',
  icons: [{ src: icon(180), sizes: '180x180', type: 'image/png' }, { src: icon(512), sizes: '512x512', type: 'image/png' }]
}, null, 1));
console.log('built site/');
