"""Fail closed when required mobile/simulator workflows can be skipped by path filters."""
import pathlib
import re
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
def triggers(workflow):
    text=(ROOT/".github/workflows"/workflow).read_text(encoding="utf-8")
    return text.split("permissions:",1)[0]
class RequiredRoutingTests(unittest.TestCase):
    def test_mobile_and_apple_required_checks_run_on_every_main_sha_and_pr(self):
        for name in ("mobile.yml","apple-preview.yml"):
            head=triggers(name)
            with self.subTest(name=name):
                self.assertRegex(head,r"(?m)^  push:$")
                self.assertRegex(head,r"(?m)^  pull_request:$")
                self.assertIn("branches: [main]",head)
                self.assertNotRegex(head,r"(?m)^    paths(?:-ignore)?:")
    def test_codeql_and_browser_do_not_skip_pull_requests(self):
        for name in ("codeql.yml","browser.yml"):
            head=triggers(name)
            with self.subTest(name=name):
                self.assertRegex(head,r"(?m)^  pull_request:$")
                self.assertNotRegex(head,r"(?m)^    paths(?:-ignore)?:")
if __name__=="__main__":
    unittest.main()
