# STAUNT 2.0.2 — Privacy & Data Architecture

This document specifies the privacy architecture, local storage schema, and technical security boundaries implemented in STAUNT Browser.

---

## 1. Principles & Commitments
STAUNT is built with a local-first, minimal-data footprint philosophy:
* **Zero Analytics SDKs:** Neither the Windows desktop browser nor the Android application includes Google Analytics, Firebase Analytics, Mixpanel, Segment, or any other telemetry/metrics reporting library.
* **Zero Behavioral Profiling:** Browsing activity, open tabs, bookmarks, and search queries are never aggregated into advertising profiles or monetized.
* **Zero Automated Telemetry Pings:** STAUNT does not transmit periodic heartbeat pings, software diagnostic telemetry, or crash reports to remote servers without explicit user invocation.
* **Zero Forced Authentication:** Using STAUNT does not require creating an account, logging in, or syncing data with cloud servers.

---

## 2. Local Data Storage

All persistent user data is stored strictly locally on your physical machine or device within operating system-protected directories.

### Windows (`Staunt Browser Ultra`)
User profile data is stored exclusively in `%APPDATA%\staunt-browser\`:
* `staunt_credentials.json`: Password Vault v2 encrypted at rest with AES-256-GCM. Uses a 256-bit random Data Encryption Key wrapped via Scrypt KDF (if master password is set) or Windows DPAPI (`safeStorage`). Zero plaintext passwords or keys are written to disk.
* `staunt_history_vault.json`: Chronological browsing history entries.
* `staunt_bookmarks_vault.json`: User-saved bookmarks and folder tree.
* `staunt_downloads_vault.json`: File download records and states.
* `staunt_settings.json`: User preferences (theme, default search engine, ad block toggles, custom download folder).
* `window-state.json`: Window geometry and maximized state.

*Note: In Private/Incognito windows, history, cookies, and session data are held only in volatile memory and are purged upon window close.*

### Android (`Staunt Browser`)
User data is stored strictly in the private app sandbox (`/data/data/com.staunt.browser/databases/`):
* SQLite databases storing bookmarks and browsing history.
* Standard Android `SharedPreferences` storing local configuration.
* In Incognito mode, WebView data storage and history recording are disabled.

---

## 3. Network Requests & External Interactions

To browse the web, standard network requests are transmitted:

### A. Web Navigation
* When you navigate to a third-party website (e.g., `https://example.com`), your computer connects directly to that website's hosting server via standard HTTP/HTTPS.
* The destination website and network intermediaries (ISP, local Wi-Fi router) observe your standard public IP address and the domain you are visiting.

### B. Search Queries & Autocomplete
* By default, search queries entered into the address bar route to the STAUNT Sovereign Search engine (`https://staunt.vercel.app`).
* When typing in the address bar with autocomplete active, prefix queries are queried against `https://staunt.vercel.app/api/suggest?q=...` to fetch suggested search completions.
* These requests do not send persistent identifiers, advertising IDs, or authentication cookies.
* Users can switch their default search provider in Settings to any of 24 pre-configured engines or custom templates.

### C. Ad & Tracker Blocking
* **Windows:** The browser bundles `@ghostery/adblocker-electron` to intercept network requests locally before they are transmitted, filtering out known tracker domains, third-party cookies, and ad scripts based on standard blocklists.
* **Android:** The browser runs an in-process `AdBlockEngine` inside `shouldInterceptRequest` to prevent known tracking scripts and advertising resources from loading.

---

## 4. Process Isolation & Security Architecture

* **Context Isolation:** All Electron web views run with `contextIsolation: true`. Web scripts cannot access the internal JavaScript environment of preload or main processes.
* **Node Integration Disabled:** All web views run with `nodeIntegration: false`. Web pages cannot execute native operating system calls or Node.js APIs.
* **IPC Parameter Validation:** Preload scripts strictly validate and sanitize all argument types before transmission across the IPC boundary.
