# Official Website & Direct Third-Party Distribution Guide (STAUNT)

## 1. Distribution Channels
1. **Official Portal:** `https://staunt.vercel.app/download`
2. **Direct Windows Installer:** `STAUNT-2.0.2-Windows-x64-Setup.exe` (111.43 MB)
3. **Direct Windows Portable Package:** `STAUNT-2.0.2-Windows-x64-Portable.zip` (153.40 MB)
4. **Direct Android Release APK:** `STAUNT-2.0.2-Android.apk` (4.29 MB)
5. **Windows Package Manager (Winget):** `winget install STAUNT.StauntBrowser`

## 2. Integrity Verification
Every release is paired with published cryptographic SHA-256 hashes in `release/SHA256SUMS.txt`:
```text
2e483c7fb694d81ef06374536d24840a297cf45da23570eb5089e4190da27df3  STAUNT-2.0.2-Android.apk
4b779b0ed8dfea8b9e7e240f9478ff1553b1bbc3c5d19027b1b021ca1a7f1661  STAUNT-2.0.2-Android.aab
cd4a75d727437cd79bf4be78280d916afa022218d35f9c1b46e68e681f8d9743  STAUNT-2.0.2-Windows-x64-Setup.exe
25c879916f97ec5513977e46a5ec2cc652ef9773024eec7e834f32747e21791e  STAUNT-2.0.2-Windows-x64.msix
214f612983b6c7c67601a6f3f1acfd3830132e9d09ed9c32e759d21dfc04ac09  STAUNT-2.0.2-Windows-x64-Portable.zip
```

## 3. Installer Arguments & Automation
- **Interactive Install:** Double-click `STAUNT-2.0.2-Windows-x64-Setup.exe`
- **Silent Unattended Install:** `STAUNT-2.0.2-Windows-x64-Setup.exe /S`
- **Custom Installation Directory:** `STAUNT-2.0.2-Windows-x64-Setup.exe /S /D=C:\Path\To\Install`
- **Silent Uninstallation:** `Uninstall Staunt Browser Ultra.exe /S`

## 4. Winget Manifest Integration
Winget package manifest is formatted in `distribution/winget/`:
- `PackageIdentifier`: `VASTUDA.StauntBrowserUltra`
- `PackageVersion`: `2.0.2`
- `InstallerType`: `nullsoft` (NSIS)
- `InstallerUrl`: `https://github.com/keshavs40344/STAUNT/releases/download/v2.0.2/STAUNT-2.0.2-Windows-x64-Setup.exe`
- `InstallerSha256`: `cd4a75d727437cd79bf4be78280d916afa022218d35f9c1b46e68e681f8d9743`
