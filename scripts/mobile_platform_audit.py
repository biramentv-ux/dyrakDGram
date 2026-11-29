#!/usr/bin/env python3
"""Fail-closed audit of generated Android/iOS plugin privacy surfaces."""
from __future__ import annotations
import argparse
import pathlib
import plistlib
import sys
import xml.etree.ElementTree as ET

ANDROID_NS = "http://schemas.android.com/apk/res/android"
DENIED_ANDROID = {
    "android.permission.READ_SMS",
    "android.permission.RECEIVE_SMS",
    "android.permission.QUERY_ALL_PACKAGES",
    "android.permission.MANAGE_EXTERNAL_STORAGE",
    "android.permission.REQUEST_INSTALL_PACKAGES",
    "android.permission.SYSTEM_ALERT_WINDOW",
    "android.permission.BIND_ACCESSIBILITY_SERVICE",
    "android.permission.READ_CALL_LOG",
    "android.permission.WRITE_CALL_LOG",
}
DENIED_ENTITLEMENTS = {
    "com.apple.developer.networking.networkextension",
    "com.apple.developer.system-extension.install",
    "com.apple.security.files.downloads.read-write",
    "com.apple.developer.icloud-container-identifiers",
    "com.apple.developer.ubiquity-container-identifiers",
    "com.apple.developer.healthkit",
}


def _android_attr(tag: ET.Element, attr: str) -> str | None:
    return tag.get(f"{{{ANDROID_NS}}}{attr}")


def check_android(mobile: pathlib.Path) -> None:
    manifest = mobile / "android/app/src/main/AndroidManifest.xml"
    root = ET.parse(manifest).getroot()
    app = root.find("application")
    if app is None:
        raise ValueError("Android main manifest missing application")
    required = {"allowBackup": "false", "fullBackupContent": "false",
                "usesCleartextTraffic": "false",
                "dataExtractionRules": "@xml/data_extraction_rules"}
    for name, value in required.items():
        if _android_attr(app, name) != value:
            raise ValueError(f"Unsafe Android application setting: {name}")
    permissions = { _android_attr(item, "name")
                   for item in root.findall("uses-permission") }
    if not "android.permission.INTERNET" in permissions:
        raise ValueError("TDLib requires explicit INTERNET permission")
    if permissions & DENIED_ANDROID:
        raise ValueError(f"Forbidden Android permissions: {sorted(permissions & DENIED_ANDROID)}")
    extraction = mobile / "android/app/src/main/res/xml/data_extraction_rules.xml"
    rules = ET.parse(extraction).getroot()
    if rules.tag != "data-extraction-rules":
        raise ValueError("Invalid Android data extraction policy")
    for name in ("cloud-backup", "device-transfer"):
        element = rules.find(name)
        if element is None or not any(
            x.tag == "exclude" and x.get("domain") == "root" and x.get("path") == "."
            for x in element
        ):
            raise ValueError(f"Android {name} does not exclude app-private data")


def check_ios(mobile: pathlib.Path) -> None:
    base = mobile / "ios/Runner"
    with (base / "Info.plist").open("rb") as stream:
        plist = plistlib.load(stream)
    if plist.get("UIFileSharingEnabled") is True or         plist.get("LSSupportsOpeningDocumentsInPlace") is True:
        raise ValueError("iOS app-private TDLib files exposed through file sharing")
    ats = plist.get("NSAppTransportSecurity") or {}
    if ats.get("NSAllowsArbitraryLoads") is True or        ats.get("NSAllowsArbitraryLoadsInWebContent") is True:
        raise ValueError("iOS arbitrary transport security bypass enabled")
    swift = (base / "AppDelegate.swift").read_text(encoding="utf-8")
    for needed in ("dyrakdgram/security", "excludeFromBackup",
                   "isExcludedFromBackup = true", "applicationSupportDirectory"):
        if needed not in swift:
            raise ValueError(f"iOS sensitive storage protection missing: {needed}")
    for file in (mobile / "ios").rglob("*.entitlements"):
        with file.open("rb") as stream:
            entitlements = plistlib.load(stream)
        forbidden = DENIED_ENTITLEMENTS & entitlements.keys()
        if forbidden:
            raise ValueError(f"Unreviewed iOS entitlements: {sorted(forbidden)}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mobile", type=pathlib.Path, default=pathlib.Path("mobile"))
    parser.add_argument("--platform", choices=("android", "ios", "all"), default="all")
    args = parser.parse_args()
    try:
        if args.platform in ("android", "all"):
            check_android(args.mobile)
        if args.platform in ("ios", "all"):
            check_ios(args.mobile)
    except (OSError, ValueError, KeyError, TypeError, plistlib.InvalidFileException,
            ET.ParseError) as exc:
        print(f"PLATFORM AUDIT FAILED: {exc}", file=sys.stderr)
        return 1
    print("Generated native platform manifest and backup restrictions passed source audit.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
