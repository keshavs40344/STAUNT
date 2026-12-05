#!/usr/bin/env python3
"""
Unit and Integration Tests for STAUNT Distribution & Release Engine
"""

import os
import sys
import json
import unittest

ENGINE_DIR = os.path.dirname(os.path.abspath(__file__))
if ENGINE_DIR not in sys.path:
    sys.path.insert(0, ENGINE_DIR)

from distribution_engine import (
    ReleaseEngine,
    compute_sha256,
    inspect_windows_pe,
    inspect_zip_container,
    STATUS_NOT_ELIGIBLE,
    STATUS_NOT_IMPLEMENTED,
    STATUS_BUILD_READY,
    STATUS_SUBMISSION_READY,
    STATUS_SUBMITTED,
    STATUS_IN_REVIEW,
    STATUS_APPROVED,
    STATUS_PUBLISHED,
    STATUS_REJECTED,
    STATUS_BLOCKED,
    PROJECT_ROOT,
    RELEASE_DIR,
    DIST_ROOT
)

VALID_STATUSES = {
    STATUS_NOT_ELIGIBLE,
    STATUS_NOT_IMPLEMENTED,
    STATUS_BUILD_READY,
    STATUS_SUBMISSION_READY,
    STATUS_SUBMITTED,
    STATUS_IN_REVIEW,
    STATUS_APPROVED,
    STATUS_PUBLISHED,
    STATUS_REJECTED,
    STATUS_BLOCKED
}


class TestDistributionEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = ReleaseEngine(PROJECT_ROOT)

    def test_01_all_release_artifacts_exist(self):
        """Verify all 5 target distribution binaries exist in release/."""
        expected_files = [
            "STAUNT-2.0.2-Android.apk",
            "STAUNT-2.0.2-Android.aab",
            "STAUNT-2.0.2-Windows-x64-Setup.exe",
            "STAUNT-2.0.2-Windows-x64.msix",
            "STAUNT-2.0.2-Windows-x64-Portable.zip"
        ]
        for fname in expected_files:
            fpath = os.path.join(RELEASE_DIR, fname)
            self.assertTrue(os.path.exists(fpath), f"Missing release artifact: {fname}")
            self.assertGreater(os.path.getsize(fpath), 1024 * 1024, f"Artifact abnormally small: {fname}")

    def test_02_artifact_validation_passes(self):
        """Verify the distribution engine validates all artifacts successfully."""
        results = self.engine.validate_artifacts()
        for key, res in results.items():
            self.assertEqual(res.get("status"), "VALIDATED", f"Artifact {key} failed validation: {res.get('error')}")
            self.assertTrue(res.get("size_ok"), f"Artifact {key} exceeds size threshold")
            self.assertEqual(len(res.get("sha256", "")), 64, f"Invalid SHA-256 for {key}")

    def test_03_windows_pe_header_valid(self):
        """Verify NSIS installer has valid MZ and PE headers."""
        exe_path = os.path.join(RELEASE_DIR, "STAUNT-2.0.2-Windows-x64-Setup.exe")
        pe_info = inspect_windows_pe(exe_path)
        self.assertTrue(pe_info["valid"], f"PE inspection failed: {pe_info.get('error')}")

    def test_04_android_apk_and_aab_containers_valid(self):
        """Verify APK and AAB internal container structures."""
        apk_path = os.path.join(RELEASE_DIR, "STAUNT-2.0.2-Android.apk")
        aab_path = os.path.join(RELEASE_DIR, "STAUNT-2.0.2-Android.aab")

        apk_info = inspect_zip_container(apk_path)
        self.assertTrue(apk_info["valid"])
        self.assertTrue(apk_info["is_apk"], "APK missing AndroidManifest or dex entries")

        aab_info = inspect_zip_container(aab_path)
        self.assertTrue(aab_info["valid"])
        self.assertTrue(aab_info["is_aab"], "AAB missing base/manifest entries")

    def test_05_msix_container_valid(self):
        """Verify Windows MSIX/AppX internal container structure."""
        msix_path = os.path.join(RELEASE_DIR, "STAUNT-2.0.2-Windows-x64.msix")
        msix_info = inspect_zip_container(msix_path)
        self.assertTrue(msix_info["valid"])
        self.assertTrue(msix_info["is_msix"], "MSIX missing AppxManifest or AppxBlockMap")

    def test_06_sha256sums_file_matches_artifacts(self):
        """Verify release/SHA256SUMS.txt contains exact matching hashes."""
        sums_file = os.path.join(RELEASE_DIR, "SHA256SUMS.txt")
        self.assertTrue(os.path.exists(sums_file))

        with open(sums_file, "r", encoding="utf-8") as f:
            lines = [line.strip() for line in f if line.strip()]

        hash_map = {}
        for line in lines:
            parts = line.split(maxsplit=1)
            if len(parts) == 2:
                hash_map[parts[1].strip()] = parts[0].strip().lower()

        artifacts = [
            "STAUNT-2.0.2-Android.apk",
            "STAUNT-2.0.2-Android.aab",
            "STAUNT-2.0.2-Windows-x64-Setup.exe",
            "STAUNT-2.0.2-Windows-x64.msix",
            "STAUNT-2.0.2-Windows-x64-Portable.zip"
        ]
        for art in artifacts:
            self.assertIn(art, hash_map, f"{art} missing from SHA256SUMS.txt")
            actual_hash = compute_sha256(os.path.join(RELEASE_DIR, art))
            self.assertEqual(hash_map[art], actual_hash, f"Hash mismatch for {art}")

    def test_07_all_stores_have_valid_status_vocabulary(self):
        """Verify every audited store target uses an approved status code."""
        artifacts = self.engine.validate_artifacts()
        stores = self.engine.audit_store_targets(artifacts)
        self.assertGreaterEqual(len(stores), 8, "Expected at least 8 distribution store targets")

        for store in stores:
            status = store.get("store_status")
            self.assertIn(status, VALID_STATUSES, f"Store {store['name']} has invalid status '{status}'")

    def test_08_store_listing_materials_complete(self):
        """Verify English and Hindi localized listing files exist and contain required keys."""
        en_listing_path = os.path.join(DIST_ROOT, "store_listings", "en-US", "listing.json")
        hi_listing_path = os.path.join(DIST_ROOT, "store_listings", "hi-IN", "listing.json")

        self.assertTrue(os.path.exists(en_listing_path), "English listing missing")
        self.assertTrue(os.path.exists(hi_listing_path), "Hindi listing missing")

        with open(en_listing_path, "r", encoding="utf-8") as f:
            en_data = json.load(f)
        with open(hi_listing_path, "r", encoding="utf-8") as f:
            hi_data = json.load(f)

        required_keys = ["app_name", "short_description", "full_description", "privacy_policy_url", "version_name", "release_notes"]
        for k in required_keys:
            self.assertIn(k, en_data, f"Missing key '{k}' in English listing")
            self.assertIn(k, hi_data, f"Missing key '{k}' in Hindi listing")
            self.assertTrue(len(en_data[k]) > 0)
            self.assertTrue(len(hi_data[k]) > 0)

        # Title <= 30 chars for Google Play
        self.assertLessEqual(len(en_data["app_name"]), 30)
        # Short description <= 80 chars
        self.assertLessEqual(len(en_data["short_description"]), 80)

    def test_09_iarc_and_data_safety_disclosures(self):
        """Verify IARC rating and Data Safety disclosures exist."""
        iarc_path = os.path.join(DIST_ROOT, "store_listings", "ratings", "iarc_rating_declaration.json")
        safety_path = os.path.join(DIST_ROOT, "store_listings", "privacy", "data_safety_disclosures.json")

        self.assertTrue(os.path.exists(iarc_path))
        self.assertTrue(os.path.exists(safety_path))

        with open(iarc_path, "r", encoding="utf-8") as f:
            iarc = json.load(f)
        self.assertEqual(iarc.get("rating_summary", {}).get("ESRB"), "Everyone")

        with open(safety_path, "r", encoding="utf-8") as f:
            safety = json.load(f)
        self.assertFalse(safety["google_play_data_safety"]["data_collection"])
        self.assertFalse(safety["google_play_data_safety"]["data_shared_with_third_parties"])

    def test_10_winget_manifests_valid(self):
        """Verify Windows Package Manager (Winget) YAML manifests exist."""
        winget_dir = os.path.join(DIST_ROOT, "winget")
        v_yaml = os.path.join(winget_dir, "VASTUDA.StauntBrowserUltra.version.yaml")
        i_yaml = os.path.join(winget_dir, "VASTUDA.StauntBrowserUltra.installer.yaml")
        l_yaml = os.path.join(winget_dir, "VASTUDA.StauntBrowserUltra.locale.en-US.yaml")

        self.assertTrue(os.path.exists(v_yaml))
        self.assertTrue(os.path.exists(i_yaml))
        self.assertTrue(os.path.exists(l_yaml))

        with open(i_yaml, "r", encoding="utf-8") as f:
            content = f.read()
            self.assertIn("077c2841bac0ab9c58731c46d7f33afb8d3d5fb8e379a38516759818a1fde676", content)
            self.assertIn("PackageVersion: 2.0.2", content)

    def test_11_release_manifest_generation(self):
        """Verify release manifest is generated and valid JSON."""
        manifest = self.engine.generate_manifest()
        self.assertEqual(manifest["version"], "2.0.2")
        self.assertEqual(manifest["version_code"], 2)
        self.assertIn("artifacts", manifest)
        self.assertIn("distribution_stores", manifest)
        self.assertTrue(manifest["human_approval_gate"]["required"])

    def test_12_store_graphical_assets_valid(self):
        """Verify store graphical assets exist and have compliant dimensions."""
        from PIL import Image
        assets_dir = os.path.join(DIST_ROOT, "assets")
        self.assertTrue(os.path.exists(assets_dir), "Assets directory missing")

        expected_assets = {
            "icon_512x512.png": (512, 512),
            "feature_graphic_1024x500.png": (1024, 500),
            "Square150x150Logo.png": (150, 150),
            "Square44x44Logo.png": (44, 44),
            "StoreLogo.png": (50, 50),
            "Wide310x150Logo.png": (310, 150),
            "SplashScreen.png": (620, 300)
        }

        for fname, expected_dims in expected_assets.items():
            fpath = os.path.join(assets_dir, fname)
            self.assertTrue(os.path.exists(fpath), f"Missing store graphical asset: {fname}")
            size_bytes = os.path.getsize(fpath)
            self.assertLessEqual(size_bytes, 1024 * 1024, f"Asset {fname} exceeds 1MB limit")

            with Image.open(fpath) as img:
                self.assertEqual(img.size, expected_dims, f"Dimension mismatch for {fname}: got {img.size}, expected {expected_dims}")

        # Feature graphic must not have alpha channel (required by Google Play Store)
        feat_path = os.path.join(assets_dir, "feature_graphic_1024x500.png")
        with Image.open(feat_path) as img:
            self.assertIn(img.mode, ("RGB", "L"), f"Feature graphic must not have alpha channel: mode is {img.mode}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
