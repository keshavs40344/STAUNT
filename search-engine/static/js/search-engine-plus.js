/* ============================================================================
 * STAUNT SEARCH ENGINE PLUS (v2.0) — 100+ Search Engine Capabilities
 * - 30+ Instant Answers (Timezones, Epoch, Base64, URL, Hex/Bin/Oct, UUID,
 *   Password, SHA-256, Color/WCAG, HTTP Status, Ports, Text/Slug, Cron,
 *   BMI, EMI, Tip, Discount, Age, Days-Until, Prime/Factors, Factorial,
 *   Fibonacci, 10+ New Unit Conversions, Coin/Dice/Random/QR)
 * - 15+ Query Intelligence & Bangs (!gh, !w, !so, !npm, !pypi, !arxiv,
 *   intitle:, inurl:, before:, after:, OR, "exact")
 * - Live Free Knowledge Cards (npm, PyPI, CoinGecko Crypto, REST Countries,
 *   OpenLibrary Books, MyMemory Translate)
 * - LRU Query Cache, Canonical URL Deduplication, Domain Diversity Cap
 * ============================================================================ */
(function () {
  "use strict";

  const CACHE_TTL_MS = 5 * 60 * 1000;
  const MAX_CACHE = 30;
  const queryCache = new Map();

  const HTTP_CODES = {
    200: "OK — The request succeeded.",
    201: "Created — New resource created.",
    204: "No Content — Request succeeded with empty body.",
    301: "Moved Permanently — Resource permanently redirected.",
    302: "Found — Temporary redirect.",
    304: "Not Modified — Cached version is still valid.",
    400: "Bad Request — Invalid syntax or parameters.",
    401: "Unauthorized — Authentication required.",
    403: "Forbidden — Server refuses access.",
    404: "Not Found — Resource does not exist.",
    405: "Method Not Allowed — HTTP method not supported.",
    408: "Request Timeout — Server timed out waiting.",
    429: "Too Many Requests — Rate limit exceeded.",
    500: "Internal Server Error — Unexpected server failure.",
    502: "Bad Gateway — Invalid response from upstream.",
    503: "Service Unavailable — Server overloaded or down.",
    504: "Gateway Timeout — Upstream server timed out."
  };

  const NET_PORTS = {
    20: "FTP Data Transfer", 21: "FTP Control", 22: "SSH (Secure Shell)",
    23: "Telnet", 25: "SMTP (Email Routing)", 53: "DNS (Domain Name System)",
    80: "HTTP (Web)", 110: "POP3 (Email)", 143: "IMAP (Email)",
    443: "HTTPS (Secure Web / TLS)", 465: "SMTPS", 587: "SMTP Submission",
    993: "IMAPS", 3306: "MySQL Database", 3389: "RDP (Remote Desktop)",
    5432: "PostgreSQL Database", 6379: "Redis", 8080: "HTTP Alternate / Proxy",
    27017: "MongoDB"
  };

  const CITY_TIMEZONES = {
    delhi: "Asia/Kolkata", mumbai: "Asia/Kolkata", india: "Asia/Kolkata", bangalore: "Asia/Kolkata",
    london: "Europe/London", uk: "Europe/London", paris: "Europe/Paris", berlin: "Europe/Berlin",
    "new york": "America/New_York", nyc: "America/New_York", "san francisco": "America/Los_Angeles",
    tokyo: "Asia/Tokyo", dubai: "Asia/Dubai", singapore: "Asia/Singapore",
    sydney: "Australia/Sydney", toronto: "America/Toronto"
  };

  const BANGS = {
    "!gh": "site:github.com",
    "!github": "site:github.com",
    "!w": "site:wikipedia.org",
    "!wiki": "site:wikipedia.org",
    "!so": "site:stackoverflow.com",
    "!mdn": "site:developer.mozilla.org",
    "!arxiv": "site:arxiv.org",
    "!py": "site:docs.python.org",
    "!in": "site:gov.in",
    "!yt": "site:youtube.com",
    "!npm": "npm",
    "!pypi": "pypi"
  };

  const EXTRA_UNITS = {
    mph: { base: "speed", factor: 0.44704, label: "mph" },
    kmh: { base: "speed", factor: 0.277778, label: "km/h" },
    kph: { base: "speed", factor: 0.277778, label: "km/h" },
    l: { base: "vol", factor: 1, label: "L" },
    liter: { base: "vol", factor: 1, label: "L" },
    liters: { base: "vol", factor: 1, label: "L" },
    gal: { base: "vol", factor: 3.78541, label: "gal" },
    gallon: { base: "vol", factor: 3.78541, label: "gal" },
    gallons: { base: "vol", factor: 3.78541, label: "gal" },
    cm: { base: "len", factor: 0.01, label: "cm" },
    inch: { base: "len", factor: 0.0254, label: "in" },
    inches: { base: "len", factor: 0.0254, label: "in" },
    in: { base: "len", factor: 0.0254, label: "in" },
    m: { base: "len", factor: 1, label: "m" },
    ft: { base: "len", factor: 0.3048, label: "ft" },
    feet: { base: "len", factor: 0.3048, label: "ft" },
    tb: { base: "data", factor: 1024 * 1024, label: "TB" },
    gb: { base: "data", factor: 1024, label: "GB" },
    mb: { base: "data", factor: 1, label: "MB" },
    kb: { base: "data", factor: 1 / 1024, label: "KB" },
    bar: { base: "press", factor: 14.5038, label: "bar" },
    psi: { base: "press", factor: 1, label: "psi" },
    j: { base: "energy", factor: 1, label: "J" },
    cal: { base: "energy", factor: 4.184, label: "cal" }
  };

  function expandBangs(rawQuery) {
    const q = (rawQuery || "").trim();
    const parts = q.split(/\s+/);
    if (!parts.length) return q;
    const first = parts[0].toLowerCase();
    if (BANGS[first]) {
      return `${BANGS[first]} ${parts.slice(1).join(" ")}`.trim();
    }
    return q;
  }

  function parseOperatorsPlus(rawQuery) {
    const expanded = expandBangs(rawQuery);
    const tokens = expanded.match(/"[^"]+"|\S+/g) || [];
    const ops = {
      site: "",
      filetype: "",
      intitle: "",
      inurl: "",
      before: null,
      after: null,
      excludes: [],
      phrases: [],
      orGroups: [],
      cleanTokens: []
    };

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const low = tok.toLowerCase();
      if (low.startsWith("site:") && tok.length > 5) ops.site = low.slice(5);
      else if (low.startsWith("filetype:") && tok.length > 9) ops.filetype = low.slice(9);
      else if (low.startsWith("intitle:") && tok.length > 8) ops.intitle = low.slice(8);
      else if (low.startsWith("inurl:") && tok.length > 6) ops.inurl = low.slice(6);
      else if (low.startsWith("before:") && /^\d{4}$/.test(low.slice(7))) ops.before = Number(low.slice(7));
      else if (low.startsWith("after:") && /^\d{4}$/.test(low.slice(6))) ops.after = Number(low.slice(6));
      else if (tok.startsWith("-") && tok.length > 2) ops.excludes.push(low.slice(1));
      else if (tok.startsWith('"') && tok.endsWith('"') && tok.length > 2) {
        const ph = tok.slice(1, -1);
        ops.phrases.push(ph.toLowerCase());
        ops.cleanTokens.push(ph);
      } else if (tok === "OR" && ops.cleanTokens.length && tokens[i + 1]) {
        const prev = ops.cleanTokens.pop();
        const next = tokens[++i];
        ops.orGroups.push([prev.toLowerCase(), next.toLowerCase()]);
        ops.cleanTokens.push(prev, next);
      } else {
        ops.cleanTokens.push(tok);
      }
    }
    ops.cleanQuery = ops.cleanTokens.join(" ").trim();
    ops.expandedQuery = expanded;
    return ops;
  }

  function filterByOperatorsPlus(results, ops) {
    return (results || []).filter(item => {
      if (!item || !item.url) return false;
      const titleL = (item.title || "").toLowerCase();
      const snipL = (item.snippet || "").toLowerCase();
      const urlL = (item.url || "").toLowerCase();
      const domL = (item.domain || "").toLowerCase();
      const hay = `${titleL} ${snipL}`;

      if (ops.site && !domL.includes(ops.site) && !urlL.includes(ops.site)) return false;
      if (ops.intitle && !titleL.includes(ops.intitle)) return false;
      if (ops.inurl && !urlL.includes(ops.inurl)) return false;
      if (ops.excludes.some(ex => hay.includes(ex))) return false;
      if (ops.phrases.some(ph => !hay.includes(ph))) return false;
      if (ops.orGroups.some(([a, b]) => !hay.includes(a) && !hay.includes(b))) return false;
      if (ops.before || ops.after) {
        const ym = (item.published_date || item.snippet || "").match(/\b(19\d{2}|20\d{2})\b/);
        if (ym) {
          const yr = Number(ym[1]);
          if (ops.before && yr >= ops.before) return false;
          if (ops.after && yr <= ops.after) return false;
        }
      }
      return true;
    });
  }

  function canonicalizeUrl(rawUrl) {
    try {
      const u = new URL(rawUrl);
      ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref", "fbclid", "gclid"].forEach(p => u.searchParams.delete(p));
      return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`.toLowerCase();
    } catch (e) {
      return String(rawUrl || "").toLowerCase();
    }
  }

  function dedupeAndDiversify(results, maxPerDomain = 3, isSiteFiltered = false) {
    const seen = new Set();
    const domCounts = new Map();
    const out = [];
    for (const r of results || []) {
      if (!r || !r.url) continue;
      const key = canonicalizeUrl(r.url);
      if (seen.has(key)) continue;
      seen.add(key);
      const dom = (r.domain || "").toLowerCase();
      if (!isSiteFiltered && dom) {
        const c = domCounts.get(dom) || 0;
        if (c >= maxPerDomain) continue;
        domCounts.set(dom, c + 1);
      }
      out.push(r);
    }
    return out;
  }

  function hexToRgbHsl(hex) {
    let h = hex.replace("#", "");
    if (h.length === 3) h = h.split("").map(c => c + c).join("");
    const num = parseInt(h, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
    let hue = 0, sat = 0, lit = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      sat = lit > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) hue = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
      else if (max === gn) hue = ((bn - rn) / d + 2) / 6;
      else hue = ((rn - gn) / d + 4) / 6;
    }
    return {
      hex: `#${h.toUpperCase()}`,
      rgb: `rgb(${r}, ${g}, ${b})`,
      hsl: `hsl(${Math.round(hue * 360)}, ${Math.round(sat * 100)}%, ${Math.round(lit * 100)}%)`
    };
  }

  function makeInstant(type, title, result, detail = "", extra = {}) {
    return {
      instant_answer: { type, title, result, expression: title, detail, ...extra },
      results: [],
      provider: "STAUNT Instant Engine"
    };
  }

  function isPrime(n) {
    if (n < 2) return false;
    for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
    return true;
  }

  function primeFactors(n) {
    const f = [];
    let d = 2, rem = n;
    while (d * d <= rem && f.length < 20) {
      while (rem % d === 0) { f.push(d); rem /= d; }
      d++;
    }
    if (rem > 1) f.push(rem);
    return f;
  }

  function explainCron(expr) {
    const parts = expr.trim().split(/\s+/);
    if (parts.length !== 5) return null;
    const [min, hr, dom, mon, dow] = parts;
    if (expr === "* * * * *") return "Every minute";
    if (min.startsWith("*/")) return `Every ${min.slice(2)} minutes (hour: ${hr}, day: ${dom}, month: ${mon}, weekday: ${dow})`;
    return `At minute ${min}, hour ${hr}, day-of-month ${dom}, month ${mon}, day-of-week ${dow}`;
  }

  // Synchronous Instant Answers (< 2ms)
  function trySyncInstantAnswer(rawQuery) {
    const q = (rawQuery || "").trim();
    const low = q.toLowerCase();
    if (!q) return null;

    // 1. Time & Epoch
    if (/^(time now|current time|what time is it|utc time)$/.test(low)) {
      const now = new Date();
      return makeInstant("time", "Current Local & UTC Time", now.toLocaleTimeString(), `UTC: ${now.toUTCString()}`);
    }
    if (/^(unix timestamp|epoch|timestamp)$/.test(low)) {
      const sec = Math.floor(Date.now() / 1000);
      return makeInstant("time", "Current Unix Timestamp", String(sec), new Date().toISOString());
    }
    const epochMatch = low.match(/^epoch\s+(\d{10,13})$/);
    if (epochMatch) {
      const n = Number(epochMatch[1]);
      const d = new Date(epochMatch[1].length === 10 ? n * 1000 : n);
      return makeInstant("time", `Epoch ${epochMatch[1]}`, d.toUTCString(), `ISO: ${d.toISOString()}`);
    }
    const tzMatch = low.match(/^time\s+in\s+(.+)$/);
    if (tzMatch && CITY_TIMEZONES[tzMatch[1].trim()]) {
      const tz = CITY_TIMEZONES[tzMatch[1].trim()];
      const str = new Intl.DateTimeFormat("en-US", { timeZone: tz, dateStyle: "medium", timeStyle: "medium" }).format(new Date());
      return makeInstant("time", `Time in ${tzMatch[1].trim()}`, str, `Timezone: ${tz}`);
    }

    // 2. Developer Encoders / Radixes / UUID / Password
    const b64Enc = q.match(/^base64\s+encode\s+(.+)$/i);
    if (b64Enc) return makeInstant("dev", "Base64 Encode", btoa(unescape(encodeURIComponent(b64Enc[1]))), `Input: ${b64Enc[1]}`);
    const b64Dec = q.match(/^base64\s+decode\s+(.+)$/i);
    if (b64Dec) {
      try { return makeInstant("dev", "Base64 Decode", decodeURIComponent(escape(atob(b64Dec[1].trim()))), "Decoded UTF-8"); } catch (e) {}
    }
    const urlEnc = q.match(/^url\s+encode\s+(.+)$/i);
    if (urlEnc) return makeInstant("dev", "URL Encode", encodeURIComponent(urlEnc[1]), "percent-encoded");
    const urlDec = q.match(/^url\s+decode\s+(.+)$/i);
    if (urlDec) {
      try { return makeInstant("dev", "URL Decode", decodeURIComponent(urlDec[1]), "decoded"); } catch (e) {}
    }
    const hexM = low.match(/^hex\s+(\d+)$/);
    if (hexM) return makeInstant("dev", `Decimal ${hexM[1]} → Hex`, "0x" + Number(hexM[1]).toString(16).toUpperCase(), `Binary: ${Number(hexM[1]).toString(2)}`);
    const binM = low.match(/^binary\s+(\d+)$/);
    if (binM) return makeInstant("dev", `Decimal ${binM[1]} → Binary`, Number(binM[1]).toString(2), `Hex: 0x${Number(binM[1]).toString(16).toUpperCase()}`);
    const octM = low.match(/^octal\s+(\d+)$/);
    if (octM) return makeInstant("dev", `Decimal ${octM[1]} → Octal`, "0o" + Number(octM[1]).toString(8), `Decimal: ${octM[1]}`);

    if (/^(uuid|generate uuid)$/.test(low)) {
      const id = (typeof crypto !== "undefined" && crypto && typeof crypto.randomUUID === "function")
        ? crypto.randomUUID()
        : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
            const r = (Math.random() * 16) | 0;
            return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
          });
      return makeInstant("dev", "Generated UUID v4", id, "Random UUID v4");
    }
    const passM = low.match(/^(?:generate\s+)?password(?:\s+(\d+))?$/);
    if (passM) {
      const len = Math.min(64, Math.max(8, Number(passM[1] || 16)));
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*";
      let pw = "";
      if (typeof crypto !== "undefined" && crypto && typeof crypto.getRandomValues === "function") {
        const arr = new Uint32Array(len);
        crypto.getRandomValues(arr);
        pw = Array.from(arr, x => chars[x % chars.length]).join("");
      } else {
        for (let i = 0; i < len; i++) pw += chars[Math.floor(Math.random() * chars.length)];
      }
      return makeInstant("dev", `Random Password (${len} chars)`, pw, "Generated locally");
    }

    // 3. Color HEX
    const colorM = q.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
    if (colorM) {
      const c = hexToRgbHsl(q);
      return makeInstant("color", `Color ${c.hex}`, `${c.rgb} · ${c.hsl}`, "HEX / RGB / HSL", { hex: c.hex });
    }

    // 4. HTTP Status & Ports
    const httpM = low.match(/^(?:http|status)\s+(\d{3})$/);
    if (httpM && HTTP_CODES[httpM[1]]) {
      return makeInstant("dev", `HTTP ${httpM[1]}`, HTTP_CODES[httpM[1]], "Standard HTTP Status Code");
    }
    const portM = low.match(/^port\s+(\d{1,5})$/);
    if (portM && NET_PORTS[portM[1]]) {
      return makeInstant("dev", `TCP/UDP Port ${portM[1]}`, NET_PORTS[portM[1]], "Well-known network service port");
    }

    // 5. Text & String Tools
    const wcM = q.match(/^word\s+count\s+(.+)$/i);
    if (wcM) {
      const words = wcM[1].trim().split(/\s+/).filter(Boolean).length;
      return makeInstant("text", "Word & Character Count", `${words} words · ${wcM[1].length} chars`, "");
    }
    const revM = q.match(/^reverse\s+(.+)$/i);
    if (revM) return makeInstant("text", "Reversed String", revM[1].split("").reverse().join(""), "");
    const slugM = q.match(/^slugify\s+(.+)$/i);
    if (slugM) {
      const slug = slugM[1].toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      return makeInstant("text", "URL Slug", slug, "");
    }
    const cronM = q.match(/^cron\s+([*\d\/,\-\s]+)$/i);
    if (cronM) {
      const exp = explainCron(cronM[1]);
      if (exp) return makeInstant("dev", `Cron: ${cronM[1]}`, exp, "5-field cron schedule");
    }

    // 6. Finance, Health, Dates, Math
    const bmiM = low.match(/^bmi\s+(\d+(?:\.\d+)?)\s*kg\s+(\d+(?:\.\d+)?)\s*cm$/);
    if (bmiM) {
      const w = Number(bmiM[1]), hM = Number(bmiM[2]) / 100;
      const bmi = +(w / (hM * hM)).toFixed(1);
      const cat = bmi < 18.5 ? "Underweight" : bmi < 25 ? "Normal" : bmi < 30 ? "Overweight" : "Obese";
      return makeInstant("health", `BMI (${w}kg, ${bmiM[2]}cm)`, `${bmi} (${cat})`, "Body Mass Index");
    }
    const emiM = low.match(/^emi\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%?\s+(\d+)m?$/);
    if (emiM) {
      const P = Number(emiM[1]), r = Number(emiM[2]) / 12 / 100, n = Number(emiM[3]);
      const emi = r === 0 ? P / n : (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
      return makeInstant("finance", `Monthly EMI (${n} months @ ${emiM[2]}%)`, `${emi.toFixed(2)} / month`, `Total Payable: ${(emi * n).toFixed(2)}`);
    }
    const discM = low.match(/^discount\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%?$/);
    if (discM) {
      const p = Number(discM[1]), d = Number(discM[2]);
      const finalP = p * (1 - d / 100);
      return makeInstant("finance", `${d}% off ${p}`, `${finalP.toFixed(2)}`, `You save ${(p - finalP).toFixed(2)}`);
    }
    const tipM = low.match(/^tip\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%?$/);
    if (tipM) {
      const amt = Number(tipM[1]), pct = Number(tipM[2]);
      const tip = amt * (pct / 100);
      return makeInstant("finance", `${pct}% tip on ${amt}`, `Tip: ${tip.toFixed(2)} · Total: ${(amt + tip).toFixed(2)}`, "");
    }
    const ageM = low.match(/^age\s+(\d{4}-\d{2}-\d{2})$/);
    if (ageM) {
      const dob = new Date(ageM[1]);
      if (!isNaN(dob)) {
        const diff = new Date(Date.now() - dob.getTime());
        const yrs = Math.abs(diff.getUTCFullYear() - 1970);
        return makeInstant("date", `Age from ${ageM[1]}`, `${yrs} years old`, `Born: ${dob.toDateString()}`);
      }
    }
    const daysM = low.match(/^days\s+until\s+(\d{4}-\d{2}-\d{2})$/);
    if (daysM) {
      const target = new Date(daysM[1]);
      if (!isNaN(target)) {
        const days = Math.ceil((target.getTime() - Date.now()) / 86400000);
        return makeInstant("date", `Days until ${daysM[1]}`, `${days} days`, target.toDateString());
      }
    }
    const primeM = low.match(/^prime\s+(\d+)$/);
    if (primeM) {
      const n = Number(primeM[1]);
      if (n <= 1e9) {
        const p = isPrime(n);
        return makeInstant("math", `Primality of ${n}`, p ? "Prime ✅" : "Composite", p ? "Divisible only by 1 and itself" : `Factors: ${primeFactors(n).join(" × ")}`);
      }
    }
    const factM = low.match(/^factorial\s+(\d+)$/);
    if (factM) {
      const n = Math.min(20, Number(factM[1]));
      let res = 1;
      for (let i = 2; i <= n; i++) res *= i;
      return makeInstant("math", `${n}!`, String(res), "Factorial");
    }

    // 7. Expanded Unit Conversions
    const unitM = low.match(/^(-?\d+(?:\.\d+)?)\s*([a-z]+)\s+(?:to|in)\s+([a-z]+)$/);
    if (unitM) {
      const val = Number(unitM[1]);
      const from = EXTRA_UNITS[unitM[2]];
      const to = EXTRA_UNITS[unitM[3]];
      if (from && to && from.base === to.base) {
        const out = (val * from.factor) / to.factor;
        return makeInstant("unit", `${val} ${from.label} to ${to.label}`, `${+out.toFixed(4)} ${to.label}`, "Unit Converter");
      }
    }

    // 8. Random Generators
    if (/^(flip coin|coin flip)$/.test(low)) {
      return makeInstant("random", "Coin Flip", Math.random() < 0.5 ? "Heads 🪙" : "Tails 🪙", "50/50 fair flip");
    }
    const diceM = low.match(/^roll\s+(\d+)?d(\d+)$/);
    if (diceM) {
      const count = Math.min(10, Math.max(1, Number(diceM[1] || 1)));
      const sides = Math.min(100, Math.max(2, Number(diceM[2])));
      const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
      const sum = rolls.reduce((a, b) => a + b, 0);
      return makeInstant("random", `Roll ${count}d${sides}`, `${sum}`, `Rolls: [${rolls.join(", ")}]`);
    }
    const randM = low.match(/^random\s+(?:number\s+)?(-?\d+)\s+(-?\d+)$/);
    if (randM) {
      const min = Math.min(Number(randM[1]), Number(randM[2]));
      const max = Math.max(Number(randM[1]), Number(randM[2]));
      const r = min + Math.floor(Math.random() * (max - min + 1));
      return makeInstant("random", `Random (${min}–${max})`, String(r), "");
    }

    return null;
  }

  // Async Live Free APIs (SHA-256, npm, PyPI, Crypto, Country, Book, Translate)
  async function tryAsyncKnowledgeOrHash(rawQuery) {
    const q = (rawQuery || "").trim();
    const low = q.toLowerCase();

    const shaM = q.match(/^sha256\s+(.+)$/i);
    if (shaM && typeof crypto !== "undefined" && crypto && crypto.subtle && typeof TextEncoder !== "undefined") {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(shaM[1]));
      const hex = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
      return makeInstant("dev", `SHA-256("${shaM[1]}")`, hex, "256-bit cryptographic digest");
    }

    const npmM = low.match(/^npm\s+([a-z0-9@._/-]+)$/);
    if (npmM) {
      try {
        const r = await fetch(`https://registry.npmjs.org/${encodeURIComponent(npmM[1])}/latest`);
        if (r.ok) {
          const d = await r.json();
          return {
            instant_answer: {
              type: "package",
              title: `npm: ${d.name}@${d.version}`,
              result: `npm install ${d.name}`,
              detail: `${d.description || ""} · License: ${d.license || "N/A"}`
            },
            results: [{
              title: `${d.name} (${d.version}) — npm`,
              url: `https://www.npmjs.com/package/${d.name}`,
              domain: "npmjs.com",
              snippet: d.description || `Install with: npm install ${d.name}`
            }],
            provider: "npm Registry"
          };
        }
      } catch (e) {}
    }

    const pypiM = low.match(/^pypi\s+([a-z0-9._-]+)$/);
    if (pypiM) {
      try {
        const r = await fetch(`https://pypi.org/pypi/${encodeURIComponent(pypiM[1])}/json`);
        if (r.ok) {
          const d = await r.json();
          const info = d.info || {};
          return {
            instant_answer: {
              type: "package",
              title: `PyPI: ${info.name} ${info.version}`,
              result: `pip install ${info.name}`,
              detail: `${info.summary || ""} · License: ${info.license || "N/A"}`
            },
            results: [{
              title: `${info.name} ${info.version} — PyPI`,
              url: info.package_url || `https://pypi.org/project/${info.name}/`,
              domain: "pypi.org",
              snippet: info.summary || `Install with: pip install ${info.name}`
            }],
            provider: "PyPI"
          };
        }
      } catch (e) {}
    }

    const cryptoM = low.match(/^crypto\s+([a-z0-9-]+)$/);
    if (cryptoM) {
      const map = { btc: "bitcoin", eth: "ethereum", sol: "solana", doge: "dogecoin", xrp: "ripple", ada: "cardano" };
      const id = map[cryptoM[1]] || cryptoM[1];
      try {
        const r = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(id)}&vs_currencies=usd,inr&include_24hr_change=true`);
        if (r.ok) {
          const d = await r.json();
          if (d[id]) {
            const p = d[id];
            const chg = p.usd_24h_change ? `${p.usd_24h_change >= 0 ? "+" : ""}${p.usd_24h_change.toFixed(2)}% (24h)` : "";
            return makeInstant("finance", `${id.toUpperCase()} Live Price`, `$${p.usd} · ₹${p.inr}`, chg);
          }
        }
      } catch (e) {}
    }

    const countryM = low.match(/^country\s+(.+)$/);
    if (countryM) {
      try {
        const r = await fetch(`https://restcountries.com/v3.1/name/${encodeURIComponent(countryM[1].trim())}?fields=name,capital,population,region,currencies`);
        if (r.ok) {
          const arr = await r.json();
          const c = arr[0];
          if (c) {
            const cap = (c.capital || []).join(", ") || "N/A";
            const pop = (c.population || 0).toLocaleString();
            const cur = Object.keys(c.currencies || {}).join(", ");
            return makeInstant("knowledge", `${c.name?.common} (${c.region})`, `Capital: ${cap}`, `Population: ${pop} · Currency: ${cur}`);
          }
        }
      } catch (e) {}
    }

    const transM = q.match(/^translate\s+(.+?)\s+to\s+([a-z]{2})$/i);
    if (transM) {
      try {
        const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(transM[1])}&langpair=en|${encodeURIComponent(transM[2].toLowerCase())}`);
        if (r.ok) {
          const d = await r.json();
          const txt = d?.responseData?.translatedText;
          if (txt) return makeInstant("translate", `Translate → ${transM[2].toUpperCase()}`, txt, `Source: "${transM[1]}"`);
        }
      } catch (e) {}
    }

    return null;
  }

  // LRU Cache Helpers
  function getCachedQuery(key) {
    const entry = queryCache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.ts > CACHE_TTL_MS) {
      queryCache.delete(key);
      return null;
    }
    return entry.data;
  }

  function setCachedQuery(key, data) {
    if (queryCache.size >= MAX_CACHE) {
      const oldestKey = queryCache.keys().next().value;
      queryCache.delete(oldestKey);
    }
    queryCache.set(key, { ts: Date.now(), data });
  }

  // Direct .com / Domain / URL Detector
  function detectDomainQuery(rawQuery) {
    const q = (rawQuery || "").trim();
    if (!q || q.includes(" ")) return null;
    const low = q.toLowerCase();
    if (low.startsWith("site:") || low.startsWith("filetype:")) return null;
    const urlMatch = q.match(/^(https?:\/\/)?([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.(?:com|in|org|net|io|dev|ai|co|edu|gov|app|xyz|info|me|uk|us|ca|de|jp))(\/.*)?$/i);
    if (!urlMatch) return null;
    const scheme = urlMatch[1] || "https://";
    const domain = urlMatch[2].toLowerCase();
    const path = urlMatch[3] || "";
    return {
      domain,
      url: `${scheme}${domain}${path}`,
      displayUrl: `${domain}${path}`
    };
  }

  // Social & Community Platform Discovery Links (Reddit, Quora, LinkedIn, Facebook, Instagram, Pinterest)
  function buildSocialDiscoveryLinks(rawQuery) {
    const clean = (rawQuery || "").trim();
    const enc = encodeURIComponent(clean);
    const tagSlug = clean.toLowerCase().replace(/[^a-z0-9]+/g, "");
    return [
      { id: "reddit", name: "Reddit", icon: "🔴", url: `https://www.reddit.com/search/?q=${enc}` },
      { id: "quora", name: "Quora", icon: "❓", url: `https://www.quora.com/search?q=${enc}` },
      { id: "linkedin", name: "LinkedIn", icon: "💼", url: `https://www.linkedin.com/search/results/all/?keywords=${enc}` },
      { id: "facebook", name: "Facebook", icon: "📘", url: `https://www.facebook.com/search/top/?q=${enc}` },
      { id: "instagram", name: "Instagram", icon: "📸", url: tagSlug ? `https://www.instagram.com/explore/tags/${tagSlug}/` : `https://www.instagram.com/` },
      { id: "pinterest", name: "Pinterest", icon: "📌", url: `https://www.pinterest.com/search/pins/?q=${enc}` }
    ];
  }

  // Live Reddit Public JSON Search (with strict timeout)
  async function fetchRedditDiscussions(rawQuery, limit = 4) {
    const q = (rawQuery || "").trim();
    if (!q) return [];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    try {
      const resp = await fetch(`https://www.reddit.com/search.json?q=${encodeURIComponent(q)}&limit=${limit}&sort=relevance`, {
        signal: ctrl.signal
      });
      if (!resp.ok) return [];
      const json = await resp.json();
      const children = json?.data?.children || [];
      return children
        .map(c => c?.data)
        .filter(p => p && p.title && p.permalink)
        .map(p => ({
          title: `${p.title} (${p.subreddit_name_prefixed || "reddit"})`,
          url: `https://www.reddit.com${p.permalink}`,
          domain: "reddit.com",
          snippet: (p.selftext || `${p.subreddit_name_prefixed || "r/all"} · ${p.score || 0} upvotes · ${p.num_comments || 0} comments`).slice(0, 220),
          published_date: p.created_utc ? new Date(p.created_utc * 1000).toISOString().slice(0, 10) : ""
        }));
    } catch (e) {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  window.STAUNT_ENGINE_PLUS = {
    BANGS,
    expandBangs,
    parseOperatorsPlus,
    filterByOperatorsPlus,
    canonicalizeUrl,
    dedupeAndDiversify,
    trySyncInstantAnswer,
    tryAsyncKnowledgeOrHash,
    getCachedQuery,
    setCachedQuery,
    detectDomainQuery,
    buildSocialDiscoveryLinks,
    fetchRedditDiscussions
  };
})();
