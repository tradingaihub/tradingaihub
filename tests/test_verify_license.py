"""License detection and curated-license override in scripts/verify.py (offline, no network).
Run: python3 -m unittest tests.test_verify_license"""
import contextlib, importlib.util, io, json, os, shutil, sys, tempfile, unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("verify_license_under_test", os.environ.get("VERIFY_PY") or os.path.join(ROOT, "scripts", "verify.py"))
V = importlib.util.module_from_spec(spec); spec.loader.exec_module(V)

# Short-form notice of the kind GitHub reports as NOASSERTION (structure of a real vendor LICENSE).
CC_BY_NOTICE = """Documentation and manifest in this repository
Copyright (c) 2026 Example Vendor

Licensed under the Creative Commons Attribution 4.0 International License (CC BY 4.0).
You may share and adapt this material for any purpose, provided you give appropriate credit.
Full text: https://creativecommons.org/licenses/by/4.0/legalcode

The hosted service and its source code are proprietary and are not covered by this license.
"""


class CreativeCommonsDetection(unittest.TestCase):
    def test_cc_by_4_short_notice(self):
        self.assertEqual(V.detect_license_text(CC_BY_NOTICE), "CC BY 4.0")

    def test_variants(self):
        cases = {
            "Creative Commons Attribution 4.0 International Public License": "CC BY 4.0",
            "Creative Commons Attribution-ShareAlike 4.0 International Public License": "CC BY-SA 4.0",
            "Creative Commons Attribution-NonCommercial 4.0 International Public License": "CC BY-NC 4.0",
            "Creative Commons Attribution-NoDerivatives 4.0 International Public License": "CC BY-ND 4.0",
            "Creative Commons Attribution-NonCommercial-ShareAlike 3.0 Unported": "CC BY-NC-SA 3.0",
            "Creative Commons Attribution-NonCommercial-NoDerivs 3.0 Unported": "CC BY-NC-ND 3.0",
            "SPDX-License-Identifier: CC-BY-SA-4.0": "CC BY-SA 4.0",
            "CC0 1.0 Universal\nThe person who associated a work with this deed has dedicated the work to the public domain": "CC0 1.0",
        }
        for text, want in cases.items():
            with self.subTest(text=text[:50]):
                self.assertEqual(V.detect_license_text(text), want)

    def test_existing_licenses_unchanged(self):
        cases = {
            "MIT License\n\nPermission is hereby granted, free of charge, to any person": "MIT",
            "Apache License\nVersion 2.0, January 2004": "Apache-2.0",
            "GNU AFFERO GENERAL PUBLIC LICENSE Version 3": "AGPL-3.0",
            "GNU GENERAL PUBLIC LICENSE Version 3": "GPL-3.0",
            "Redistribution and use in source and binary forms, with or without modification": "BSD-3-Clause",
            "Mozilla Public License Version 2.0": "MPL-2.0",
            "This is free and unencumbered software released into the public domain.": "Unlicense",
            "ISC License": "ISC",
            "Copyright 2026 Example. All rights reserved.": "Other (see repo)",
        }
        for text, want in cases.items():
            with self.subTest(text=text[:40]):
                self.assertEqual(V.detect_license_text(text), want)


class CuratedLicense(unittest.TestCase):
    def test_curated_value(self):
        self.assertEqual(V.curated_license({"license": "CC BY 4.0"}), "CC BY 4.0")
        self.assertIsNone(V.curated_license({}))
        self.assertIsNone(V.curated_license({"license": "  "}))
        self.assertIsNone(V.curated_license({"license": None}))


class VerifyRunKeepsCuratedLicense(unittest.TestCase):
    """Runs verify.main() against a scratch copy of data/, with every network call stubbed."""

    def run_verify(self, detected):
        tmp = tempfile.mkdtemp(prefix="verify-license-")
        self.addCleanup(shutil.rmtree, tmp, True)
        os.makedirs(os.path.join(tmp, "data"))
        for f in ("seed.json", "tools.json", "changelog.json", "repo-transfers.json"):
            src = os.path.join(ROOT, "data", f)
            if os.path.exists(src): shutil.copy(src, os.path.join(tmp, "data", f))
        shutil.copytree(os.path.join(ROOT, "data", "history"), os.path.join(tmp, "data", "history"))
        current = {t["id"]: t for t in json.load(open(os.path.join(tmp, "data", "tools.json")))}

        def fake_safe_verify(t):
            v = json.loads(json.dumps((current.get(t["id"]) or {}).get("verification") or {"status": "verified", "checks": [], "issues": []}))
            if t["id"].startswith("fair-value-calculator"):
                v.setdefault("github", {})["license"] = detected
            return v

        env = {"VERIFY_INTERNAL_DIR": os.path.join(tmp, "internal"), "VERIFY_SNAPSHOT": "0"}
        with mock.patch.object(V, "ROOT", tmp), mock.patch.object(V, "safe_verify", side_effect=fake_safe_verify), \
             mock.patch.object(V, "get", side_effect=AssertionError("network disabled in test")), \
             mock.patch.dict(os.environ, env), mock.patch.object(sys, "argv", ["verify.py"]), \
             contextlib.redirect_stdout(io.StringIO()):
            V.main()
        return {t["id"]: t for t in json.load(open(os.path.join(tmp, "data", "tools.json")))}

    def test_detected_other_does_not_revert_curated_cc_by(self):
        out = self.run_verify("Other (see repo)")
        self.assertEqual(out["fair-value-calculator-skills"]["license"], "CC BY 4.0")
        self.assertEqual(out["fair-value-calculator-mcp"]["license"], "Other (see repo)")

    def test_detected_cc_by_keeps_curated_values(self):
        out = self.run_verify("CC BY 4.0")
        self.assertEqual(out["fair-value-calculator-skills"]["license"], "CC BY 4.0")
        # The shared repo LICENSE covers the docs/manifest only; the hosted MCP service is proprietary.
        self.assertEqual(out["fair-value-calculator-mcp"]["license"], "Other (see repo)")

    def test_uncurated_entries_still_follow_detection(self):
        seed = {t["id"]: t for t in json.load(open(os.path.join(ROOT, "data", "seed.json")))}
        curated = {i for i, t in seed.items() if V.curated_license(t)}
        self.assertEqual(curated, {"fair-value-calculator-skills", "fair-value-calculator-mcp", "briefcase-mcp"})
        before = {t["id"]: t.get("license") for t in json.load(open(os.path.join(ROOT, "data", "tools.json")))}
        out = self.run_verify("Other (see repo)")
        changed = [i for i in before if i not in curated and before[i] != out[i].get("license")]
        self.assertEqual(changed, [])

    def test_detection_through_gh_info(self):
        """gh_info falls back to the LICENSE text when GitHub reports NOASSERTION."""
        api_repo = {"html_url": "https://github.com/example/vendor", "stargazers_count": 0, "archived": False,
                    "pushed_at": "2026-12-01T00:00:00Z", "owner": {"login": "example"}, "name": "vendor",
                    "license": {"spdx_id": "NOASSERTION"}}
        def fake_raw(owner, name, path):
            return CC_BY_NOTICE if path == "LICENSE" else None
        with mock.patch.object(V, "api", return_value=api_repo), mock.patch.object(V, "raw", side_effect=fake_raw):
            g, _, _ = V.gh_info("https://github.com/example/vendor")
        self.assertEqual(g["license"], "CC BY 4.0")


if __name__ == "__main__":
    unittest.main()
