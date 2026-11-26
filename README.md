# STAUNT — Sovereign Search Engine & Native Browsers

Official repository containing the three core STAUNT products:
1. **STAUNT Search Engine**: Private, neural-augmented web discovery and search API.
2. **STAUNT Browser for Windows**: Native Chromium desktop browser built on Electron.
3. **STAUNT Browser for Android**: Fast, battery-efficient Android browser powered by hardware-accelerated WebView.

---

## 🏛️ System Architecture

```
                         STAUNT
                           │
             ┌─────────────┼─────────────┐
             │             │             │
          SEARCH         WINDOWS       ANDROID
          ENGINE         BROWSER        BROWSER
             │             │             │
          Web UI          EXE            APK
             │             │             │
             └─────────────┴─────────────┘
                           │
                     STAUNT Search API
```

---

## 📂 Repository Structure

```
STAUNT/
    search-engine/
        backend/       # Flask search backend, FTS5 BM25 retrieval, query engine
        frontend/      # Static assets & scripts
        templates/     # Search Web UI
        static/        # Icons, stylesheets, client JavaScript
        crawler/       # Discovery crawler, seed URLs, HTML parser
        index/         # SQLite/FTS5 persistent index storage
        tests/         # Automated unit & quality tests
        wsgi.py        # Production WSGI entry point (Waitress/Gunicorn)
        requirements.txt

    windows/
        desktop/       # Electron 45.4.1 & WebContentsView desktop application
        installer/     # Windows Setup installer and packaging scripts
        tests/         # Regression, resilience, and UI contract tests

    android/
        app/           # Native Kotlin Android application
        gradle/        # Gradle build scripts and properties
        tests/         # Android unit & parity checks

    release/           # Official release notes, installation guides, and SHA256 checksums
    docs/              # Architectural documentation & technical specifications
    README.md
    .gitignore
```

---

## 🚀 Products & Implementation Status

### 1. STAUNT Search Engine `[Implemented and verified]`
- **Search Interface**: Minimalist search-first interface with zero third-party tracking scripts or advertising widgets.
- **Backend Core**: Python Flask with SQLite/FTS5 full-text indexing, BM25 ranking, exact phrase matching, domain diversity damping, and AI query overviews.
- **Security Hardening**: Non-wildcard CORS, Content-Security-Policy (CSP), HTTPS support, and per-endpoint rate limiting returning HTTP 429.
- **Verified Endpoints**:
  - `GET /` — Minimalist Search Homepage
  - `GET /health` — High-speed JSON health probe
  - `GET /api/search?q={query}` — Search results API
  - `GET /api/suggest?q={prefix}` — Autocomplete query suggestions
  - `POST /api/overview` — Neural synthesis overview
  - `GET /download/windows` — Windows setup executable distribution
  - `GET /download/android` — Android APK package distribution

### 2. STAUNT Browser for Windows (Staunt Browser Ultra) `[Implemented and verified]`
- **Runtime**: Genuine Chromium core running on pinned Electron `45.4.1` (Chromium `156.0.8078.100`, Node `24.22.3`, V8 `15.6.75.57`) with multi-process architecture and `WebContentsView`.
- **Internal Automation & Self-Healing Engine**: Autonomous health tracking across 8 subsystems (`runtime`, `storage`, `vault`, `ipc`, `tabs`, `downloads`, `memory`, `recovery`), loop-prevented self-healing (max 3 retries in 5 minutes), atomic file writes, and corrupt data recovery with timestamped forensic copies (`*.corrupt.<timestamp>`).
- **Hardened Password Vault v2**: Authenticated **AES-256-GCM** credential encryption, random 256-bit DEK, Scrypt key derivation (`N=16384, r=8, p=1`), Windows DPAPI safeStorage fallback, locked-state fail-closed IPC boundaries, zero plaintext keys on disk, and failed-attempt throttling.
- **Tab Lifecycle & Safe Hibernation**: Tab management, pinning, grouping, tab search (`Ctrl+Shift+A`), split view, and safe memory hibernation that saves scroll position, preserves navigation state, and protects unsaved form inputs from being discarded.
- **Crash Recovery Guard**: `render-process-gone` monitoring, crash loop prevention, and actionable visual recovery cards.
- **Search Sovereignty**: 24 built-in global and privacy search engines with fully visible operational addresses, plus customizable `%s` search URL templates.
- **Living Ambient Interface**: 8 offline backdrop scenes (Living Sky, Mountain Escape, Aurora, Ocean Depths, Living Cosmos, Ambient Flow, Midnight Slate, Warm Cloud).

### 3. STAUNT Browser for Android `[Implemented and verified]`
- **Engine**: Hardware-accelerated Android System WebView with Kotlin app architecture.
- **Desktop Site Mode**: Per-tab toggleable Desktop Mode delivering Linux x86_64 Desktop Chrome User Agent with wide viewport.
- **Ad & Tracker Blocking**: In-process `AdBlockEngine` checking network requests against known tracking/ad host patterns before dispatch.
- **Local Privacy**: Local bookmarks, browsing history, and isolated incognito session support.

---

## 📦 Current Releases

### Windows Desktop (Version 2.0.2)
- **Status:** `[Implemented and verified]`
- **Package:** `release/STAUNT-2.0.2-Windows-x64-Setup.exe`
- **Architecture:** Windows 10 / Windows 11 (x64) NSIS Installer
- **File Size:** 116,847,377 bytes (~111.4 MB)
- **SHA-256 Checksum:** `cd4a75d727437cd79bf4be78280d916afa022218d35f9c1b46e68e681f8d9743`
- **Runtime:** Electron 45.4.1 (Chromium 156.0.8078.100, Node 24.22.3)

### Android Mobile (Version 2.0.0)
- **Status:** `[Implemented and verified]`
- **Package:** `release/STAUNT-2.0.0-Android.apk`
- **Architecture:** Android 8.0+ (API 26+)
- **File Size:** 4,495,595 bytes (~4.28 MB)
- **SHA-256 Checksum:** `b10b693e4db11c1a608e1994ab4076cb752e70822d34ce0452a5f4b28e7d70d1`

---

## 📋 Architectural Roadmap & Future Implementation Status

| Capability | Category | Implementation Status | Technical Summary |
| :--- | :--- | :--- | :--- |
| **AES-256-GCM Password Vault v2** | Security | **Implemented & verified** | Scrypt KDF, DPAPI wrapping, random DEK, zero plaintext |
| **Autonomous Self-Healing** | Reliability | **Implemented & verified** | 8 subsystems, loop prevention, atomic backups, crash guard |
| **Electron 45.4.1 Modernization** | Platform | **Implemented & verified** | Chromium 156, Node 24, contextIsolation, sandboxing |
| **Safe Tab Hibernation** | Performance | **Implemented & verified** | Preserves scroll offset & protects dirty form inputs |
| **Search Engine Matrix (24 engines)** | Sovereignty | **Implemented & verified** | Visible query URLs, custom `%s` template support |
| **Site Permissions Control** | Privacy | **Implemented & verified** | Origin-partitioned camera, mic, location & storage controls |
| **WebExtensions Support** | Extensions | **Planned** | Under architectural evaluation for future release |
| **P2P Encrypted Device Sync** | Sync | **Planned** | Zero-knowledge local device synchronization |
| **Widevine DRM Content** | Media | **Known limitation** | Proprietary Google DRM binaries not embedded in open build |
| **Cloud Cross-Device Sync** | Cloud | **Unsupported** | Local-first architecture; no remote tracking accounts |

---

## 🧪 Verification & Test Suites

Execute verification suites from the workspace directory:

```bash
# 1. Internal Automation & Self-Healing Regression Suite (14 Scenarios)
node windows/desktop/test_internal_automation_self_healing.js

# 2. Phase 11 Production Release Acceptance Suite (12 Contracts)
npx electron windows/desktop/test_phase11_release_acceptance.js

# 3. Production NSIS Installer & Packaging Lifecycle Suite
node windows/desktop/test_production_installer_lifecycle.js

# 4. Real-World E2E Daily Workflows Suite
node windows/desktop/test_realworld_e2e_workflows.js

# 5. Windows Desktop Native Integration Suite
node windows/desktop/test_windows_desktop_native.js

# 6. Universal Website & Web App Compatibility Suite
node windows/desktop/test_website_compatibility.js
```

---

## 📄 License & Attribution
&copy; 2026 STAUNT. Developed under Sovereign Open Standards.
