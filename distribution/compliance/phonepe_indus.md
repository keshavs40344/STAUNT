# PhonePe Appstore (Indus Appstore) — Submission & Compliance Guide (STAUNT)

## 1. Store Overview & Eligibility
- **Platform:** PhonePe Indus Appstore Developer Portal (`https://developer.indusappstore.com`).
- **Account Type:** Individual or Organization.
- **Eligibility:** Free registration / Nominal onboarding. Requires Indian phone number authentication and PAN / GST / Passport KYC.
- **Primary Market:** India (English and 12 Indian regional languages).

## 2. Package Specifications
- **Artifact:** Android App Bundle (`STAUNT-2.0.2-Android.aab`) or APK (`STAUNT-2.0.2-Android.apk`).
- **Target SDK:** API 34 (Android 14).
- **Minimum SDK:** API 26 (Android 8.0).
- **Package ID:** `com.staunt.browser`.
- **Version Code:** `2`.
- **Version Name:** `2.0.2`.
- **Signing:** Release keystore with V1/V2 signature scheme verified.

## 3. Required Store Listing Assets
- **Languages Provided:**
  - English (`en-US`): See `distribution/store_listings/en-US/listing.json`
  - Hindi (`hi-IN`): See `distribution/store_listings/hi-IN/listing.json`
- **Icon:** 512 x 512 px PNG (square, no alpha transparency required on background).
- **Feature Graphic:** 1024 x 500 px banner.
- **Screenshots:** Minimum 3 mobile screenshots (1080x1920 or 1080x2400).
- **Category:** Tools / Communication.

## 4. Compliance & Policy Verification
- [x] **DPDP Act (Digital Personal Data Protection Act, 2023):** Zero unauthorized storage or transfer of user personal information. Local-only encrypted history and bookmarks.
- [x] **No Hidden Charges / Surcharges:** App is 100% free with no in-app purchases.
- [x] **Zero Malicious SDKs:** Zero untrusted third-party ad networks or tracking SDKs.
- [x] **Secure HTTPS Only:** Plaintext HTTP blocked via network security configuration.

## 5. Submission Step-by-Step
1. Access the **Indus Appstore Developer Console**.
2. Click **Add New App** > Select **Android App**.
3. Enter App Details (Name: `STAUNT Browser Ultra`, Package: `com.staunt.browser`).
4. Select Category: **Tools** > Subcategory: **Browser**.
5. Upload listing metadata:
   - Default English text from `distribution/store_listings/en-US/listing.json`.
   - Add Hindi localization from `distribution/store_listings/hi-IN/listing.json`.
6. Upload 512x512 icon and feature banner.
7. Upload `STAUNT-2.0.2-Android.aab` (or APK).
8. Enter Privacy Policy URL: `https://staunt.vercel.app/privacy`.
9. Submit for review.
