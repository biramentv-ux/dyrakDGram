"""Keep the C/C++ CodeQL scope gate honest as tracked native files evolve."""
import pathlib
import sys
import unittest

sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"scripts"))
from check_codeql_cpp_scope import tracked_cpp

class CodeQLScopeTest(unittest.TestCase):
    def test_detects_native_sources_and_headers(self):
        paths=["src/core.cpp","native/include/audio.hpp","ffi/bridge.c",
               "scripts/check_codeql_cpp_scope.py","README.md"]
        self.assertEqual(tracked_cpp(paths),paths[:3])
    def test_empty_tracked_scope_is_explicit(self):
        self.assertEqual(tracked_cpp(["Cargo.toml","mobile/lib/main.dart",
                                      "web/app/app.js","scripts/x.sh"]),[])
if __name__=="__main__":
    unittest.main()
