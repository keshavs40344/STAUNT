# STAUNT — Architectural Differentiation & Engineering Roadmap

**Document Status:** Living Technical Roadmap  
**Scope:** Windows Desktop & Android Mobile Browsers  

---

## 1. Executive Summary: Platform Differentiation

The modern web browser market is dominated by centralized platforms with commercial data priorities:
1. **Google Chrome**: Heavy integration with Google account services, telemetry transmission, and rollout of Manifest V3 declarative net request constraints.
2. **Microsoft Edge**: Deep integration with Windows diagnostic reporting, shopping sidebars, and default MSN content services.
3. **Apple Safari**: Limited to macOS and iOS ecosystems with restricted user customizability and paid search default agreements.

**STAUNT's Purpose:** To deliver an open, local-first browser built on principles of user sovereignty, transparent search routing, zero corporate telemetry, and resilient self-healing desktop architecture.

---

## 2. Technical Comparison Matrix

| Architectural Dimension | Google Chrome | Microsoft Edge | Apple Safari | **STAUNT Browser** | Status |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Telemetry & Metrics** | Centralized Google telemetry | Windows diagnostic reporting | Apple device diagnostics | **Zero Corporate Telemetry** | `[Implemented & verified]` |
| **Ad Blocker Engine** | Declarative Net Request (MV3) | Declarative Net Request (MV3) | Declarative WebKit rules | **In-Process Network Filter** | `[Implemented & verified]` |
| **Search Routing** | Defaults to Google | Defaults to Bing | Defaults to Google | **24 Engines with Visible URLs** | `[Implemented & verified]` |
| **Custom Search URLs** | Submenu configuration | Settings submenus | Limited configuration | **Direct `%s` URL Templates** | `[Implemented & verified]` |
| **Password Storage** | Google Account / Keychain | Microsoft Account / DPAPI | iCloud Keychain / Local | **Local AES-256-GCM + Scrypt** | `[Implemented & verified]` |
| **Tab Hibernation** | Memory Saver process discard | Sleeping Tabs | Background tab unload | **Form-Protected Deep Sleep** | `[Implemented & verified]` |
| **Self-Healing Automation** | Crash reporting to Google | Crash reporting to Microsoft | Crash reporting to Apple | **Local Loop-Prevented Repair** | `[Implemented & verified]` |
| **WebExtensions Support** | Chrome Web Store | Edge Add-ons | Safari Extensions | **Under Architectural Review** | `[Planned]` |
| **Encrypted P2P Device Sync** | Centralized Google Sync | Centralized Microsoft Sync | Centralized iCloud Sync | **Zero-Knowledge Local Sync** | `[Planned]` |
| **Widevine DRM Media** | Hardware/Software Widevine | Hardware/Software PlayReady | FairPlay Streaming | **Unsupported (No Proprietary DRM)** | `[Known limitation]` |

---

## 3. Core Architectural Pillars

### Pillar 1: Local-First Privacy & Zero Telemetry `[Implemented and verified]`
- **No Remote Reporting:** STAUNT collects zero user browsing logs, hardware identifiers, or heartbeat telemetry.
- **In-Process Ad & Tracker Blocking:** Uses `@ghostery/adblocker-electron` on Windows and a native network filter on Android to intercept tracking domains directly at the network layer.
- **Ephemeral Incognito:** Private browsing sessions operate entirely in memory. Closing an incognito window purges cookies, cache, and history immediately without writing residual data to disk.

### Pillar 2: Security & Hardened Storage `[Implemented and verified]`
- **Password Vault v2 Architecture:** Credentials encrypted at rest with AES-256-GCM using unique 96-bit nonces. The 256-bit Data Encryption Key (DEK) is protected via Scrypt KDF (with master password) or Windows DPAPI `safeStorage`.
- **Fail-Closed IPC:** All credential retrieval and auto-fill operations strictly enforce main-process vault lock state.
- **Context Isolation & Sandboxing:** Web views operate with `contextIsolation: true`, `sandbox: true`, and `nodeIntegration: false`.

### Pillar 3: Search Sovereignty `[Implemented and verified]`
- **24 Pre-Configured Search Engines:** Verified operational addresses for global, privacy, specialized, and developer search engines.
- **Auditable URLs:** All search queries preserve explicit URL visibility without hidden redirection.
- **Custom Templates:** Flexible `%s` and `{query}` template support.

### Pillar 4: Autonomous Diagnostics & Self-Healing `[Implemented and verified]`
- **Real-Time Subsystem Monitoring:** Event-driven tracking across 8 subsystems (`runtime`, `storage`, `vault`, `ipc`, `tabs`, `downloads`, `memory`, `recovery`).
- **Safe Recovery:** Restores corrupted JSON files from verified `.bak` snapshots, preserves unparseable files as `.corrupt.<timestamp>`, and prevents crash loops.

---

## 4. Engineering Milestones

### Current Milestone: Version 2.0.2 `[Completed]`
- Electron 45.4.1 modernization.
- Password Vault v2 with AES-256-GCM and Scrypt KDF.
- Internal Automation and Self-Healing Engine.
- Tab hibernation with form protection and scroll restoration.
- Safe unsubscribe listener bridges in `preload.js`.

### Future Milestone: WebExtensions Architecture `[Planned]`
- Investigate Manifest V2/V3 extension loading sandbox with granular per-extension permission firewalls.

### Future Milestone: P2P Encrypted Device Sync `[Planned]`
- Implement serverless zero-knowledge synchronization between Windows and Android devices over local Wi-Fi or WebRTC.
