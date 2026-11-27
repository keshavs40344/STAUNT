# Microsoft Store — Submission & Compliance Guide (STAUNT)

## 1. Store Overview & Eligibility
- **Platform:** Microsoft Partner Center (`https://partner.microsoft.com/dashboard`).
- **Account Type:** Microsoft Developer Account ($19 USD one-time registration for individuals; standard enterprise registration for organizations).
- **Target OS:** Windows 10 Version 1809 (Build 17763) or higher, Windows 11 (x64).

## 2. Package Specifications
- **Artifact:** MSIX / AppX Package — `STAUNT-2.0.2-Windows-x64.msix` (or standalone installer submission).
- **Architecture:** x64.
- **Application ID:** `com.vastuda.stauntbrowser`.
- **Identity Name:** `VASTUDASovereignSystems.StauntBrowserUltra`.
- **Publisher Identity:** As registered in Microsoft Partner Center (e.g. `CN=...`).
- **Capabilities Declared:** `runFullTrust` (Required for Win32 Electron process bridge and local system hardware integration).

## 3. Required Store Listing Assets
- **Store Logos:**
  - Square 150x150 px logo (Medium tile)
  - Square 44x44 px logo (App list icon)
  - Store Logo 50x50 px
  - Wide 310x150 px logo
- **Screenshots:** Minimum 1 desktop screenshot (1366x768, 1920x1080, or higher).
- **Description:** Complete overview of browser capabilities.
- **Support Contact & Privacy Policy URL:** `https://staunt.vercel.app/privacy`.

## 4. Policy & Windows App Certification Kit (WACK) Checklist
- [x] **Supported API Tests:** App uses standard Chromium and Node.js APIs within Electron sandbox.
- [x] **Manifest Compliance:** Clean `AppxManifest.xml` with properly bounded capabilities and declarations.
- [x] **No Administrative Privilege Abuse:** App installs in per-user space without requiring UAC elevation for standard usage.
- [x] **Clean Uninstall:** When uninstalled via Windows Settings > Installed Apps, removes all application binaries and registrations cleanly.
- [x] **Security Mitigations:** Binary compiled with DEP (Data Execution Prevention) and ASLR (Address Space Layout Randomization).

## 5. Submission Step-by-Step
1. Log in to **Microsoft Partner Center**.
2. Click **Apps and games** > **New product** > **MSIX or PWA app** (or **Desktop application EXE/MSI**).
3. Reserve the app name: `Staunt Browser Ultra`.
4. In **Packages**:
   - Upload `STAUNT-2.0.2-Windows-x64.msix` (Microsoft Store automatically signs the package with the Store's trusted CA upon ingestion).
5. In **Properties**:
   - Category: **Productivity** / **Web Browsing**.
   - Privacy Policy URL: `https://staunt.vercel.app/privacy`.
6. In **Store listings**:
   - Paste English listing metadata from `distribution/store_listings/en-US/listing.json`.
   - Upload store visual assets and screenshots.
7. Click **Submit to the Store**.
