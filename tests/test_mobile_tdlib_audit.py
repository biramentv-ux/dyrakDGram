import importlib.util
import json
import pathlib
import struct
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "mobile_tdlib_audit", ROOT / "scripts/mobile_tdlib_audit.py")
assert spec and spec.loader
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class AuditTests(unittest.TestCase):
    def setUp(self):
        self.lock = json.loads((ROOT / "mobile/native/tdlib.lock.json").read_text())

    def test_source_is_pinned_and_all_abis_required(self):
        audit.validate_lock(self.lock)
        altered = json.loads(json.dumps(self.lock))
        altered["source"]["revision"] = "main"
        with self.assertRaises(ValueError):
            audit.validate_lock(altered)
        altered = json.loads(json.dumps(self.lock))
        altered["android"]["abis"] = ["arm64-v8a"]
        with self.assertRaises(ValueError):
            audit.validate_lock(altered)

    def test_machine_and_digest(self):
        with tempfile.TemporaryDirectory() as folder:
            path = pathlib.Path(folder) / "libtdjson.so"
            path.write_bytes(b"\x7fELF\x02\x01" + b"\x00" * 12 +
                             struct.pack("<H", 183) + b"\x00" * 4)
            self.assertEqual(audit.elf_machine(path), 183)
            self.assertEqual(len(audit.digest(path)), 64)

    def test_missing_binary_fails_closed(self):
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaisesRegex(ValueError, "Missing required ABI"):
                audit.audit_android(pathlib.Path(folder), self.lock)

    def test_real_readelf_needed_libraries_are_parsed_not_silently_skipped(self):
        from types import SimpleNamespace
        from unittest.mock import patch
        listing = (
            "Dynamic section at offset 0x10 contains 3 entries:\n"
            "  0x0000000000000001 (NEEDED) Shared library: [libc.so]\n"
            "  0x0000000000000001 (NEEDED) Shared library: [libcrypto.so]\n"
            "  0x0000000000000001 (NEEDED) Shared library: [libm.so]\n"
        )
        process = SimpleNamespace(returncode=0, stdout=listing, stderr="")
        with patch.object(audit.shutil, "which", return_value="/usr/bin/readelf"), \
             patch.object(audit.subprocess, "run", return_value=process):
            names = audit.required_shared_libraries(pathlib.Path("/tmp/test-lib.so"))
        self.assertEqual(names, {"libc.so", "libcrypto.so", "libm.so"})
        # libc.so/libm.so are system libraries, but unexpected libcrypto.so
        # must still block production unless independently bundled.
        self.assertEqual(names - audit.SYSTEM_ANDROID_SONAMES, {"libcrypto.so"})

    def test_provisional_sbom_marks_external_dependencies_unverified(self):
        data = audit.spdx(self.lock, [{
            "path": "arm64-v8a/libtdjson.so", "sha256": "a" * 64, "size": 24
        }])
        self.assertEqual(data["spdxVersion"], "SPDX-2.3")
        self.assertEqual(data["files"][0]["checksums"][0]["algorithm"], "SHA256")
        self.assertIn("PROVISIONAL", data["documentComment"])


if __name__ == "__main__":
    unittest.main()
