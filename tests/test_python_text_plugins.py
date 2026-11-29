"""No untrusted Python code may be imported, exec'ed or eval'ed in plugin tests."""
import importlib.util
import json
import pathlib
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
WORKER = ROOT / "scripts" / "python_plugin_worker.py"
spec = importlib.util.spec_from_file_location("dyrak_python_worker", WORKER)
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)

GOOD = """# dyrak-id: normalize-text
# dyrak-name: Normalize Text
# dyrak-version: 1.0
def transform(text):
    cleaned = text.strip()
    if cleaned.startswith("foo"):
        return cleaned.replace("foo", "bar")
    return cleaned.upper()
"""


class PythonTextPluginTests(unittest.TestCase):
    def test_restricted_transform_behaves_like_python_for_supported_subset(self):
        self.assertEqual(worker.transform(GOOD, " foo example "), "bar example")
        self.assertEqual(worker.transform(GOOD, " здравей "), "ЗДРАВЕЙ")
        self.assertEqual(worker.transform(
            "def transform(text):\n    return 'PREFIX: ' + text.lower()\n", "HELLO"),
            "PREFIX: hello")

    def test_dangerous_python_constructs_are_never_executed(self):
        rejected = [
            "import os\ndef transform(text):\n    return text\n",
            "def transform(text):\n    return open('/etc/passwd').read()\n",
            "def transform(text):\n    return __import__('os').system(text)\n",
            "def transform(text):\n    return eval(text)\n",
            "def transform(text):\n    return text.__class__.__name__\n",
            "def transform(text):\n    while True:\n        pass\n",
            "def transform(text):\n    for item in text:\n        pass\n    return text\n",
            "def transform(text):\n    return (lambda x: x)(text)\n",
            "def transform(text):\n    return text[0]\n",
            "def transform(text):\n    text = 'overwritten'\n    return text\n",
            "@decorator\ndef transform(text):\n    return text\n",
            "def transform(text='secret'):\n    return text\n",
            "def transform(text):\n    return text\ntransform('steal')\n",
        ]
        for source in rejected:
            with self.subTest(source=source[:35]):
                with self.assertRaises(worker.Rejected):
                    worker.validate(source)

    def test_invalid_output_or_input_and_unbounded_expansion_fail_closed(self):
        for src in [
            "def transform(text):\n    return True\n",
            "def transform(text):\n    x = text.upper()\n",
            "def transform(text):\n    return text.replace('', 'abcd')\n",
        ]:
            with self.subTest(src=src):
                if "replace" in src:
                    with self.assertRaises(worker.Rejected):
                        worker.transform(src, "x" * 4096)
                else:
                    with self.assertRaises(worker.Rejected):
                        worker.transform(src, "input")
        with self.assertRaises(worker.Rejected):
            worker.transform(GOOD, "a" * 4097)
        with self.assertRaises(worker.Rejected):
            worker.validate("def transform(text):\n    return text\n" * 500)

    def test_subprocess_json_boundary_and_validation(self):
        request = {"mode": "run", "source": GOOD, "text": " foo "}
        proc = subprocess.run(
            [sys.executable, "-I", "-S", "-B", "-c", WORKER.read_text()],
            input=json.dumps(request).encode(), capture_output=True, timeout=5, check=True)
        self.assertEqual(json.loads(proc.stdout), {"ok": True, "text": "bar"})
        request["source"] = "import socket\ndef transform(text):\n    return text\n"
        result = subprocess.run(
            [sys.executable, "-I", "-S", "-B", "-c", WORKER.read_text()],
            input=json.dumps(request).encode(), capture_output=True, timeout=5, check=True)
        self.assertFalse(json.loads(result.stdout)["ok"])

    def test_no_host_execution_or_python_import_of_untrusted_file(self):
        script = WORKER.read_text()
        import re
        self.assertIsNone(re.search(r"\b(?:exec|eval)\s*\(", script))
        self.assertNotIn("ast.literal_eval", script)
        self.assertIn("ast.parse(", script)


if __name__ == "__main__":
    unittest.main()
