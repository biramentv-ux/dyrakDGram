#!/usr/bin/env python3
"""Fail closed if tracked first-party C/C++ sources appear without a CodeQL job.

The current repository includes native C/C++ only through separately pinned
official TDLib builds downloaded by CI. Those third-party files are not tracked
under this repository and must be reviewed as dependencies, not presented as
first-party CodeQL analysis.
"""
from pathlib import Path
import subprocess
import sys

SUFFIXES = {".c", ".cc", ".cpp", ".cxx", ".h", ".hh", ".hpp", ".hxx"}
def tracked_cpp(paths):
    return [p for p in paths if Path(p).suffix.lower() in SUFFIXES]

def main():
    tracked = subprocess.check_output(["git", "ls-files", "-z"]).decode("utf-8").split("\0")
    native = tracked_cpp(p for p in tracked if p)
    if native:
        print("ERROR: tracked C/C++ files need an enabled CodeQL c-cpp job,")
        print("manual/automatic C++ extraction, and a review of its build scope.")
        for path in native:
            print("  " + path)
        return 1
    print("C/C++ source scope: zero first-party tracked C/C++ files.")
    print("Official TDLib native binaries are external pinned dependencies;")
    print("CodeQL c-cpp is not applicable until first-party sources are added.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
