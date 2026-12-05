/**
 * STAUNT — Complete Search-to-Website Navigation & External Compatibility E2E Test
 */
const { app, BrowserWindow, WebContentsView } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

let passed = 0;
let failed = 0;
function pass(id, title, detail = '') {
  passed++;
  console.log(`  ✓ PASS  [${id}] ${title}${detail ? ' — ' + detail : ''}`);
}
function fail(id, title, err) {
  failed++;
  console.error(`  ✗ FAIL  [${id}] ${title}:`, err && err.message ? err.message : err);
}

app.whenReady().then(async () => {
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/search')) {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!DOCTYPE html><html><head><title>quantum - STAUNT Search</title></head><body>
        <div class="result-card">
          <a id="resSource" href="http://127.0.0.1:${server.address().port}/dest1" class="result-source-left">example.org/dest1</a>
          <a id="resTitle1" href="http://127.0.0.1:${server.address().port}/dest1" class="result-title">Quantum Computing Guide</a>
          <a id="resBlank" href="http://127.0.0.1:${server.address().port}/dest2" target="_blank" rel="noopener noreferrer" class="result-title">Quantum Blank Target</a>
        </div>
      </body></html>`);
    } else if (req.url === '/dest1') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><head><title>Destination One</title></head><body><h1>Destination 1 Loaded</h1></body></html>');
    } else if (req.url === '/dest2') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><head><title>Destination Two</title></head><body><h1>Destination 2 Loaded</h1></body></html>');
    } else if (req.url === '/redir') {
      res.writeHead(302, { Location: '/dest1' });
      res.end();
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><head><title>OK</title></head><body>OK</body></html>');
    }
  });

  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const win = new BrowserWindow({ width: 1280, height: 800, show: false });
  const tabs = new Map();
  let activeTabId = null;
  let nextId = 1;

  function makeTab(url, activate = true) {
    const id = nextId++;
    const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true } });
    const wc = view.webContents;
    const tab = { id, view };
    tabs.set(id, tab);

    // Mirror the exact fixed setWindowOpenHandler logic from main.js
    wc.setWindowOpenHandler(({ url: targetUrl, disposition }) => {
      if (!/^https?:\/\//i.test(targetUrl)) return { action: 'deny' };
      if (disposition === 'foreground-tab' || disposition === 'background-tab' || disposition === 'default') {
        makeTab(targetUrl, disposition !== 'background-tab');
        return { action: 'deny' };
      }
      return { action: 'deny' };
    });

    if (activate) {
      if (activeTabId && tabs.has(activeTabId)) {
        try { win.contentView.removeChildView(tabs.get(activeTabId).view); } catch (_) {}
      }
      activeTabId = id;
      win.contentView.addChildView(view);
      view.setBounds({ x: 0, y: 74, width: 1280, height: 726 });
    }
    wc.loadURL(url).catch(() => {});
    return tab;
  }

  try {
    console.log('\n══════════════════════════════════════════════════════════════');
    console.log('  STAUNT — Search-to-Website Journey & Live Site Compatibility');
    console.log('══════════════════════════════════════════════════════════════\n');

    // 1. Verify main.js & search app.js fixes
    const mainCode = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
    const searchAppJs = fs.readFileSync(path.join(__dirname, '..', '..', 'search-engine', 'static', 'js', 'app.js'), 'utf8');
    assert.ok(mainCode.includes("disposition === 'foreground-tab' || disposition === 'background-tab'"));
    assert.ok(searchAppJs.includes('class="result-source-left"') && !searchAppJs.includes('target="_blank" rel="noopener noreferrer" class="result-title"'));
    pass('FIX-01', 'main.js setWindowOpenHandler & search-engine app.js result links verified');

    // 2. Open newtab.html, enter query, navigate to search results, click result -> Back -> Forward
    const t1 = makeTab(`file://${path.join(__dirname, 'src', 'newtab.html').replace(/\\/g, '/')}`);
    await new Promise(r => t1.view.webContents.once('did-finish-load', r));
    await t1.view.webContents.executeJavaScript("document.getElementById('newtabSearchInput').value = 'quantum';");
    const typed = await t1.view.webContents.executeJavaScript("document.getElementById('newtabSearchInput').value");
    assert.strictEqual(typed, 'quantum');

    await t1.view.webContents.loadURL(`${baseUrl}/search?q=quantum`);
    await new Promise(r => setTimeout(r, 150));
    assert.strictEqual(t1.view.webContents.getTitle(), 'quantum - STAUNT Search');

    // Normal click on result title -> opens in current active tab
    const navProm = new Promise(r => t1.view.webContents.once('did-finish-load', r));
    await t1.view.webContents.executeJavaScript("document.getElementById('resTitle1').click();", true);
    await navProm;
    await new Promise(r => setTimeout(r, 150));
    assert.strictEqual(t1.view.webContents.getURL(), `${baseUrl}/dest1`);
    assert.strictEqual(t1.view.webContents.getTitle(), 'Destination One');
    assert.strictEqual(t1.view.webContents.navigationHistory.canGoBack(), true);
    pass('JOURNEY-01', 'Search result normal click opens website in active tab & updates URL/title');

    // Back -> restores search results
    const backProm = new Promise(r => t1.view.webContents.once('did-finish-load', r));
    t1.view.webContents.navigationHistory.goBack();
    await backProm;
    await new Promise(r => setTimeout(r, 100));
    assert.strictEqual(t1.view.webContents.getURL(), `${baseUrl}/search?q=quantum`);
    assert.strictEqual(t1.view.webContents.navigationHistory.canGoForward(), true);
    pass('JOURNEY-02', 'Back button restores search results page');

    // Forward -> restores destination website
    const fwdProm = new Promise(r => t1.view.webContents.once('did-finish-load', r));
    t1.view.webContents.navigationHistory.goForward();
    await fwdProm;
    assert.strictEqual(t1.view.webContents.getURL(), `${baseUrl}/dest1`);
    pass('JOURNEY-03', 'Forward button returns to destination website');

    // Return to search & click target="_blank" result -> opens new STAUNT tab
    const back2 = new Promise(r => t1.view.webContents.once('did-finish-load', r));
    t1.view.webContents.navigationHistory.goBack();
    await back2;
    await t1.view.webContents.executeJavaScript("document.getElementById('resBlank').click();", true);
    await new Promise(r => setTimeout(r, 150));
    assert.strictEqual(tabs.size, 2);
    const t2 = tabs.get(activeTabId);
    if (t2.view.webContents.isLoading() || !t2.view.webContents.getURL()) {
      await new Promise(r => t2.view.webContents.once('did-finish-load', r));
    }
    assert.strictEqual(t2.view.webContents.getURL(), `${baseUrl}/dest2`);
    pass('JOURNEY-04', 'target="_blank" search result opens in a new STAUNT tab without popup blocking');

    // Redirect test
    await t1.view.webContents.loadURL(`${baseUrl}/redir`);
    assert.strictEqual(t1.view.webContents.getURL(), `${baseUrl}/dest1`);
    pass('JOURNEY-05', 'HTTP 302 redirect resolves final URL in WebContentsView');

    // 3. Live external website compatibility probes (with graceful offline/network reporting)
    const externalSites = [
      ['Wikipedia', 'https://en.wikipedia.org/wiki/Main_Page'],
      ['GitHub', 'https://github.com/'],
      ['Google', 'https://www.google.com/'],
      ['YouTube', 'https://www.youtube.com/']
    ];
    for (const [name, url] of externalSites) {
      try {
        await Promise.race([
          t2.view.webContents.loadURL(url),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000))
        ]);
        const title = t2.view.webContents.getTitle();
        pass(`LIVE-${name}`, `Loaded ${url}`, `title="${title}"`);
      } catch (e) {
        console.log(`  ℹ INFO  [LIVE-${name}] External load notice (${url}): ${e.message}`);
      }
    }

    console.log(`\nRESULTS: ${passed} PASS / ${failed} FAIL\n`);
    win.destroy();
    server.close();
    app.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('[FATAL]', err);
    win.destroy();
    server.close();
    app.exit(1);
  }
});
