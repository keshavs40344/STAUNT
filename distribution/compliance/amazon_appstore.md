# Amazon Appstore — Submission & Compliance Guide (STAUNT)

## 1. Store Overview & Eligibility
- **Platform:** Amazon Developer Console (`https://developer.amazon.com/apps-and-games`).
- **Account Type:** Amazon Developer Account (Free registration).
- **Target Devices:** Amazon Fire Tablets, Fire TV (where navigation permitted), and third-party Android devices.

## 2. Package Specifications
- **Artifact:** Universal Release APK — `STAUNT-2.0.2-Android.apk`.
- **Package ID:** `com.staunt.browser`.
- **Target SDK:** 34.
- **Minimum SDK:** 26.
- **Fire OS Compatibility:** Verified compatible with Fire OS 7, Fire OS 8, and standard Android.

## 3. Required Store Listing Assets
- **Title:** `STAUNT Browser Ultra`.
- **Icon:** 512 x 512 px PNG (no transparent background).
- **Screenshots:** Minimum 3, maximum 10 (aspect ratio 16:9 or 9:16).
- **Short Description:** Up to 1200 characters.
- **Full Description:** Detailed feature list.

## 4. Policy & Amazon Compliance Checklist
- [x] **Zero Google Play Services Dependency:** STAUNT runs with standard Android WebKit/WebView and does not fail on Amazon Fire OS due to missing Google Play Services.
- [x] **No Unsupported Hardware APIs:** App operates with or without physical camera/sensors.
- [x] **Clean Content Rating:** General audience utility.

## 5. Submission Step-by-Step
1. Log in to **Amazon Developer Console**.
2. Click **Add a New App** > Select **Android**.
3. Fill App Title: `STAUNT Browser Ultra`, Category: **Web Browsers**.
4. Upload `STAUNT-2.0.2-Android.apk` into **App Files**.
5. Amazon automated pre-submission testing will execute (checks for crashes, memory leaks, and DRM).
6. Fill in **Description**, **Images & Multimedia** (Icon + Screenshots).
7. In **Content Rating**, complete the questionnaire.
8. Submit App.
