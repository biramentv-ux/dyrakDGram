#!/usr/bin/env python3
"""Fail-closed mobile feature parity and release evidence gate."""
import argparse
import json
import pathlib
import sys

PLATFORMS = {"android", "ios"}
STATUSES = {"not_implemented", "not_verified", "source_only", "mock_tested",
            "device_verified"}


def validate(matrix):
    if matrix.get("schema_version") != 1:
        raise ValueError("Unknown mobile feature matrix schema")
    entries = matrix.get("features")
    if not isinstance(entries, list) or not entries:
        raise ValueError("Feature matrix is empty")
    names = set()
    for item in entries:
        name = item.get("id")
        if not isinstance(name, str) or not name.isidentifier() or name in names:
            raise ValueError("Duplicate or invalid feature ID")
        names.add(name)
        if item.get("status") not in STATUSES:
            raise ValueError(f"Invalid status: {name}")
        if set(item.get("platforms", [])) != PLATFORMS:
            raise ValueError(f"Both platforms must be checked: {name}")
        proofs = item.get("evidence")
        if not isinstance(proofs, list):
            raise ValueError(f"Invalid evidence records: {name}")
        if item["status"] == "device_verified":
            if not proofs:
                raise ValueError(f"Verified feature is missing evidence: {name}")
            for proof in proofs:
                if not isinstance(proof, dict) or not proof.get("platform") in PLATFORMS:
                    raise ValueError(f"Missing evidence platform: {name}")
                if not proof.get("run_url") or not proof.get("commit_sha"):
                    raise ValueError(f"Missing evidence run or SHA: {name}")
            if {entry["platform"] for entry in proofs} != PLATFORMS:
                raise ValueError(f"Feature not proven on both devices: {name}")
    return entries


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--matrix", type=pathlib.Path,
                        default=pathlib.Path("mobile/FEATURE_MATRIX.json"))
    parser.add_argument("--release", action="store_true")
    args = parser.parse_args()
    try:
        entries = validate(json.loads(args.matrix.read_text(encoding="utf-8")))
    except (ValueError, OSError, KeyError, TypeError) as error:
        print(f"Invalid mobile feature matrix: {error}", file=sys.stderr)
        return 2
    verified = [x for x in entries if x["status"] == "device_verified"]
    print(f"Mobile parity: {len(verified)}/{len(entries)} features verified "
          f"on BOTH iOS and Android ({100 * len(verified) / len(entries):.2f}%).")
    for category in sorted({x["group"] for x in entries}):
        total = sum(x["group"] == category for x in entries)
        done = sum(x["group"] == category for x in verified)
        print(f"  {category}: {done}/{total} device-verified")
    if args.release and len(verified) != len(entries):
        print("RELEASE BLOCKED: parity, device evidence and QA not complete.",
              file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
