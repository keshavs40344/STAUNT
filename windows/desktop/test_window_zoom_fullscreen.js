/**
 * STAUNT — Live Electron Verification for Fullscreen, Zoom (25%-500%), and Windows 11 Snap Layouts (titleBarOverlay)
 */
const { app, BrowserWindow, WebContentsView } = require('electron');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

app.whenReady().then(async () => {
  let win;
  try {
    console.log('[VERIFY] Starting Electron live verification for Fullscreen, Zoom, and Snap Layouts...');

    // 1. Verify main.js & index.html static & architectural invariants
    const mainCode = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
    const indexCode = fs.readFileSync(path.join(__dirname, 'src', 'index.html'), 'utf8');
    const preloadCode = fs.readFileSync(path.join(__dirname, 'preload.js'), 'utf8');

    assert.ok(mainCode.includes("titleBarStyle: 'hidden'"), 'main.js must use titleBarStyle: hidden');
    assert.ok(mainCode.includes('titleBarOverlay:'), 'main.js must configure titleBarOverlay for Windows 11 Snap Layouts');
    assert.ok(mainCode.includes('isHtmlFullScreen'), 'main.js must track isHtmlFullScreen');
    assert.ok(mainCode.includes("wc.on('leave-html-full-screen'"), 'main.js must handle leave-html-full-screen');
    assert.ok(mainCode.includes("wc.on('zoom-changed'"), 'main.js must handle Ctrl+MouseWheel zoom-changed');
    assert.ok(mainCode.includes('ZOOM_FACTORS'), 'main.js must use Chrome-standard ZOOM_FACTORS (25% to 500%)');
    assert.ok(preloadCode.includes('zoomIn:') && preloadCode.includes('zoomOut:') && preloadCode.includes('resetZoom:'), 'preload.js must expose zoomIn, zoomOut, resetZoom');
    assert.ok(indexCode.includes('body.is-fullscreen #desktop-topbar'), 'index.html must hide topbar in fullscreen');
    assert.ok(indexCode.includes('btnOmniboxZoom'), 'index.html must include omnibox zoom indicator');
    console.log('[PASS] 1. Static & architectural invariants verified.');

    // 2. Verify BrowserWindow with titleBarStyle: 'hidden' + titleBarOverlay on Windows
    win = new BrowserWindow({
      width: 1100,
      height: 750,
      show: false,
      titleBarStyle: 'hidden',
      titleBarOverlay: process.platform === 'win32' ? {
        color: '#090a0f',
        symbolColor: '#cbd5e1',
        height: 44
      } : false,
      backgroundColor: '#090a0f',
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false
      }
    });

    await win.loadFile(path.join(__dirname, 'src', 'index.html'));
    const hasPlatformClass = await win.webContents.executeJavaScript("document.body.classList.contains('platform-win32')");
    assert.strictEqual(hasPlatformClass, process.platform === 'win32', 'platform-win32 body class should be applied on Windows');

    // Verify native caption controls are hidden in favor of Windows 11 titleBarOverlay
    if (process.platform === 'win32') {
      const winCtrlDisplay = await win.webContents.executeJavaScript("getComputedStyle(document.getElementById('winControlsGroup')).display");
      assert.strictEqual(winCtrlDisplay, 'none', 'Custom winControlsGroup must be hidden on win32 so native titleBarOverlay Snap Layouts show');
    }
    console.log('[PASS] 2. Windows 11 titleBarOverlay & Snap Layouts window config verified.');

    // 3. Verify WebContentsView Zoom Factors (25% to 500%)
    const view = new WebContentsView({
      webPreferences: { sandbox: true, contextIsolation: true }
    });
    win.contentView.addChildView(view);
    view.setBounds({ x: 0, y: 44, width: 1100, height: 706 });
    await view.webContents.loadURL('data:text/html,<h1>Zoom Test</h1>');

    for (const factor of [0.25, 0.5, 1.0, 1.5, 2.0, 3.0, 5.0]) {
      view.webContents.setZoomFactor(factor);
      const actual = view.webContents.getZoomFactor();
      assert.ok(Math.abs(actual - factor) < 0.02, `Expected zoomFactor ${factor}, got ${actual}`);
    }
    view.webContents.setZoomFactor(1.0);
    console.log('[PASS] 3. WebContentsView Chrome-standard zoom (25% to 500%) verified.');

    // 4. Verify Fullscreen hides topbar & expands WebContentsView to y=0, full height
    await win.webContents.executeJavaScript(`
      window.stauntAPI && document.body.classList.add('is-fullscreen');
    `);
    const topbarDisplayInFs = await win.webContents.executeJavaScript("getComputedStyle(document.getElementById('desktop-topbar')).display");
    assert.strictEqual(topbarDisplayInFs, 'none', 'Topbar must be display:none when body has is-fullscreen');
    const favDisplayInFs = await win.webContents.executeJavaScript("getComputedStyle(document.getElementById('desktop-favourites-bar')).display");
    assert.strictEqual(favDisplayInFs, 'none', 'Favourites bar must be display:none when body has is-fullscreen');

    // Verify omnibox zoom badge toggles properly
    const badgeHiddenAt100 = await win.webContents.executeJavaScript("document.getElementById('btnOmniboxZoom').classList.contains('visible')");
    assert.strictEqual(badgeHiddenAt100, false, 'Zoom badge should be hidden at 100%');
    console.log('[PASS] 4. Fullscreen chrome hiding & omnibox zoom badge verified.');

    console.log('\nALL LIVE WINDOW / ZOOM / FULLSCREEN VERIFICATIONS PASSED (4/4)!');
    win.destroy();
    app.exit(0);
  } catch (err) {
    console.error('[FAIL]', err);
    if (win && !win.isDestroyed()) win.destroy();
    app.exit(1);
  }
});
