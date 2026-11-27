# Google Play Store — Submission & Compliance Guide (STAUNT)

## 1. Store Overview & Eligibility
- **Platform:** Google Play Console
- **Account Type:** Verified Developer Account (Personal or Organization).
  - Personal accounts created after Nov 13, 2023 require a 14-day closed testing period with at least 20 opted-in testers before production access is unlocked.
  - Organization accounts require a valid D-U-N-S number and organization verification.
- **Registration Fee:** $25 USD (one-time).
- **Target OS:** Android 8.0 (API 26) through Android 14+ (API 34).

## 2. Package Specifications
- **Artifact:** Android App Bundle (`.aab`) — `STAUNT-2.0.2-Android.aab`
- **Package ID:** `com.staunt.browser`
- **Version Code:** `2`
- **Version Name:** `2.0.2`
- **Target SDK:** `34` (Strict Google Play mandate)
- **Minimum SDK:** `26`
- **Signing Scheme:** Play App Signing with upload key (`staunt-release`).
- **File Size:** 4.67 MB (Well below the 150 MB Play Feature Delivery limit).

## 3. Required Store Listing Assets
- **App Title:** `STAUNT Browser Ultra` (<= 30 characters)
- **Short Description:** `Fast, secure, and private browser with integrated sovereign search and zero tracking.` (<= 80 characters)
- **Full Description:** Detailed in `distribution/store_listings/en-US/listing.json` (<= 4000 characters)
- **App Icon:** 512 x 512 px PNG, 32-bit color, max 1024 KB.
- **Feature Graphic:** 1024 x 500 px PNG or JPEG, max 15 MB.
- **Screenshots:**
  - Phone: Minimum 2, maximum 8 (16:9 or 9:16 aspect ratio, min 1080px).
  - 7-inch Tablet: Minimum 1 screenshot (min 1080px).
  - 10-inch Tablet: Minimum 1 screenshot (min 1080px).
- **Category:** Communication / Tools.

## 4. Policy & Security Compliance Checklist
- [x] **Cleartext Traffic Policy:** `android:usesCleartextTraffic="false"` and `network_security_config.xml` strictly enforce HTTPS.
- [x] **TLS Interception:** No `handler.proceed()` bypasses in `onReceivedSslError`.
- [x] **Bridge Security:** `StauntWebAppInterface` enforces `isTrustedCaller()` origin validation.
- [x] **Data Safety Form:** Declared zero remote data collection, zero third-party tracking, zero device fingerprinting.
- [x] **Permissions Declaration:** Camera, Microphone, and Location are declared with `neverForLocation` / foreground usage rationales and prompted exclusively on user demand via standard OS dialogs.
- [x] **Target API Level:** Compliant with Google Play's requirement for targetSdk 34+.
- [x] **Families Policy:** App is not aimed at children under 13; declared general audience.

## 5. Submission Step-by-Step
1. Log in to **Google Play Console** (`https://play.google.com/console`).
2. Navigate to **All apps** > **Create app**.
3. Fill App Name: `STAUNT Browser Ultra`, Default language: `English (United States)`, Free app, Accept declarations.
4. In **App content** section:
   - Privacy Policy: Set to `https://staunt.vercel.app/privacy`.
   - App access: All functionality available without restrictions.
   - Ads: Select "No, my app does not contain ads".
   - Content ratings: Complete IARC questionnaire (Rating: Everyone / PEGI 3).
   - Target audience: 18 and older / general.
   - Data safety: Complete according to `distribution/store_listings/privacy/data_safety_disclosures.json`.
5. In **Store presence** > **Main store listing**:
   - Upload 512x512 icon, 1024x500 feature graphic, and screenshots.
   - Paste Title, Short Description, and Full Description.
6. In **Production** (or **Closed testing**):
   - Upload `STAUNT-2.0.2-Android.aab`.
   - Enter Release Name `2.0.2`.
   - Paste Release Notes from `distribution/store_listings/en-US/listing.json`.
   - Save and click **Review and roll out release**.
