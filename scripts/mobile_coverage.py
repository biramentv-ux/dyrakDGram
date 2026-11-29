#!/usr/bin/env python3
"""Report LCOV source line coverage; release gate is --min 100."""
import argparse
import pathlib
import sys

from generate_i18n import build_files, load_catalog, DART

# A generated const map is deliberately absent from Dart's executable LCOV.
# Exempt ONLY this file, after validating its complete byte-for-byte source.
GENERATED_DATA_ONLY = {"i18n_packs.dart"}


def line_coverage(path: pathlib.Path) -> tuple[int, int]:
    generated = pathlib.Path("mobile/lib/i18n_packs.dart")
    if (not generated.is_file() or
            generated.read_text(encoding="utf-8") != build_files(load_catalog())[DART]):
        raise ValueError("Generated i18n data-only source differs from audited language catalogue")
    total = 0
    hit = 0
    in_source = False
    seen_sources: set[str] = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("SF:"):
            # Count production code only, never generated or test files.
            filename = line[3:].replace("\\", "/")
            base_name = filename.split("lib/")[-1]
            in_source = ("/lib/" in filename or filename.startswith("lib/")) and (base_name not in GENERATED_DATA_ONLY)
            if in_source:
                seen_sources.add(filename.split("lib/")[-1])
        elif line.startswith("DA:") and in_source:
            try:
                parts = line[3:].split(",")
                if len(parts) < 2:
                    raise ValueError("Missing LCOV hit count")
                total += 1
                hit += int(parts[1]) > 0
            except (ValueError, IndexError) as exc:
                raise ValueError(f"Invalid LCOV line: {line}") from exc
    expected = {p.name for p in pathlib.Path("mobile/lib").glob("*.dart")} - GENERATED_DATA_ONLY
    missing = expected - seen_sources
    if missing:
        raise ValueError("LCOV does not include all mobile production files: " +
                         ", ".join(sorted(missing)))
    return hit, total


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("lcov", type=pathlib.Path)
    parser.add_argument("--min", type=float, default=100.0,
                        help="Minimum measured production line coverage")
    args = parser.parse_args()
    if not 0 <= args.min <= 100:
        parser.error("--min must be between 0 and 100")
    if not args.lcov.is_file():
        parser.error("LCOV file not found")
    hit, total = line_coverage(args.lcov)
    if total == 0:
        print("No production source line coverage found", file=sys.stderr)
        return 2
    percentage = hit / total * 100
    print(f"Mobile production line coverage: {hit}/{total} ({percentage:.2f}%). "
          f"Gate: {args.min:.2f}%.")
    return 0 if percentage + 1e-9 >= args.min else 1


if __name__ == "__main__":
    raise SystemExit(main())
