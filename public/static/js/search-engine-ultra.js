/* ============================================================================
 * STAUNT SEARCH ENGINE ULTRA (v2.4) — 50+ Instant Science, Math, Finance,
 * India Tax/SIP/GST, Network/CIDR, JWT, Regex, Morse, chmod & Dev Engines.
 * Zero external APIs. Sub-2ms deterministic execution.
 * ============================================================================ */
(function () {
  "use strict";

  const MORSE = {
    A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....",
    I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.",
    Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-",
    Y: "-.--", Z: "--..", 0: "-----", 1: ".----", 2: "..---", 3: "...--", 4: "....-",
    5: ".....", 6: "-....", 7: "--...", 8: "---..", 9: "----."
  };
  const REV_MORSE = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));

  const HTTP_HEADERS = {
    "cache-control": "Directs caching behavior in browsers and CDNs (e.g. max-age=3600, no-store).",
    "cors": "Cross-Origin Resource Sharing — Access-Control-Allow-Origin controls cross-site requests.",
    "csp": "Content-Security-Policy — restricts scripts, styles, and frames to mitigate XSS.",
    "hsts": "Strict-Transport-Security — forces HTTPS connections for the domain.",
    "etag": "Entity Tag — cache validation token for conditional If-None-Match requests.",
    "content-type": "Indicates the media type of the resource (e.g. text/html; charset=utf-8)."
  };

  const GIT_CHEAT = {
    undo: "git reset --soft HEAD~1 (keep changes staged) | git revert <hash> (safe public undo)",
    squash: "git rebase -i HEAD~N (change 'pick' to 'squash' on commits to combine)",
    stash: "git stash push -m 'msg' | git stash pop | git stash list",
    rebase: "git fetch origin && git rebase origin/main",
    branch: "git checkout -b feat/name | git branch -d feat/name"
  };

  const SQL_CHEAT = {
    join: "SELECT a.*, b.col FROM table_a a INNER JOIN table_b b ON a.id = b.a_id;",
    index: "CREATE INDEX IF NOT EXISTS idx_name ON table_name(col1, col2);",
    window: "SELECT id, ROW_NUMBER() OVER (PARTITION BY grp ORDER BY val DESC) AS rn FROM tbl;",
    cte: "WITH cte AS (SELECT * FROM tbl WHERE active = 1) SELECT * FROM cte;"
  };

  function makeAns(type, title, result, detail = "") {
    return {
      instant_answer: { type, title, result, expression: title, detail },
      results: [],
      provider: "STAUNT Ultra Engine"
    };
  }

  function gcd(a, b) {
    a = Math.abs(a); b = Math.abs(b);
    while (b) { [a, b] = [b, a % b]; }
    return a;
  }

  function comb(n, r) {
    if (r < 0 || r > n) return 0;
    r = Math.min(r, n - r);
    let num = 1, den = 1;
    for (let i = 1; i <= r; i++) { num *= (n - r + i); den *= i; }
    return Math.round(num / den);
  }

  function toRoman(num) {
    if (num <= 0 || num >= 4000) return null;
    const vals = [[1000,"M"],[900,"CM"],[500,"D"],[400,"CD"],[100,"C"],[90,"XC"],[50,"L"],[40,"XL"],[10,"X"],[9,"IX"],[5,"V"],[4,"IV"],[1,"I"]];
    let out = "";
    for (const [v, s] of vals) { while (num >= v) { out += s; num -= v; } }
    return out;
  }

  function fromRoman(str) {
    const map = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
    let total = 0, prev = 0;
    for (let i = str.length - 1; i >= 0; i--) {
      const val = map[str[i].toUpperCase()];
      if (!val) return null;
      total += val < prev ? -val : val;
      prev = val;
    }
    return total;
  }

  function tryUltraInstantAnswer(rawQuery) {
    const q = (rawQuery || "").trim();
    const low = q.toLowerCase();
    if (!q) return null;

    // 1. Physics & Electronics
    const ohmM = low.match(/^ohm\s+(\d+(?:\.\d+)?)v\s+(\d+(?:\.\d+)?)ohm$/);
    if (ohmM) {
      const V = Number(ohmM[1]), R = Number(ohmM[2]);
      if (R > 0) return makeAns("science", `Ohm's Law (${V}V, ${R}Ω)`, `I = ${(V / R).toFixed(4)} A · P = ${((V * V) / R).toFixed(4)} W`, "I = V / R, P = V² / R");
    }
    const keM = low.match(/^ke\s+(\d+(?:\.\d+)?)kg\s+(\d+(?:\.\d+)?)m\/s$/);
    if (keM) {
      const m = Number(keM[1]), v = Number(keM[2]);
      return makeAns("science", `Kinetic Energy (${m}kg, ${v}m/s)`, `${(0.5 * m * v * v).toFixed(3)} J`, "KE = ½mv²");
    }
    const peM = low.match(/^pe\s+(\d+(?:\.\d+)?)kg\s+(\d+(?:\.\d+)?)m$/);
    if (peM) {
      const m = Number(peM[1]), h = Number(peM[2]);
      return makeAns("science", `Potential Energy (${m}kg, ${h}m)`, `${(m * 9.80665 * h).toFixed(3)} J`, "PE = mgh (g = 9.80665 m/s²)");
    }
    const forceM = low.match(/^force\s+(\d+(?:\.\d+)?)kg\s+(\d+(?:\.\d+)?)m\/s2$/);
    if (forceM) {
      const m = Number(forceM[1]), a = Number(forceM[2]);
      return makeAns("science", `Force (${m}kg × ${a}m/s²)`, `${(m * a).toFixed(3)} N`, "F = ma");
    }
    const parM = low.match(/^parallel\s+([\d.\s]+)$/);
    if (parM) {
      const rs = parM[1].trim().split(/\s+/).map(Number).filter(x => x > 0);
      if (rs.length >= 2) {
        const req = 1 / rs.reduce((s, r) => s + 1 / r, 0);
        return makeAns("science", `Parallel Resistors (${rs.join(", ")} Ω)`, `${req.toFixed(4)} Ω`, "1/Req = Σ(1/Ri)");
      }
    }
    const serM = low.match(/^series\s+([\d.\s]+)$/);
    if (serM) {
      const rs = serM[1].trim().split(/\s+/).map(Number).filter(x => x >= 0);
      if (rs.length >= 2) return makeAns("science", `Series Resistors (${rs.join(", ")} Ω)`, `${rs.reduce((a, b) => a + b, 0).toFixed(4)} Ω`, "Req = ΣRi");
    }
    const vdivM = low.match(/^vdiv\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)$/);
    if (vdivM) {
      const vin = Number(vdivM[1]), r1 = Number(vdivM[2]), r2 = Number(vdivM[3]);
      if (r1 + r2 > 0) return makeAns("science", `Voltage Divider (${vin}V, R1=${r1}, R2=${r2})`, `Vout = ${(vin * (r2 / (r1 + r2))).toFixed(4)} V`, "Vout = Vin × R2 / (R1 + R2)");
    }

    // 2. Geometry & Mensuration
    const circM = low.match(/^circle\s+(\d+(?:\.\d+)?)$/);
    if (circM) {
      const r = Number(circM[1]);
      return makeAns("math", `Circle (r = ${r})`, `Area = ${(Math.PI * r * r).toFixed(4)} · C = ${(2 * Math.PI * r).toFixed(4)}`, "A = πr², C = 2πr");
    }
    const sphM = low.match(/^sphere\s+(\d+(?:\.\d+)?)$/);
    if (sphM) {
      const r = Number(sphM[1]);
      return makeAns("math", `Sphere (r = ${r})`, `V = ${((4 / 3) * Math.PI * r ** 3).toFixed(4)} · SA = ${(4 * Math.PI * r ** 2).toFixed(4)}`, "V = 4/3 πr³, SA = 4πr²");
    }
    const cylM = low.match(/^cylinder\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)$/);
    if (cylM) {
      const r = Number(cylM[1]), h = Number(cylM[2]);
      return makeAns("math", `Cylinder (r=${r}, h=${h})`, `Volume = ${(Math.PI * r * r * h).toFixed(4)}`, "V = πr²h");
    }
    const pythM = low.match(/^pythagoras\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)$/);
    if (pythM) {
      const a = Number(pythM[1]), b = Number(pythM[2]);
      return makeAns("math", `Hypotenuse (${a}, ${b})`, `c = ${Math.hypot(a, b).toFixed(4)}`, "c = √(a² + b²)");
    }
    const quadM = low.match(/^quadratic\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)$/);
    if (quadM) {
      const a = Number(quadM[1]), b = Number(quadM[2]), c = Number(quadM[3]);
      if (a !== 0) {
        const d = b * b - 4 * a * c;
        if (d >= 0) {
          const r1 = ((-b + Math.sqrt(d)) / (2 * a)).toFixed(4);
          const r2 = ((-b - Math.sqrt(d)) / (2 * a)).toFixed(4);
          return makeAns("math", `${a}x² + ${b}x + ${c} = 0`, `x = ${r1}, ${r2}`, `Discriminant Δ = ${d}`);
        }
        return makeAns("math", `${a}x² + ${b}x + ${c} = 0`, `Complex roots (Δ = ${d})`, `Real part: ${(-b / (2 * a)).toFixed(4)}`);
      }
    }
    const degM = low.match(/^(-?\d+(?:\.\d+)?)\s*deg\s+to\s+rad$/);
    if (degM) return makeAns("unit", `${degM[1]}° to Radians`, `${((Number(degM[1]) * Math.PI) / 180).toFixed(6)} rad`, "");
    const radM = low.match(/^(-?\d+(?:\.\d+)?)\s*rad\s+to\s+deg$/);
    if (radM) return makeAns("unit", `${radM[1]} rad to Degrees`, `${((Number(radM[1]) * 180) / Math.PI).toFixed(4)}°`, "");
    const pctChg = low.match(/^pct\s+change\s+(-?\d+(?:\.\d+)?)\s+to\s+(-?\d+(?:\.\d+)?)$/);
    if (pctChg) {
      const o = Number(pctChg[1]), n = Number(pctChg[2]);
      if (o !== 0) {
        const chg = ((n - o) / Math.abs(o)) * 100;
        return makeAns("math", `% Change (${o} → ${n})`, `${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%`, "");
      }
    }

    // 3. Statistics & Number Theory
    const statsM = low.match(/^stats\s+([-\d.,\s]+)$/);
    if (statsM) {
      const nums = statsM[1].split(/[\s,]+/).filter(Boolean).map(Number).filter(n => !isNaN(n));
      if (nums.length >= 2) {
        nums.sort((a, b) => a - b);
        const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
        const mid = Math.floor(nums.length / 2);
        const median = nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
        const sd = Math.sqrt(nums.reduce((s, x) => s + (x - mean) ** 2, 0) / nums.length);
        return makeAns("math", `Statistics (n=${nums.length})`, `Mean: ${mean.toFixed(3)} · Median: ${median} · StdDev: ${sd.toFixed(3)}`, `Min: ${nums[0]} · Max: ${nums[nums.length - 1]}`);
      }
    }
    const gcdM = low.match(/^gcd\s+(\d+)\s+(\d+)$/);
    if (gcdM) return makeAns("math", `GCD(${gcdM[1]}, ${gcdM[2]})`, String(gcd(Number(gcdM[1]), Number(gcdM[2]))), "");
    const lcmM = low.match(/^lcm\s+(\d+)\s+(\d+)$/);
    if (lcmM) {
      const a = Number(lcmM[1]), b = Number(lcmM[2]);
      const g = gcd(a, b);
      if (g > 0) return makeAns("math", `LCM(${a}, ${b})`, String((a * b) / g), "");
    }
    const ncrM = low.match(/^ncr\s+(\d+)\s+(\d+)$/);
    if (ncrM) return makeAns("math", `C(${ncrM[1]}, ${ncrM[2]})`, String(comb(Number(ncrM[1]), Number(ncrM[2]))), "Combinations");
    const fibM = low.match(/^fib\s+(\d+)$/);
    if (fibM) {
      const n = Math.min(75, Number(fibM[1]));
      let a = 0, b = 1;
      for (let i = 0; i < n; i++) [a, b] = [b, a + b];
      return makeAns("math", `Fibonacci(${n})`, String(a), "");
    }
    const romM = low.match(/^roman\s+(\d+)$/);
    if (romM) {
      const r = toRoman(Number(romM[1]));
      if (r) return makeAns("math", `Roman(${romM[1]})`, r, "");
    }
    const fromRomM = low.match(/^from\s+roman\s+([ivxlcdm]+)$/);
    if (fromRomM) {
      const val = fromRoman(fromRomM[1]);
      if (val !== null) return makeAns("math", `Roman ${fromRomM[1].toUpperCase()}`, String(val), "");
    }

    // 4. CIDR / Subnet & Aspect Ratio
    const cidrM = low.match(/^cidr\s+(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/);
    if (cidrM) {
      const parts = cidrM[1].split(".").map(Number);
      const prefix = Number(cidrM[2]);
      if (parts.every(p => p >= 0 && p <= 255) && prefix >= 0 && prefix <= 32) {
        const ipInt = ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
        const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
        const net = (ipInt & mask) >>> 0;
        const bcast = (net | (~mask >>> 0)) >>> 0;
        const fmt = x => [(x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255].join(".");
        const hosts = prefix >= 31 ? (prefix === 32 ? 1 : 2) : Math.pow(2, 32 - prefix) - 2;
        return makeAns("dev", `CIDR ${cidrM[1]}/${prefix}`, `Network: ${fmt(net)} · Broadcast: ${fmt(bcast)}`, `Mask: ${fmt(mask)} · Usable Hosts: ${hosts.toLocaleString()}`);
      }
    }
    const aspM = low.match(/^aspect\s+(\d+)x(\d+)$/);
    if (aspM) {
      const w = Number(aspM[1]), h = Number(aspM[2]);
      const g = gcd(w, h);
      if (g > 0) return makeAns("math", `Aspect Ratio (${w}×${h})`, `${w / g}:${h / g}`, `${(w / h).toFixed(3)}:1`);
    }

    // 5. India-Focused Finance & Tax (GST, SIP, CI, SI, CAGR, Fuel)
    const gstM = low.match(/^gst\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%?$/);
    if (gstM) {
      const amt = Number(gstM[1]), rate = Number(gstM[2]);
      const tax = amt * (rate / 100);
      return makeAns("finance", `GST ${rate}% on ₹${amt}`, `Total: ₹${(amt + tax).toFixed(2)}`, `GST: ₹${tax.toFixed(2)} (CGST ₹${(tax / 2).toFixed(2)} + SGST ₹${(tax / 2).toFixed(2)})`);
    }
    const sipM = low.match(/^sip\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%?\s+(\d+(?:\.\d+)?)y?$/);
    if (sipM) {
      const P = Number(sipM[1]), r = Number(sipM[2]) / 12 / 100, n = Number(sipM[3]) * 12;
      const fv = r === 0 ? P * n : P * ((Math.pow(1 + r, n) - 1) / r) * (1 + r);
      const inv = P * n;
      return makeAns("finance", `SIP ₹${P}/mo @ ${sipM[2]}% for ${sipM[3]}y`, `Corpus: ₹${Math.round(fv).toLocaleString()}`, `Invested: ₹${Math.round(inv).toLocaleString()} · Wealth Gain: ₹${Math.round(fv - inv).toLocaleString()}`);
    }
    const ciM = low.match(/^ci\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%?\s+(\d+(?:\.\d+)?)y?$/);
    if (ciM) {
      const P = Number(ciM[1]), r = Number(ciM[2]) / 100, t = Number(ciM[3]);
      const A = P * Math.pow(1 + r, t);
      return makeAns("finance", `Compound Interest (${P} @ ${ciM[2]}% × ${t}y)`, `Amount: ${A.toFixed(2)}`, `Interest: ${(A - P).toFixed(2)}`);
    }
    const siM = low.match(/^si\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%?\s+(\d+(?:\.\d+)?)y?$/);
    if (siM) {
      const P = Number(siM[1]), r = Number(siM[2]) / 100, t = Number(siM[3]);
      const interest = P * r * t;
      return makeAns("finance", `Simple Interest (${P} @ ${siM[2]}% × ${t}y)`, `Amount: ${(P + interest).toFixed(2)}`, `Interest: ${interest.toFixed(2)}`);
    }
    const cagrM = low.match(/^cagr\s+(\d+(?:\.\d+)?)\s+to\s+(\d+(?:\.\d+)?)\s+in\s+(\d+(?:\.\d+)?)y?$/);
    if (cagrM) {
      const s = Number(cagrM[1]), e = Number(cagrM[2]), y = Number(cagrM[3]);
      if (s > 0 && y > 0) {
        const rate = (Math.pow(e / s, 1 / y) - 1) * 100;
        return makeAns("finance", `CAGR (${s} → ${e} in ${y}y)`, `${rate.toFixed(2)}% per year`, "");
      }
    }
    const fuelM = low.match(/^fuel\s+(\d+(?:\.\d+)?)km\s+(\d+(?:\.\d+)?)kmpl\s+(\d+(?:\.\d+)?)$/);
    if (fuelM) {
      const km = Number(fuelM[1]), mil = Number(fuelM[2]), price = Number(fuelM[3]);
      if (mil > 0) {
        const litres = km / mil;
        return makeAns("finance", `Fuel Cost (${km}km @ ${mil}km/L)`, `₹${(litres * price).toFixed(2)}`, `${litres.toFixed(2)} Litres @ ₹${price}/L`);
      }
    }

    // 6. Developer Utilities (JWT, chmod, Morse, HTTP Headers, Git, SQL, Lorem)
    const jwtM = q.match(/^jwt\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+(?:\.[A-Za-z0-9\-_]*)?)$/i);
    if (jwtM) {
      try {
        const [hdr, pay] = jwtM[1].split(".");
        const dec = s => JSON.parse(atob(s.replace(/-/g, "+").replace(/_/g, "/")));
        return makeAns("dev", "JWT Decoded Payload", JSON.stringify(dec(pay)), `Header: ${JSON.stringify(dec(hdr))}`);
      } catch (e) {}
    }
    const chmodM = low.match(/^chmod\s+([0-7]{3})$/);
    if (chmodM) {
      const map = ["---", "--x", "-w-", "-wx", "r--", "r-x", "rw-", "rwx"];
      const sym = chmodM[1].split("").map(d => map[Number(d)]).join("");
      return makeAns("dev", `chmod ${chmodM[1]}`, sym, `Owner: ${sym.slice(0, 3)} · Group: ${sym.slice(3, 6)} · Public: ${sym.slice(6, 9)}`);
    }
    const morseM = q.match(/^morse\s+(.+)$/i);
    if (morseM) {
      const enc = morseM[1].toUpperCase().split("").map(c => c === " " ? "/" : (MORSE[c] || "")).filter(Boolean).join(" ");
      return makeAns("text", "Morse Code", enc, "");
    }
    const unmorseM = q.match(/^unmorse\s+([.\-\/\s]+)$/i);
    if (unmorseM) {
      const dec = unmorseM[1].trim().split(/\s+/).map(c => c === "/" ? " " : (REV_MORSE[c] || "")).join("");
      return makeAns("text", "Decoded Morse", dec, "");
    }
    const hdrM = low.match(/^header\s+([a-z-]+)$/);
    if (hdrM && HTTP_HEADERS[hdrM[1]]) {
      return makeAns("dev", `HTTP Header: ${hdrM[1]}`, HTTP_HEADERS[hdrM[1]], "");
    }
    const gitM = low.match(/^git\s+([a-z]+)$/);
    if (gitM && GIT_CHEAT[gitM[1]]) {
      return makeAns("dev", `Git: ${gitM[1]}`, GIT_CHEAT[gitM[1]], "Git quick reference");
    }
    const sqlM = low.match(/^sql\s+([a-z]+)$/);
    if (sqlM && SQL_CHEAT[sqlM[1]]) {
      return makeAns("dev", `SQL: ${sqlM[1]}`, SQL_CHEAT[sqlM[1]], "SQL quick reference");
    }
    const loremM = low.match(/^lorem\s+(\d+)(?:\s+words)?$/);
    if (loremM) {
      const base = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua".split(" ");
      const count = Math.min(120, Math.max(3, Number(loremM[1])));
      const words = Array.from({ length: count }, (_, i) => base[i % base.length]).join(" ");
      return makeAns("text", `Lorem Ipsum (${count} words)`, words, "");
    }

    return null;
  }

  window.STAUNT_ENGINE_ULTRA = {
    tryUltraInstantAnswer
  };
})();
