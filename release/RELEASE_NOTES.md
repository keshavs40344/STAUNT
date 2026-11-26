# STAUNT Browser — Comprehensive Release History

This document details the official release history and changelogs for STAUNT Browser.

---

## STAUNT Browser v2.0.2
**Release Date:** November 2026  
**Status:** General Availability (Public Release)

### Key Improvements & Hardening
- **Internal Automation Engine**: Real-time health monitoring across 8 subsystems (`runtime`, `storage`, `vault`, `ipc`, `tabs`, `downloads`, `memory`, `recovery`) with an event-driven 45s low-overhead cadence.
- **Automated Safe Self-Healing**: Safe recovery with loop prevention (max 3 retries in 5 minutes). Automatically restores corrupt files from verified `.bak` copies, generates safe defaults with timestamped forensic backups (`*.corrupt.<timestamp>`), reconciles orphaned downloads, and recreates missing directories.
- **Password Vault v2 Architecture**:
  - Genuine AES-256-GCM authenticated encryption with 96-bit unique nonces per credential.
  - Random 256-bit Data Encryption Key (DEK).
  - Scrypt key derivation function (`N=16384, r=8, p=1, maxmem=32MB`) for master-password protection.
  - Windows DPAPI `safeStorage` wrapping fallback when no master password is set.
  - Strict fail-closed lock enforcement across all credential IPC channels (`get-credentials`, `save-credential`, `fill-credential`, etc.).
  - Memory zeroisation of active DEK buffers upon locking or application exit.
  - Failed-attempt progressive throttling to mitigate brute-force attacks.
- **Modern Desktop Runtime**: Pinned upgrade to **Electron 45.4.1** (Chromium 156.0.8078.100, Node 24.22.3, V8 15.6.75.57).
- **Tab Hibernation & Form Protection**:
  - Checks for active/unsaved form inputs before putting background tabs to sleep.
  - Preserves scroll position and navigation state before unloading views.
  - Automatically restores scroll offset upon tab waking.
- **Crash Recovery Guard**: Detects repeated renderer crashes, prevents infinite reload loops, and provides actionable visual recovery cards.
- **Preload Listener Safety**: Event subscription bridges in `preload.js` now return safe unsubscribe functions to prevent memory leaks.
- **Settings UI**: Added Autonomous Diagnostics & System Health dashboard with 8 live subsystem status indicators and report export controls.

### Artifacts & Checksums
- **Windows Package:** `release/STAUNT-2.0.2-Windows-x64-Setup.exe`
- **Windows File Size:** 116,847,377 bytes (~111.4 MB)
- **Windows SHA-256:** `cd4a75d727437cd79bf4be78280d916afa022218d35f9c1b46e68e681f8d9743`

---

## STAUNT Browser v2.0.1
**Release Date:** October 2026  
**Status:** Superseded by v2.0.2

### Improvements
- Dynamic application version resolution in About dialog via Electron runtime API.
- Tab navigation resilience: automatic waking of hibernated background tabs prior to omnibox navigation.
- Navigational guard blocks dangerous schemes (`javascript:`, `vbscript:`, `chrome:`, `ms-appx:`).
- Fixed connection error card retry button navigation logic.
- Defense-in-depth IPC sender verification (`verifyIpcSender`) enforced across all navigation and vault channels.

### Artifacts & Checksums
- **Windows Package:** `release/STAUNT-2.0.1-Windows-x64-Setup.exe`
- **Windows SHA-256:** `b0c40b92f089df7fd15fe19d3548d17f49b1339de71bbd2dda814cd84da14a2f`

---

## STAUNT Browser v2.0.0
**Release Date:** September 2026  
**Status:** Initial GA Release

### Features
- Native multi-tab browsing with dynamic title resolution, favicon loading, tab closing/switching, and split-screen viewing.
- Navigation controls: Back, forward, reload, home, and intelligent omnibox address bar with 24 pre-configured search engines.
- Built-in Find-in-Page (`Ctrl+F`), zoom controls, and PDF export (`Ctrl+P`).
- Bookmarks management with Netscape HTML export and import.
- Android application with Kotlin architecture, grid tab switcher, desktop site toggle, and in-process ad blocking.

### Artifacts & Checksums
- **Windows Package:** `release/STAUNT-2.0.0-Windows-x64-Setup.exe`
- **Windows SHA-256:** `0a82170929fb91037ac8e90dca9ac729d0f82c780a8a32f21dd502eb368912d7`
- **Android Package:** `release/STAUNT-2.0.0-Android.apk`
- **Android File Size:** 4,495,595 bytes
- **Android SHA-256:** `b10b693e4db11c1a608e1994ab4076cb752e70822d34ce0452a5f4b28e7d70d1`
