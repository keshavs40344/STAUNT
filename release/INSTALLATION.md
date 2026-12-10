# STAUNT 2.0.2 — Installation & Verification Guide

This document provides step-by-step instructions for installing and verifying STAUNT Browser on Windows and Android.

---

## 1. Windows Installation (Staunt Browser Ultra)

### Step 1: Download the Installer
Download the official 64-bit setup package:
* **File:** `STAUNT-2.0.2-Windows-x64-Setup.exe` (or `Staunt Browser Ultra Setup 2.0.2.exe`)
* **Size:** ~111.4 MB (116,847,377 bytes)
* **Architecture:** 64-bit Windows 10 / Windows 11

### Step 2: Verify Checksum (Recommended)
Before executing the installer, verify that the downloaded binary is authentic and untampered:
1. Open PowerShell in the directory containing the downloaded file.
2. Run:
   ```powershell
   Get-FileHash -Algorithm SHA256 .\STAUNT-2.0.2-Windows-x64-Setup.exe
   ```
3. Confirm that the output matches:
   ```text
   CD4A75D727437CD79BF4BE78280D916AFA022218D35F9C1B46E68E681F8D9743
   ```

### Step 3: Run the Installer
1. Double-click `STAUNT-2.0.2-Windows-x64-Setup.exe`.
2. Follow the setup wizard prompts to select an installation location (defaults to `%LOCALAPPDATA%\Programs\Staunt Browser Ultra`).
3. Complete the installation. Desktop and Start Menu shortcuts will be created automatically.

### Notice Concerning Windows SmartScreen
Because this is an independent build that does not currently embed a commercial Authenticode EV code-signing certificate, Microsoft Defender SmartScreen may display an informational dialog stating:
> *"Windows protected your PC — Microsoft Defender SmartScreen prevented an unrecognized app from starting."*

**Guidance:**
* Verify the SHA-256 checksum first against the official release list above.
* If the hash matches, click **"More info"** and select **"Run anyway"**.

---

## 2. Android Installation (Staunt Browser)

### Step 1: Download the APK
Download the Android release package:
* **File:** `STAUNT-2.0.0-Android.apk`
* **Size:** ~4.28 MB (4,495,595 bytes)
* **Minimum Requirements:** Android 8.0 (API 26) or higher.

### Step 2: Verify Checksum (Recommended)
Verify the file hash before installation:
```bash
sha256sum STAUNT-2.0.0-Android.apk
```
Confirm the hash matches:
```text
b10b693e4db11c1a608e1994ab4076cb752e70822d34ce0452a5f4b28e7d70d1
```

### Step 3: Install
1. Transfer or download the APK to your Android device.
2. Allow installation from unknown sources for your browser/file manager if prompted.
3. Tap the file to install and open Staunt Browser.

## Android in-place updates

Stable Android builds of STAUNT check the repository's `android-stable` release
on launch. **Settings → Check for updates** checks immediately. When a newer APK
is available, download it from the update prompt and confirm Android's install
screen. The new version must have the same app ID and signing certificate.

To ship an update, increase Android's `versionCode` and `versionName` and run
**Publish signed Android update** on `main`. Configure the repository Actions
secrets `STAUNT_ANDROID_KEYSTORE_B64`, `STAUNT_ANDROID_KEYSTORE_PASSWORD` and
`STAUNT_ANDROID_KEY_PASSWORD` with the original release key. Set the repository
variable `STAUNT_ANDROID_KEY_ALIAS` if the alias differs from `staunt-release`.
The workflow verifies the published Android APK's signing certificate before
uploading. Preview APKs use a separate app ID.
