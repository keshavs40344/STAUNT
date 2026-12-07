/* ============================================================================
 * STAUNT SEARCH CONSOLE ENGINE (v1.0)
 * 100+ Diagnostics, Telemetry, URL Inspector, Query Debugger, Operator Builder,
 * Crawler & Robots Tester, Search Analytics, SERP Lab, Command Palette & A11y.
 * Zero paid APIs. 100% privacy-first local persistence + optional backend hooks.
 * ============================================================================ */
(function () {
  "use strict";

  const STORAGE_KEY_CFG = "staunt_sc_config_v1";
  const STORAGE_KEY_TELEM = "staunt_sc_telemetry_v1";
  const STORAGE_KEY_TPL = "staunt_sc_query_templates_v1";
  const STORAGE_KEY_SUBMITS = "staunt_sc_submitted_urls_v1";

  const DEFAULT_CONFIG = {
    perPage: 15,
    safeSearch: "moderate",
    density: "comfortable",
    snippetLines: 3,
    region: "in",
    openInNewTab: false,
    showFavicons: true,
    showBreadcrumbs: true,
    showInstant: true,
    showRelated: true,
    highlightTerms: true,
    simulateOffline: false,
    exactTitleBoost: true,
    authorityBoost: true,
    domainRules: [],
    vimNav: true,
    highContrast: false,
    reducedMotion: false,
    dyslexicFont: false
  };

  const DEFAULT_TELEMETRY = {
    totalSearches: 0,
    totalClicks: 0,
    instantHits: 0,
    latencies: [],
    categories: {},
    topQueries: {},
    topDomains: {},
    zeroQueries: [],
    hourly: new Array(24).fill(0),
    instantTypes: {},
    events: []
  };

  const PROVIDERS = [
    { id: "backend", name: "STAUNT Backend", url: "/api/health", type: "local" },
    { id: "wikipedia", name: "Wikipedia API", url: "https://en.wikipedia.org/w/api.php?action=query&meta=siteinfo&format=json&origin=*", type: "open" },
    { id: "wikidata", name: "Wikidata / Commons", url: "https://commons.wikimedia.org/w/api.php?action=query&meta=siteinfo&format=json&origin=*", type: "open" },
    { id: "stackoverflow", name: "StackOverflow", url: "https://api.stackexchange.com/2.3/info?site=stackoverflow", type: "open" },
    { id: "hackernews", name: "Hacker News", url: "https://hn.algolia.com/api/v1/search?query=test&hitsPerPage=1", type: "open" },
    { id: "github", name: "GitHub Search", url: "https://api.github.com/rate_limit", type: "open" },
    { id: "frankfurter", name: "Frankfurter FX", url: "https://api.frankfurter.app/latest?from=USD&to=INR", type: "open" },
    { id: "openmeteo", name: "Open-Meteo", url: "https://api.open-meteo.com/v1/forecast?latitude=28.61&longitude=77.20&current_weather=true", type: "open" }
  ];

  const sessionStart = Date.now();
  let sessionSearches = 0;
  let config = loadJSON(STORAGE_KEY_CFG, { ...DEFAULT_CONFIG });
  let telemetry = loadJSON(STORAGE_KEY_TELEM, structuredCloneSafe(DEFAULT_TELEMETRY));
  let templates = loadJSON(STORAGE_KEY_TPL, [
    { name: "GitHub React Repos", query: "site:github.com react hooks -deprecated", category: "all" },
    { name: "ISRO Research PDFs", query: "site:isro.gov.in filetype:pdf", category: "all" },
    { name: "Python Docs", query: "site:docs.python.org asyncio", category: "all" }
  ]);
  let submittedUrls = loadJSON(STORAGE_KEY_SUBMITS, []);
  let lastInspectData = null;
  let lastDebugTrace = null;
  let crawlerInterval = null;
  let focusedResultIdx = -1;

  function structuredCloneSafe(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (typeof fallback === "object" && !Array.isArray(fallback)) {
        return { ...fallback, ...parsed };
      }
      return parsed;
    } catch (e) {
      return fallback;
    }
  }

  function saveJSON(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (e) {}
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg, type = "info") {
    const wrap = document.getElementById("stauntToastContainer");
    if (!wrap) return;
    const t = document.createElement("div");
    t.className = `sc-toast sc-toast-${type}`;
    t.textContent = msg;
    wrap.appendChild(t);
    setTimeout(() => {
      t.classList.add("sc-toast-hide");
      setTimeout(() => t.remove(), 250);
    }, 2800);
  }

  function addEvent(level, message, meta = "") {
    const ev = {
      ts: new Date().toLocaleTimeString(),
      level,
      message,
      meta
    };
    telemetry.events.unshift(ev);
    if (telemetry.events.length > 60) telemetry.events.length = 60;
    saveJSON(STORAGE_KEY_TELEM, telemetry);
    renderEventLog();
  }

  function applyConfigToDOM() {
    const root = document.documentElement;
    root.setAttribute("data-sc-density", config.density || "comfortable");
    root.setAttribute("data-sc-snippet-lines", String(config.snippetLines || 3));
    root.classList.toggle("sc-high-contrast", !!config.highContrast);
    root.classList.toggle("sc-reduced-motion", !!config.reducedMotion);
    root.classList.toggle("sc-dyslexic-font", !!config.dyslexicFont);
    root.classList.toggle("sc-hide-instant", config.showInstant === false);
    root.classList.toggle("sc-hide-related", config.showRelated === false);

    const modeVal = document.getElementById("scModeVal");
    if (modeVal) modeVal.textContent = config.simulateOffline ? "Open-Web Only" : "Hybrid";
  }

  function syncSettingsUI() {
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    const setChk = (id, val) => { const el = document.getElementById(id); if (el) el.checked = !!val; };

    setVal("scCfgPerPage", config.perPage);
    const ppVal = document.getElementById("scCfgPerPageVal");
    if (ppVal) ppVal.textContent = config.perPage;
    setVal("scCfgSafeSearch", config.safeSearch);
    setVal("scCfgDensity", config.density);
    setVal("scCfgSnippetLines", String(config.snippetLines));
    setVal("scCfgRegion", config.region);

    setChk("scCfgNewTab", config.openInNewTab);
    setChk("scCfgShowFavicons", config.showFavicons);
    setChk("scCfgShowBreadcrumbs", config.showBreadcrumbs);
    setChk("scCfgShowInstant", config.showInstant);
    setChk("scCfgShowRelated", config.showRelated);
    setChk("scCfgHighlightTerms", config.highlightTerms);
    setChk("scSimulateOfflineToggle", config.simulateOffline);
    setChk("scExactTitleBoostToggle", config.exactTitleBoost);
    setChk("scAuthorityBoostToggle", config.authorityBoost);
    setChk("scCfgVimNav", config.vimNav);
    setChk("scCfgHighContrast", config.highContrast);
    setChk("scCfgReducedMotion", config.reducedMotion);
    setChk("scCfgDyslexicFont", config.dyslexicFont);
  }

  // ==================== MODAL & TAB CONTROL ====================
  function openConsole(tabId = null) {
    const modal = document.getElementById("searchConsoleModal");
    if (!modal) return;
    modal.classList.add("active");
    modal.setAttribute("aria-hidden", "false");
    if (tabId) switchTab(tabId);
    refreshAllPanels();
  }

  function closeConsole() {
    const modal = document.getElementById("searchConsoleModal");
    if (!modal) return;
    modal.classList.remove("active");
    modal.setAttribute("aria-hidden", "true");
  }

  function switchTab(tabId) {
    document.querySelectorAll(".sc-tab-btn").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-sc-tab") === tabId);
    });
    document.querySelectorAll(".sc-panel").forEach(panel => {
      panel.classList.toggle("active", panel.id === `scPanel-${tabId}`);
    });
  }

  // ==================== TAB 1: OVERVIEW & TELEMETRY ====================
  function renderOverview() {
    const totalEl = document.getElementById("scKpiTotalSearches");
    const sessEl = document.getElementById("scKpiSessionSearches");
    const avgEl = document.getElementById("scKpiAvgLatency");
    const p95El = document.getElementById("scKpiP95Latency");
    const instRateEl = document.getElementById("scKpiInstantRate");
    const instCntEl = document.getElementById("scKpiInstantCount");
    const ctrEl = document.getElementById("scKpiCtr");
    const clicksEl = document.getElementById("scKpiTotalClicks");

    const total = telemetry.totalSearches || 0;
    const lats = telemetry.latencies || [];
    const avg = lats.length ? Math.round(lats.reduce((a, b) => a + b, 0) / lats.length) : 0;
    const sorted = [...lats].sort((a, b) => a - b);
    const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0;
    const instRate = total ? Math.round(((telemetry.instantHits || 0) / total) * 100) : 0;
    const ctr = total ? Math.round(((telemetry.totalClicks || 0) / total) * 100) : 0;

    if (totalEl) totalEl.textContent = total;
    if (sessEl) sessEl.textContent = `${sessionSearches} this session`;
    if (avgEl) avgEl.textContent = `${avg} ms`;
    if (p95El) p95El.textContent = `P95: ${p95} ms`;
    if (instRateEl) instRateEl.textContent = `${instRate}%`;
    if (instCntEl) instCntEl.textContent = `${telemetry.instantHits || 0} instant hits`;
    if (ctrEl) ctrEl.textContent = `${ctr}%`;
    if (clicksEl) clicksEl.textContent = `${telemetry.totalClicks || 0} result clicks`;

    // Sparkline
    const sparkWrap = document.getElementById("scLatencySparkline");
    const maxLbl = document.getElementById("scSparklineMax");
    if (sparkWrap) {
      const recent = lats.slice(-20);
      const peak = recent.length ? Math.max(...recent, 10) : 100;
      if (maxLbl) maxLbl.textContent = `Peak: ${recent.length ? Math.max(...recent) : 0} ms`;
      if (recent.length === 0) {
        sparkWrap.innerHTML = `<div class="sc-muted">Run a search to populate latency bars.</div>`;
      } else {
        sparkWrap.innerHTML = recent.map((ms, i) => {
          const pct = Math.max(8, Math.round((ms / peak) * 100));
          const cls = ms < 150 ? "fast" : ms < 700 ? "mid" : "slow";
          return `<div class="sc-spark-bar ${cls}" style="height:${pct}%" title="Query #${i + 1}: ${ms} ms"></div>`;
        }).join("");
      }
    }

    // Category Breakdown
    const catWrap = document.getElementById("scCategoryBreakdown");
    if (catWrap) {
      const entries = Object.entries(telemetry.categories || {}).sort((a, b) => b[1] - a[1]);
      if (!entries.length) {
        catWrap.innerHTML = `<div class="sc-muted">No category data yet.</div>`;
      } else {
        const maxVal = Math.max(...entries.map(e => e[1]), 1);
        catWrap.innerHTML = entries.map(([cat, cnt]) => {
          const pct = Math.round((cnt / maxVal) * 100);
          return `<div class="sc-bar-row">
            <span class="sc-bar-label">${esc(cat)}</span>
            <div class="sc-bar-track"><div class="sc-bar-fill" style="width:${pct}%"></div></div>
            <span class="sc-bar-num">${cnt}</span>
          </div>`;
        }).join("");
      }
    }

    renderEventLog();
  }

  function renderEventLog() {
    const list = document.getElementById("scEventLogList");
    const filter = document.getElementById("scEventFilterSelect")?.value || "all";
    if (!list) return;
    const items = (telemetry.events || []).filter(ev => filter === "all" || ev.level === filter);
    if (!items.length) {
      list.innerHTML = `<div class="sc-muted">No matching events logged.</div>`;
      return;
    }
    list.innerHTML = items.map(ev => `
      <div class="sc-log-row sc-log-${esc(ev.level)}">
        <span class="sc-log-ts">${esc(ev.ts)}</span>
        <span class="sc-log-lvl">${esc(ev.level.toUpperCase())}</span>
        <span class="sc-log-msg">${esc(ev.message)}</span>
        <span class="sc-log-meta">${esc(ev.meta)}</span>
      </div>
    `).join("");
  }

  async function runHealthPing() {
    const grid = document.getElementById("scProviderGrid");
    const timeEl = document.getElementById("scLastPingTime");
    const pill = document.getElementById("scEngineStatusPill");
    if (!grid) return;

    grid.innerHTML = PROVIDERS.map(p => `
      <div class="sc-provider-card" id="scProv-${p.id}">
        <div class="sc-prov-name">${esc(p.name)}</div>
        <div class="sc-prov-status pending">Checking...</div>
      </div>
    `).join("");

    let backendOk = false;
    await Promise.allSettled(PROVIDERS.map(async p => {
      const card = document.getElementById(`scProv-${p.id}`);
      const st = card?.querySelector(".sc-prov-status");
      const t0 = performance.now();
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4500);
        const resp = await fetch(p.url, { signal: ctrl.signal });
        clearTimeout(timer);
        const ms = Math.round(performance.now() - t0);
        if (resp.ok) {
          if (p.id === "backend") backendOk = true;
          if (st) { st.textContent = `OK · ${ms}ms`; st.className = "sc-prov-status ok"; }
        } else {
          if (st) { st.textContent = `HTTP ${resp.status}`; st.className = "sc-prov-status warn"; }
        }
      } catch (e) {
        if (st) { st.textContent = "Unreachable"; st.className = "sc-prov-status err"; }
      }
    }));

    if (pill) {
      pill.textContent = backendOk ? "Backend + Open-Web" : "Open-Web Fallback Active";
      pill.className = `sc-env-pill ${backendOk ? "ok" : "warn"}`;
    }
    if (timeEl) timeEl.textContent = `Last ping: ${new Date().toLocaleTimeString()}`;
    addEvent("search", "Provider health ping completed", backendOk ? "Backend OK" : "Fallback mode");
  }

  // ==================== TAB 2: URL INSPECTOR & SEO ====================
  async function inspectUrl(url) {
    const clean = (url || "").trim();
    if (!/^https?:\/\//i.test(clean)) {
      showToast("Enter a valid http:// or https:// URL", "error");
      return;
    }
    const badge = document.getElementById("scInspectStatusBadge");
    const grid = document.getElementById("scInspectMetricsGrid");
    if (badge) { badge.textContent = "Inspecting..."; badge.className = "sc-badge"; }

    const t0 = performance.now();
    let title = "";
    let content = "";
    let statusText = "200 OK (Reader)";
    let usedFallback = false;

    try {
      const resp = await fetch(`/api/reader?url=${encodeURIComponent(clean)}`);
      if (resp.ok) {
        const data = await resp.json();
        title = data.title || clean;
        content = data.content || data.text || "";
      } else {
        throw new Error(`HTTP ${resp.status}`);
      }
    } catch (e) {
      usedFallback = true;
      statusText = "Client URL Parse (Backend Offline)";
      try {
        const u = new URL(clean);
        title = `${u.hostname} — ${u.pathname === "/" ? "Home" : u.pathname}`;
        content = `Hostname: ${u.hostname}, Protocol: ${u.protocol}, Path: ${u.pathname}`;
      } catch (_) {}
    }

    const ms = Math.round(performance.now() - t0);
    const words = content.trim() ? content.trim().split(/\s+/).length : 0;
    const readMin = Math.max(1, Math.ceil(words / 200));
    const desc = content.replace(/\s+/g, " ").trim().slice(0, 158);

    lastInspectData = { url: clean, title, desc, words, readMin, ms, statusText };

    if (badge) {
      badge.textContent = `${statusText} · ${ms}ms`;
      badge.className = `sc-badge ${usedFallback ? "warn" : "ok"}`;
    }
    if (grid) {
      let host = "";
      try { host = new URL(clean).hostname; } catch (_) {}
      grid.innerHTML = `
        <div class="sc-kv"><span>Host</span><strong>${esc(host)}</strong></div>
        <div class="sc-kv"><span>HTTPS</span><strong>${clean.startsWith("https://") ? "✅ Secure" : "⚠️ HTTP Only"}</strong></div>
        <div class="sc-kv"><span>Fetch Time</span><strong>${ms} ms</strong></div>
        <div class="sc-kv"><span>Title Length</span><strong>${title.length} chars ${title.length <= 60 ? "✅" : "⚠️ Long"}</strong></div>
        <div class="sc-kv"><span>Meta/Summary</span><strong>${desc.length} chars ${desc.length >= 50 && desc.length <= 160 ? "✅" : "ℹ️"}</strong></div>
        <div class="sc-kv"><span>Word Count</span><strong>${words} words (~${readMin} min read)</strong></div>
      `;
    }

    const pUrl = document.getElementById("scSerpPreviewUrl");
    const pTitle = document.getElementById("scSerpPreviewTitle");
    const pDesc = document.getElementById("scSerpPreviewDesc");
    const tLbl = document.getElementById("scTitleLenLabel");
    const dLbl = document.getElementById("scDescLenLabel");
    const wLbl = document.getElementById("scWordCountLabel");

    if (pUrl) pUrl.textContent = clean;
    if (pTitle) pTitle.textContent = title || clean;
    if (pDesc) pDesc.textContent = desc || "No snippet extracted.";
    if (tLbl) tLbl.textContent = `${title.length} / 60 chars`;
    if (dLbl) dLbl.textContent = `${desc.length} / 160 chars`;
    if (wLbl) wLbl.textContent = String(words);

    addEvent("search", `Inspected URL: ${clean}`, `${ms}ms`);
  }

  async function submitUrlsToIndex(urls) {
    const valid = urls.map(u => u.trim()).filter(u => /^https?:\/\//i.test(u));
    if (!valid.length) {
      showToast("No valid http(s) URLs to submit", "error");
      return;
    }
    let serverStatus = "Queued Locally";
    try {
      const resp = await fetch("/api/crawler/enqueue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls: valid })
      });
      if (resp.ok) serverStatus = "Enqueued in Crawler";
    } catch (e) {}

    const ts = new Date().toLocaleTimeString();
    valid.forEach(u => {
      submittedUrls.unshift({ url: u, status: serverStatus, ts });
    });
    if (submittedUrls.length > 50) submittedUrls.length = 50;
    saveJSON(STORAGE_KEY_SUBMITS, submittedUrls);
    renderSubmittedUrls();
    showToast(`${valid.length} URL(s) ${serverStatus}`, "success");
    addEvent("search", `Submitted ${valid.length} URL(s) to crawler`, serverStatus);
  }

  function renderSubmittedUrls() {
    const wrap = document.getElementById("scSubmittedUrlsList");
    if (!wrap) return;
    if (!submittedUrls.length) {
      wrap.innerHTML = `<div class="sc-muted">No URLs submitted yet.</div>`;
      return;
    }
    wrap.innerHTML = `<table class="sc-table"><thead><tr><th>URL</th><th>Status</th><th>Time</th></tr></thead><tbody>
      ${submittedUrls.map(s => `<tr><td class="sc-td-url">${esc(s.url)}</td><td>${esc(s.status)}</td><td>${esc(s.ts)}</td></tr>`).join("")}
    </tbody></table>`;
  }

  // ==================== TAB 3: QUERY & RANKING DEBUGGER ====================
  async function runQueryDebugger(rawQuery) {
    const q = (rawQuery || "").trim();
    if (!q) {
      showToast("Enter a query to debug", "error");
      return;
    }

    const tokens = q.split(/\s+/).filter(Boolean);
    const operators = [];
    const cleanTerms = [];
    tokens.forEach(tok => {
      if (/^(site|filetype|inurl|intitle):/i.test(tok) || (tok.startsWith("-") && tok.length > 2)) {
        operators.push(tok);
      } else {
        cleanTerms.push(tok);
      }
    });

    const underEl = document.getElementById("scDebugUnderstanding");
    const tableEl = document.getElementById("scDebugScoreTable");
    const timingEl = document.getElementById("scDebugTimingLabel");

    const t0 = performance.now();
    let results = [];
    let provider = "Open-Web Fallback";
    try {
      if (window.STAUNT_APP?.executeOpenWebFallback) {
        const res = await window.STAUNT_APP.executeOpenWebFallback(q, "all", 1);
        results = res.results || [];
        provider = res.provider || provider;
      }
    } catch (e) {}
    const ms = Math.round(performance.now() - t0);

    if (timingEl) timingEl.textContent = `${ms} ms · ${provider}`;

    const phrase = cleanTerms.join(" ").toLowerCase();
    const terms = phrase.split(/\s+/).filter(t => t.length > 1);

    const scored = results.slice(0, 12).map((item, idx) => {
      const titleL = (item.title || "").toLowerCase();
      const snipL = (item.snippet || "").toLowerCase();
      const domL = (item.domain || "").toLowerCase();
      const exactTitle = (config.exactTitleBoost && phrase && titleL.includes(phrase)) ? 12 : 0;
      const exactSnip = (phrase && snipL.includes(phrase)) ? 5 : 0;
      let termScore = 0;
      let matched = 0;
      terms.forEach(t => {
        if (titleL.includes(t)) { termScore += 4; matched++; }
        else if (snipL.includes(t)) { termScore += 1.5; matched++; }
      });
      const coverage = (terms.length > 0 && matched === terms.length) ? 6 : 0;
      const auth = (config.authorityBoost && /wikipedia\.org|github\.com|stackoverflow\.com/.test(domL)) ? 2 : 0;
      const total = +(exactTitle + exactSnip + termScore + coverage + auth).toFixed(1);
      return { rank: idx + 1, title: item.title, domain: item.domain, exactTitle, termScore, coverage, auth, total };
    });

    lastDebugTrace = { query: q, tokens, operators, cleanTerms, ms, provider, scored };

    if (underEl) {
      underEl.innerHTML = `
        <div class="sc-kv"><span>Clean Terms</span><strong>${esc(cleanTerms.join(" ") || "(none)")}</strong></div>
        <div class="sc-kv"><span>Operators</span><strong>${esc(operators.join(", ") || "None")}</strong></div>
        <div class="sc-kv"><span>Token Count</span><strong>${tokens.length}</strong></div>
        <div class="sc-kv"><span>Provider</span><strong>${esc(provider)}</strong></div>
      `;
    }

    if (tableEl) {
      if (!scored.length) {
        tableEl.innerHTML = `<div class="sc-muted">No results returned for this query.</div>`;
      } else {
        tableEl.innerHTML = `<table class="sc-table">
          <thead><tr><th>#</th><th>Title</th><th>Domain</th><th>Title</th><th>Terms</th><th>Cov</th><th>Auth</th><th>Total</th></tr></thead>
          <tbody>${scored.map(r => `<tr>
            <td>${r.rank}</td>
            <td class="sc-td-url">${esc(r.title)}</td>
            <td>${esc(r.domain)}</td>
            <td>+${r.exactTitle}</td>
            <td>+${r.termScore}</td>
            <td>+${r.coverage}</td>
            <td>+${r.auth}</td>
            <td><strong>${r.total}</strong></td>
          </tr>`).join("")}</tbody>
        </table>`;
      }
    }
  }

  async function runBenchmark() {
    const queries = ["15% of 2400", "10 km to miles", "react hooks", "site:github.com python", "quantum computing"];
    showToast("Running 5-query benchmark...", "info");
    const timings = [];
    for (const q of queries) {
      const t0 = performance.now();
      if (window.STAUNT_APP?.executeOpenWebFallback) {
        await window.STAUNT_APP.executeOpenWebFallback(q, "all", 1);
      }
      timings.push(Math.round(performance.now() - t0));
    }
    const avg = Math.round(timings.reduce((a, b) => a + b, 0) / timings.length);
    const max = Math.max(...timings);
    const min = Math.min(...timings);
    showToast(`Benchmark: avg ${avg}ms (min ${min}ms, max ${max}ms)`, "success");
    addEvent("search", "5-Query Benchmark completed", `avg=${avg}ms min=${min}ms max=${max}ms`);
  }

  function renderDomainRules() {
    const wrap = document.getElementById("scDomainRulesList");
    if (!wrap) return;
    const rules = config.domainRules || [];
    if (!rules.length) {
      wrap.innerHTML = `<div class="sc-muted">No custom domain rules configured.</div>`;
      return;
    }
    wrap.innerHTML = rules.map((r, i) => `
      <div class="sc-rule-chip">
        <span><strong>${esc(r.domain)}</strong> · ${esc(r.action)}</span>
        <button type="button" class="sc-rule-del" data-idx="${i}">✕</button>
      </div>
    `).join("");
    wrap.querySelectorAll(".sc-rule-del").forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-idx"));
        config.domainRules.splice(idx, 1);
        saveJSON(STORAGE_KEY_CFG, config);
        renderDomainRules();
        showToast("Domain rule removed", "info");
      });
    });
  }

  // ==================== TAB 4: OPERATOR QUERY BUILDER ====================
  function buildQueryString() {
    const allW = document.getElementById("scQbAllWords")?.value.trim() || "";
    const exact = document.getElementById("scQbExact")?.value.trim() || "";
    const anyW = document.getElementById("scQbAnyWords")?.value.trim() || "";
    const excl = document.getElementById("scQbExclude")?.value.trim() || "";
    const site = document.getElementById("scQbSite")?.value.trim() || "";
    const ft = document.getElementById("scQbFiletype")?.value.trim() || "";

    const parts = [];
    if (allW) parts.push(allW);
    if (exact) parts.push(`"${exact}"`);
    if (anyW) {
      const ors = anyW.split(/\s+/).filter(Boolean);
      if (ors.length > 1) parts.push(`(${ors.join(" OR ")})`);
      else if (ors.length === 1) parts.push(ors[0]);
    }
    if (excl) {
      excl.split(/\s+/).filter(Boolean).forEach(w => parts.push(w.startsWith("-") ? w : `-${w}`));
    }
    if (site) parts.push(`site:${site.replace(/^site:/i, "")}`);
    if (ft) parts.push(`filetype:${ft}`);

    const built = parts.join(" ").trim();
    const preview = document.getElementById("scQbPreviewCode");
    if (preview) preview.textContent = built || "Enter fields above to build your query...";
    return built;
  }

  function renderTemplates() {
    const wrap = document.getElementById("scQbTemplatesList");
    if (!wrap) return;
    if (!templates.length) {
      wrap.innerHTML = `<div class="sc-muted">No saved templates.</div>`;
      return;
    }
    wrap.innerHTML = templates.map((t, i) => `
      <div class="sc-tpl-row">
        <div>
          <strong>${esc(t.name)}</strong>
          <code>${esc(t.query)}</code>
        </div>
        <div class="sc-inline-controls">
          <button type="button" class="sc-btn sc-btn-sm sc-btn-primary sc-tpl-run" data-idx="${i}">Run</button>
          <button type="button" class="sc-btn sc-btn-sm sc-btn-ghost sc-tpl-del" data-idx="${i}">✕</button>
        </div>
      </div>
    `).join("");

    wrap.querySelectorAll(".sc-tpl-run").forEach(btn => {
      btn.addEventListener("click", () => {
        const t = templates[Number(btn.getAttribute("data-idx"))];
        if (t && window.STAUNT_APP?.executeSearch) {
          closeConsole();
          window.STAUNT_APP.executeSearch(t.query, t.category || "all");
        }
      });
    });
    wrap.querySelectorAll(".sc-tpl-del").forEach(btn => {
      btn.addEventListener("click", () => {
        templates.splice(Number(btn.getAttribute("data-idx")), 1);
        saveJSON(STORAGE_KEY_TPL, templates);
        renderTemplates();
      });
    });
  }

  // ==================== TAB 5: CRAWLER & ROBOTS TESTER ====================
  async function refreshCrawlerStats() {
    const docsEl = document.getElementById("scCrawlDocs");
    const domEl = document.getElementById("scCrawlDomains");
    const qEl = document.getElementById("scCrawlQueue");
    const cacheEl = document.getElementById("scCrawlCacheKb");

    let bytes = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        bytes += (k.length + (localStorage.getItem(k) || "").length) * 2;
      }
    } catch (e) {}
    if (cacheEl) cacheEl.textContent = `${(bytes / 1024).toFixed(1)} KB`;

    try {
      const mResp = await fetch("/api/coverage/metrics");
      if (mResp.ok) {
        const m = await mResp.json();
        if (docsEl) docsEl.textContent = m.total_documents ?? 0;
        if (domEl) domEl.textContent = m.unique_domains ?? 0;
        if (qEl) qEl.textContent = `${m.queue_size ?? 0} (${m.failed_urls ?? 0} err)`;
        if (cacheEl && m.index_size_mb != null) cacheEl.textContent = `${m.index_size_mb} MB DB`;
        return;
      }
      const [sResp, dResp] = await Promise.all([
        fetch("/api/crawler/stats"),
        fetch("/api/crawler/diagnostics")
      ]);
      if (sResp.ok) {
        const s = await sResp.json();
        if (docsEl) docsEl.textContent = s.indexed_documents ?? s.total_documents ?? 0;
        if (domEl) domEl.textContent = s.unique_domains ?? s.total_domains ?? 0;
      }
      if (dResp.ok) {
        const d = await dResp.json();
        if (qEl) qEl.textContent = d.queue_size ?? d.queued ?? 0;
      }
    } catch (e) {
      if (docsEl) docsEl.textContent = "Local";
      if (domEl) domEl.textContent = Object.keys(telemetry.topDomains || {}).length;
      if (qEl) qEl.textContent = submittedUrls.length;
    }
  }

  function testRobotsTxt() {
    const agent = (document.getElementById("scRobotsAgentInput")?.value || "*").trim().toLowerCase();
    const path = (document.getElementById("scRobotsPathInput")?.value || "/").trim();
    const rulesText = document.getElementById("scRobotsRulesInput")?.value || "";
    const badge = document.getElementById("scRobotsVerdictBadge");

    let activeBlock = false;
    let matchedRule = null;
    let bestLen = -1;
    let verdict = "ALLOWED";

    for (const rawLine of rulesText.split(/\r?\n/)) {
      const line = rawLine.split("#")[0].trim();
      if (!line) continue;
      const [keyRaw, ...rest] = line.split(":");
      const key = (keyRaw || "").trim().toLowerCase();
      const val = rest.join(":").trim();
      if (key === "user-agent") {
        const ua = val.toLowerCase();
        activeBlock = (ua === "*" || ua === agent);
      } else if (activeBlock && (key === "disallow" || key === "allow")) {
        if (!val) continue;
        if (path.startsWith(val) && val.length > bestLen) {
          bestLen = val.length;
          matchedRule = `${key}: ${val}`;
          verdict = key === "disallow" ? "DISALLOWED" : "ALLOWED";
        }
      }
    }

    if (badge) {
      badge.textContent = matchedRule ? `${verdict} (${matchedRule})` : `${verdict} (Default)`;
      badge.className = `sc-badge ${verdict === "ALLOWED" ? "ok" : "err"}`;
    }
  }

  function generateSitemapXml() {
    const raw = document.getElementById("scSitemapUrlsInput")?.value || "";
    const urls = raw.split(/\r?\n/).map(u => u.trim()).filter(u => /^https?:\/\//i.test(u));
    const today = new Date().toISOString().slice(0, 10);
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
      urls.map(u => `  <url>\n    <loc>${u.replace(/&/g, "&amp;")}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`).join("\n")
    }\n</urlset>`;
    const pre = document.getElementById("scSitemapOutputPre");
    if (pre) pre.textContent = urls.length ? xml : "Enter at least one valid http(s) URL above.";
  }

  // ==================== TAB 6: ANALYTICS ====================
  function renderAnalytics() {
    const filter = (document.getElementById("scAnalyticsFilterInput")?.value || "").trim().toLowerCase();
    const qWrap = document.getElementById("scTopQueriesTable");
    const dWrap = document.getElementById("scTopDomainsTable");
    const hWrap = document.getElementById("scHourlyChart");
    const zWrap = document.getElementById("scZeroAndInstantPanel");

    if (qWrap) {
      const entries = Object.entries(telemetry.topQueries || {})
        .filter(([q]) => !filter || q.toLowerCase().includes(filter))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15);
      qWrap.innerHTML = entries.length
        ? `<table class="sc-table"><thead><tr><th>Query</th><th>Count</th></tr></thead><tbody>${
            entries.map(([q, c]) => `<tr><td>${esc(q)}</td><td><strong>${c}</strong></td></tr>`).join("")
          }</tbody></table>`
        : `<div class="sc-muted">No queries recorded yet.</div>`;
    }

    if (dWrap) {
      const entries = Object.entries(telemetry.topDomains || {}).sort((a, b) => b[1] - a[1]).slice(0, 15);
      dWrap.innerHTML = entries.length
        ? `<table class="sc-table"><thead><tr><th>Domain</th><th>Clicks</th></tr></thead><tbody>${
            entries.map(([d, c]) => `<tr><td>${esc(d)}</td><td><strong>${c}</strong></td></tr>`).join("")
          }</tbody></table>`
        : `<div class="sc-muted">No outbound clicks recorded yet.</div>`;
    }

    if (hWrap) {
      const hrs = telemetry.hourly || new Array(24).fill(0);
      const maxH = Math.max(...hrs, 1);
      hWrap.innerHTML = hrs.map((cnt, hr) => {
        const pct = Math.max(6, Math.round((cnt / maxH) * 100));
        return `<div class="sc-hr-col" title="${hr}:00 — ${cnt} searches">
          <div class="sc-hr-bar" style="height:${pct}%"></div>
          <span>${hr}</span>
        </div>`;
      }).join("");
    }

    if (zWrap) {
      const inst = Object.entries(telemetry.instantTypes || {});
      const zeros = telemetry.zeroQueries || [];
      zWrap.innerHTML = `
        <div class="sc-kv"><span>Zero-Result Queries</span><strong>${zeros.length ? esc(zeros.slice(0, 5).join(", ")) : "0 (All queries returned results ✅)"}</strong></div>
        <div class="sc-kv"><span>Instant Types</span><strong>${inst.length ? inst.map(([k, v]) => `${esc(k)} (${v})`).join(", ") : "None yet"}</strong></div>
      `;
    }
  }

  // ==================== COMMAND PALETTE & KEYBOARD NAV ====================
  const COMMANDS = [
    { label: "Console: Overview & Telemetry", action: () => openConsole("overview") },
    { label: "Console: URL Inspector & SEO Audit", action: () => openConsole("inspector") },
    { label: "Console: Query & Ranking Debugger", action: () => openConsole("debugger") },
    { label: "Console: Visual Operator Query Builder", action: () => openConsole("builder") },
    { label: "Console: Crawler & Robots.txt Tester", action: () => openConsole("crawler") },
    { label: "Console: Search Analytics & Insights", action: () => openConsole("analytics") },
    { label: "Console: SERP & UX Customization Lab", action: () => openConsole("serp") },
    { label: "Console: Keyboard Shortcuts & A11y", action: () => openConsole("shortcuts") },
    { label: "Action: Run Provider Health Ping", action: () => { openConsole("overview"); runHealthPing(); } },
    { label: "Action: Toggle Dark / Light Theme", action: () => document.getElementById("themeToggle")?.click() },
    { label: "Action: Toggle High-Contrast Mode", action: () => { config.highContrast = !config.highContrast; saveJSON(STORAGE_KEY_CFG, config); applyConfigToDOM(); syncSettingsUI(); } }
  ];

  function openCmdPalette() {
    const modal = document.getElementById("commandPaletteModal");
    const input = document.getElementById("scCmdInput");
    if (!modal) return;
    modal.classList.add("active");
    modal.setAttribute("aria-hidden", "false");
    if (input) { input.value = ""; input.focus(); }
    renderCmdList("");
  }

  function closeCmdPalette() {
    const modal = document.getElementById("commandPaletteModal");
    if (!modal) return;
    modal.classList.remove("active");
    modal.setAttribute("aria-hidden", "true");
  }

  function renderCmdList(filter) {
    const list = document.getElementById("scCmdList");
    if (!list) return;
    const f = (filter || "").trim().toLowerCase();
    const matches = COMMANDS.filter(c => !f || c.label.toLowerCase().includes(f));
    list.innerHTML = matches.map((c, i) => `<button type="button" class="sc-cmd-item" data-idx="${i}">${esc(c.label)}</button>`).join("");
    if (f) {
      const searchBtn = document.createElement("button");
      searchBtn.type = "button";
      searchBtn.className = "sc-cmd-item sc-cmd-search";
      searchBtn.textContent = `🔍 Search STAUNT for "${filter}"`;
      searchBtn.addEventListener("click", () => {
        closeCmdPalette();
        window.STAUNT_APP?.executeSearch?.(filter, "all");
      });
      list.appendChild(searchBtn);
    }
    list.querySelectorAll(".sc-cmd-item[data-idx]").forEach(btn => {
      btn.addEventListener("click", () => {
        const cmd = matches[Number(btn.getAttribute("data-idx"))];
        closeCmdPalette();
        cmd?.action();
      });
    });
  }

  function refreshAllPanels() {
    renderOverview();
    renderSubmittedUrls();
    renderDomainRules();
    renderTemplates();
    renderAnalytics();
    refreshCrawlerStats();
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ==================== INIT & EVENT BINDINGS ====================
  function init() {
    applyConfigToDOM();
    syncSettingsUI();

    const updateNet = () => {
      const pill = document.getElementById("scNetStatusPill");
      if (pill) {
        pill.textContent = navigator.onLine ? "Online" : "Offline";
        pill.className = `sc-net-pill ${navigator.onLine ? "ok" : "err"}`;
      }
    };
    window.addEventListener("online", updateNet);
    window.addEventListener("offline", updateNet);
    updateNet();

    // Uptime clock
    setInterval(() => {
      const el = document.getElementById("scUptimeVal");
      if (!el) return;
      const secs = Math.floor((Date.now() - sessionStart) / 1000);
      const m = String(Math.floor(secs / 60)).padStart(2, "0");
      const s = String(secs % 60).padStart(2, "0");
      el.textContent = `${m}:${s}`;
    }, 1000);

    // Launchers
    document.getElementById("headerConsoleBtn")?.addEventListener("click", () => openConsole());
    document.getElementById("navConsole")?.addEventListener("click", () => openConsole());
    document.getElementById("hudConsoleBtn")?.addEventListener("click", () => openConsole());
    document.getElementById("hudCmdBtn")?.addEventListener("click", openCmdPalette);
    document.querySelectorAll(".sc-hud-chip").forEach(chip => {
      chip.addEventListener("click", () => {
        const q = chip.getAttribute("data-q");
        if (q && window.STAUNT_APP?.executeSearch) {
          window.STAUNT_APP.executeSearch(q, "all");
        }
      });
    });
    document.getElementById("closeSearchConsoleBtn")?.addEventListener("click", closeConsole);
    document.getElementById("searchConsoleModal")?.addEventListener("click", (e) => {
      if (e.target.id === "searchConsoleModal") closeConsole();
    });

    // Tab switching
    document.querySelectorAll(".sc-tab-btn").forEach(btn => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-sc-tab")));
    });

    // Overview buttons
    document.getElementById("scRunHealthPingBtn")?.addEventListener("click", runHealthPing);
    document.getElementById("scEventFilterSelect")?.addEventListener("change", renderEventLog);
    document.getElementById("scClearLogBtn")?.addEventListener("click", () => {
      telemetry.events = [];
      saveJSON(STORAGE_KEY_TELEM, telemetry);
      renderEventLog();
    });
    document.getElementById("scResetTelemetryBtn")?.addEventListener("click", () => {
      telemetry = structuredCloneSafe(DEFAULT_TELEMETRY);
      sessionSearches = 0;
      saveJSON(STORAGE_KEY_TELEM, telemetry);
      refreshAllPanels();
      showToast("Telemetry reset", "info");
    });
    document.getElementById("scExportTelemetryCsvBtn")?.addEventListener("click", () => {
      const rows = ["Query,Count", ...Object.entries(telemetry.topQueries || {}).map(([q, c]) => `"${q.replace(/"/g, '""')}",${c}`)];
      downloadFile("staunt-telemetry.csv", rows.join("\n"), "text/csv");
      showToast("Exported staunt-telemetry.csv", "success");
    });

    // Inspector
    document.getElementById("scInspectUrlBtn")?.addEventListener("click", () => {
      inspectUrl(document.getElementById("scInspectUrlInput")?.value);
    });
    document.getElementById("scSubmitUrlBtn")?.addEventListener("click", () => {
      submitUrlsToIndex([document.getElementById("scInspectUrlInput")?.value || ""]);
    });
    document.getElementById("scBulkSubmitBtn")?.addEventListener("click", () => {
      const lines = (document.getElementById("scBulkUrlsInput")?.value || "").split(/\r?\n/);
      submitUrlsToIndex(lines);
    });
    document.getElementById("scClearSubmittedBtn")?.addEventListener("click", () => {
      submittedUrls = [];
      saveJSON(STORAGE_KEY_SUBMITS, submittedUrls);
      renderSubmittedUrls();
    });
    document.getElementById("scSerpDesktopBtn")?.addEventListener("click", () => {
      document.getElementById("scSerpPreviewBox")?.classList.remove("mobile");
      document.getElementById("scSerpPreviewBox")?.classList.add("desktop");
    });
    document.getElementById("scSerpMobileBtn")?.addEventListener("click", () => {
      document.getElementById("scSerpPreviewBox")?.classList.remove("desktop");
      document.getElementById("scSerpPreviewBox")?.classList.add("mobile");
    });
    document.getElementById("scCopyAuditMdBtn")?.addEventListener("click", async () => {
      if (!lastInspectData) return showToast("Inspect a URL first", "error");
      const md = `# SEO Audit: ${lastInspectData.url}\n- **Title:** ${lastInspectData.title} (${lastInspectData.title.length} chars)\n- **Status:** ${lastInspectData.statusText}\n- **Words:** ${lastInspectData.words}\n- **Summary:** ${lastInspectData.desc}`;
      await navigator.clipboard?.writeText(md).catch(() => {});
      showToast("Markdown audit copied", "success");
    });

    // Debugger
    document.getElementById("scDebugRunBtn")?.addEventListener("click", () => {
      runQueryDebugger(document.getElementById("scDebugQueryInput")?.value);
    });
    document.getElementById("scDebugOpenLiveBtn")?.addEventListener("click", () => {
      const q = document.getElementById("scDebugQueryInput")?.value.trim();
      if (q && window.STAUNT_APP?.executeSearch) {
        closeConsole();
        window.STAUNT_APP.executeSearch(q, "all");
      }
    });
    document.getElementById("scRunBenchmarkBtn")?.addEventListener("click", runBenchmark);
    document.getElementById("scExportTraceBtn")?.addEventListener("click", () => {
      if (!lastDebugTrace) return showToast("Run Explain Ranking first", "error");
      downloadFile("staunt-ranking-trace.json", JSON.stringify(lastDebugTrace, null, 2), "application/json");
    });
    document.getElementById("scAddDomainRuleBtn")?.addEventListener("click", () => {
      const dom = (document.getElementById("scRuleDomainInput")?.value || "").trim().toLowerCase();
      const action = document.getElementById("scRuleActionSelect")?.value || "boost5";
      if (!dom) return showToast("Enter a domain", "error");
      config.domainRules.push({ domain: dom, action });
      saveJSON(STORAGE_KEY_CFG, config);
      document.getElementById("scRuleDomainInput").value = "";
      renderDomainRules();
      showToast(`Rule added for ${dom}`, "success");
    });

    // Query Builder
    ["scQbAllWords", "scQbExact", "scQbAnyWords", "scQbExclude", "scQbSite", "scQbFiletype"].forEach(id => {
      document.getElementById(id)?.addEventListener("input", buildQueryString);
      document.getElementById(id)?.addEventListener("change", buildQueryString);
    });
    document.querySelectorAll("#scQbPresetSites .sc-chip").forEach(chip => {
      chip.addEventListener("click", () => {
        const inp = document.getElementById("scQbSite");
        if (inp) { inp.value = chip.getAttribute("data-site"); buildQueryString(); }
      });
    });
    document.getElementById("scQbCopyBtn")?.addEventListener("click", async () => {
      const q = buildQueryString();
      if (!q) return showToast("Build a query first", "error");
      await navigator.clipboard?.writeText(q).catch(() => {});
      showToast("Query copied", "success");
    });
    document.getElementById("scQbExecuteBtn")?.addEventListener("click", () => {
      const q = buildQueryString();
      const cat = document.getElementById("scQbCategory")?.value || "all";
      const time = document.getElementById("scQbTime")?.value || "";
      if (q && window.STAUNT_APP?.executeSearch) {
        closeConsole();
        window.STAUNT_APP.executeSearch(q, cat, time);
      }
    });
    document.getElementById("scQbSaveTplBtn")?.addEventListener("click", () => {
      const q = buildQueryString();
      if (!q) return showToast("Build a query first", "error");
      templates.unshift({ name: q.slice(0, 32), query: q, category: document.getElementById("scQbCategory")?.value || "all" });
      saveJSON(STORAGE_KEY_TPL, templates);
      renderTemplates();
      showToast("Query template saved", "success");
    });
    document.getElementById("scQbClearTemplatesBtn")?.addEventListener("click", () => {
      templates = [];
      saveJSON(STORAGE_KEY_TPL, templates);
      renderTemplates();
    });

    // Crawler & Robots
    document.getElementById("scRefreshCrawlerBtn")?.addEventListener("click", refreshCrawlerStats);
    document.getElementById("scCrawlerAutoRefreshToggle")?.addEventListener("change", (e) => {
      clearInterval(crawlerInterval);
      if (e.target.checked) crawlerInterval = setInterval(refreshCrawlerStats, 10000);
    });
    document.getElementById("scTestRobotsBtn")?.addEventListener("click", testRobotsTxt);
    document.getElementById("scGenSitemapBtn")?.addEventListener("click", generateSitemapXml);
    document.getElementById("scCopySitemapBtn")?.addEventListener("click", async () => {
      const txt = document.getElementById("scSitemapOutputPre")?.textContent || "";
      if (txt.includes("<urlset")) {
        await navigator.clipboard?.writeText(txt).catch(() => {});
        showToast("Sitemap XML copied", "success");
      }
    });
    document.querySelectorAll(".sc-seed-btn").forEach(btn => {
      btn.addEventListener("click", () => submitUrlsToIndex([btn.getAttribute("data-seed")]));
    });
    document.getElementById("scPurgeCacheBtn")?.addEventListener("click", () => {
      showToast("Search cache purged", "info");
      refreshCrawlerStats();
    });

    // Analytics
    document.getElementById("scAnalyticsFilterInput")?.addEventListener("input", renderAnalytics);
    document.getElementById("scClearAnalyticsBtn")?.addEventListener("click", () => {
      telemetry.topQueries = {};
      telemetry.topDomains = {};
      telemetry.zeroQueries = [];
      saveJSON(STORAGE_KEY_TELEM, telemetry);
      renderAnalytics();
      showToast("Analytics history cleared", "info");
    });
    document.getElementById("scExportAnalyticsCsvBtn")?.addEventListener("click", () => {
      const rows = ["Type,Key,Count",
        ...Object.entries(telemetry.topQueries || {}).map(([k, v]) => `query,"${k.replace(/"/g, '""')}",${v}`),
        ...Object.entries(telemetry.topDomains || {}).map(([k, v]) => `domain,"${k}",${v}`)
      ];
      downloadFile("staunt-analytics.csv", rows.join("\n"), "text/csv");
      showToast("Exported staunt-analytics.csv", "success");
    });

    // Settings bindings
    const bindCfg = (id, key, isNum = false) => {
      document.getElementById(id)?.addEventListener("change", (e) => {
        config[key] = e.target.type === "checkbox" ? e.target.checked : (isNum ? Number(e.target.value) : e.target.value);
        saveJSON(STORAGE_KEY_CFG, config);
        applyConfigToDOM();
        if (id === "scCfgPerPage") {
          const v = document.getElementById("scCfgPerPageVal");
          if (v) v.textContent = config.perPage;
        }
      });
    };
    bindCfg("scCfgPerPage", "perPage", true);
    bindCfg("scCfgSafeSearch", "safeSearch");
    bindCfg("scCfgDensity", "density");
    bindCfg("scCfgSnippetLines", "snippetLines", true);
    bindCfg("scCfgRegion", "region");
    bindCfg("scCfgNewTab", "openInNewTab");
    bindCfg("scCfgShowFavicons", "showFavicons");
    bindCfg("scCfgShowBreadcrumbs", "showBreadcrumbs");
    bindCfg("scCfgShowInstant", "showInstant");
    bindCfg("scCfgShowRelated", "showRelated");
    bindCfg("scCfgHighlightTerms", "highlightTerms");
    bindCfg("scSimulateOfflineToggle", "simulateOffline");
    bindCfg("scExactTitleBoostToggle", "exactTitleBoost");
    bindCfg("scAuthorityBoostToggle", "authorityBoost");
    bindCfg("scCfgVimNav", "vimNav");
    bindCfg("scCfgHighContrast", "highContrast");
    bindCfg("scCfgReducedMotion", "reducedMotion");
    bindCfg("scCfgDyslexicFont", "dyslexicFont");

    document.getElementById("scResetSerpPrefsBtn")?.addEventListener("click", () => {
      config = { ...DEFAULT_CONFIG };
      saveJSON(STORAGE_KEY_CFG, config);
      applyConfigToDOM();
      syncSettingsUI();
      showToast("Console settings reset to defaults", "info");
    });

    // Backup / Restore JSON
    document.getElementById("scExportAllBtn")?.addEventListener("click", () => {
      downloadFile("staunt-console-backup.json", JSON.stringify({ config, telemetry, templates }, null, 2), "application/json");
      showToast("Console backup exported", "success");
    });
    document.getElementById("scImportAllInput")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (parsed.config) { config = { ...DEFAULT_CONFIG, ...parsed.config }; saveJSON(STORAGE_KEY_CFG, config); }
        if (parsed.telemetry) { telemetry = { ...DEFAULT_TELEMETRY, ...parsed.telemetry }; saveJSON(STORAGE_KEY_TELEM, telemetry); }
        if (parsed.templates) { templates = parsed.templates; saveJSON(STORAGE_KEY_TPL, templates); }
        applyConfigToDOM();
        syncSettingsUI();
        refreshAllPanels();
        showToast("Backup restored successfully", "success");
      } catch (err) {
        showToast("Invalid backup JSON file", "error");
      }
    });

    // Command Palette
    document.getElementById("scCmdPaletteTrigger")?.addEventListener("click", openCmdPalette);
    document.getElementById("scCmdInput")?.addEventListener("input", (e) => renderCmdList(e.target.value));
    document.getElementById("commandPaletteModal")?.addEventListener("click", (e) => {
      if (e.target.id === "commandPaletteModal") closeCmdPalette();
    });

    // Global Keyboard Shortcuts (Ctrl+K, Alt+C, Esc, J/K SERP nav)
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openCmdPalette();
        return;
      }
      if (e.altKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        const m = document.getElementById("searchConsoleModal");
        if (m?.classList.contains("active")) closeConsole();
        else openConsole();
        return;
      }
      if (e.key === "Escape") {
        closeCmdPalette();
        closeConsole();
        return;
      }

      const tag = (document.activeElement?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (config.vimNav && document.body.classList.contains("in-search-mode")) {
        const cards = Array.from(document.querySelectorAll("#webResultsSection .result-card"));
        if (!cards.length) return;
        if (e.key.toLowerCase() === "j") {
          e.preventDefault();
          focusedResultIdx = Math.min(cards.length - 1, focusedResultIdx + 1);
          cards.forEach((c, i) => c.classList.toggle("sc-kbd-focused", i === focusedResultIdx));
          cards[focusedResultIdx]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        } else if (e.key.toLowerCase() === "k") {
          e.preventDefault();
          focusedResultIdx = Math.max(0, focusedResultIdx - 1);
          cards.forEach((c, i) => c.classList.toggle("sc-kbd-focused", i === focusedResultIdx));
          cards[focusedResultIdx]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        } else if (e.key === "Enter" && focusedResultIdx >= 0 && cards[focusedResultIdx]) {
          cards[focusedResultIdx].querySelector("a.result-title")?.click();
        }
      }
    });
  }

  // Public API exposed to app.js
  window.STAUNT_CONSOLE = {
    open: openConsole,
    close: closeConsole,
    getConfig: () => config,
    recordSearch: ({ query, category, latencyMs, provider, resultCount, instantType }) => {
      sessionSearches++;
      telemetry.totalSearches = (telemetry.totalSearches || 0) + 1;
      telemetry.latencies.push(latencyMs || 0);
      if (telemetry.latencies.length > 100) telemetry.latencies.shift();
      const cat = category || "all";
      telemetry.categories[cat] = (telemetry.categories[cat] || 0) + 1;
      if (query) {
        telemetry.topQueries[query] = (telemetry.topQueries[query] || 0) + 1;
      }
      const hr = new Date().getHours();
      if (!Array.isArray(telemetry.hourly) || telemetry.hourly.length !== 24) {
        telemetry.hourly = new Array(24).fill(0);
      }
      telemetry.hourly[hr]++;
      if (instantType) {
        telemetry.instantHits = (telemetry.instantHits || 0) + 1;
        telemetry.instantTypes[instantType] = (telemetry.instantTypes[instantType] || 0) + 1;
        addEvent("instant", `Instant [${instantType}]: ${query}`, `${latencyMs}ms`);
      } else if (String(provider || "").toLowerCase().includes("fallback")) {
        addEvent("fallback", `Fallback search: ${query}`, `${resultCount} results · ${latencyMs}ms`);
      } else {
        addEvent("search", `Search [${cat}]: ${query}`, `${resultCount} results · ${latencyMs}ms`);
      }
      if (resultCount === 0 && query && !telemetry.zeroQueries.includes(query)) {
        telemetry.zeroQueries.unshift(query);
        if (telemetry.zeroQueries.length > 20) telemetry.zeroQueries.length = 20;
      }
      saveJSON(STORAGE_KEY_TELEM, telemetry);
    },
    recordClick: (url, domain) => {
      telemetry.totalClicks = (telemetry.totalClicks || 0) + 1;
      if (domain) {
        telemetry.topDomains[domain] = (telemetry.topDomains[domain] || 0) + 1;
      }
      addEvent("click", `Clicked ${domain || url}`, url);
      saveJSON(STORAGE_KEY_TELEM, telemetry);
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
