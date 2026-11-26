# STAUNT 2.0.2 — Known Limitations & System Boundaries

This document truthfully specifies the verified technical, distribution, and functional boundaries of STAUNT Browser.

---

## 1. Distribution & Code Signing
* **Unsigned Windows Installer:** The Windows executable (`STAUNT-2.0.2-Windows-x64-Setup.exe`) is not signed with a commercial Microsoft Authenticode Extended Validation (EV) certificate. Consequently, Windows Defender SmartScreen may display an "Unknown Publisher" prompt on initial installation. Users must verify the SHA-256 hash and click "More info -> Run anyway".
* **Direct APK Distribution (Android):** The Android release (`STAUNT-2.0.0-Android.apk`) is distributed directly as an APK and is not currently published to Google Play Store. Users must permit installation from external sources.

---

## 2. Platform & Feature Boundaries
* **DRM & Widevine Protected Media:** Proprietary Google Widevine DRM binaries are not embedded in open Electron builds. Streaming platforms requiring hardware-enforced Widevine DRM (such as Netflix or Spotify Web Player) are not supported.
* **Chrome Web Store Extensions:** Browser extensions (`.crx` / WebExtensions) from the Google Chrome Web Store are not supported.
* **Cross-Device Cloud Sync:** STAUNT operates strictly as a local-first browser. There is no remote account server or centralized cloud synchronization of tabs, bookmarks, or passwords across devices.
* **Network Anonymity:** STAUNT is not an anonymizing proxy or Tor onion router. While third-party ad and tracker requests are blocked in-process, your internet service provider (ISP) and visited destination servers observe your standard public IP address during network traffic.
* **Android Download Directory:** On Android 10 and higher, file downloads are routed through the Android system `DownloadManager` in compliance with Scoped Storage. Custom user-defined absolute directory paths are not available on Android.
