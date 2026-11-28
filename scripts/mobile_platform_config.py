#!/usr/bin/env python3
"""Harden generated Flutter Android/iOS platform scaffolds before any build."""
from __future__ import annotations
import argparse
import pathlib
import sys
import xml.etree.ElementTree as ET

ANDROID_NS = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", ANDROID_NS)
CHANNEL = "dyrakdgram/security"

SWIFT_SECURITY = '''
    // Fail-closed backup exclusion for TDLib encrypted databases and files.
    if let controller = window?.rootViewController as? FlutterViewController {
      let securityChannel = FlutterMethodChannel(
        name: "dyrakdgram/security", binaryMessenger: controller.binaryMessenger)
      securityChannel.setMethodCallHandler { call, result in
        guard call.method == "excludeFromBackup",
              let path = call.arguments as? String,
              let support = FileManager.default.urls(
                for: .applicationSupportDirectory, in: .userDomainMask).first else {
          result(FlutterMethodNotImplemented)
          return
        }
        var directory = URL(fileURLWithPath: path, isDirectory: true)
          .resolvingSymlinksInPath().standardizedFileURL
        let root = support.resolvingSymlinksInPath().standardizedFileURL
        guard directory.path.hasPrefix(root.path + "/") else {
          result(FlutterError(code: "INVALID_PATH",
                              message: "TDLib data path outside app support", details: nil))
          return
        }
        do {
          var values = URLResourceValues()
          values.isExcludedFromBackup = true
          try directory.setResourceValues(values)
          result(nil)
        } catch {
          result(FlutterError(code: "BACKUP_EXCLUSION_FAILED",
                              message: "Cannot protect TDLib directory", details: nil))
        }
      }
    }
'''

DATA_EXTRACTION = """<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
    <cloud-backup><exclude domain="root" path="."/></cloud-backup>
    <device-transfer><exclude domain="root" path="."/></device-transfer>
</data-extraction-rules>
"""


def harden_android(mobile: pathlib.Path) -> None:
    path = mobile / "android/app/src/main/AndroidManifest.xml"
    tree = ET.parse(path)
    root = tree.getroot()
    app = root.find("application")
    if app is None:
        raise ValueError("Generated AndroidManifest has no application")
    app.set(f"{{{ANDROID_NS}}}allowBackup", "false")
    app.set(f"{{{ANDROID_NS}}}fullBackupContent", "false")
    app.set(f"{{{ANDROID_NS}}}dataExtractionRules", "@xml/data_extraction_rules")
    app.set(f"{{{ANDROID_NS}}}usesCleartextTraffic", "false")
    permissions = root.findall("uses-permission")
    if not any(p.get(f"{{{ANDROID_NS}}}name") ==
               "android.permission.INTERNET" for p in permissions):
        p = ET.Element("uses-permission")
        p.set(f"{{{ANDROID_NS}}}name", "android.permission.INTERNET")
        root.insert(0, p)
    tree.write(path, encoding="utf-8", xml_declaration=True)
    destination = mobile / "android/app/src/main/res/xml/data_extraction_rules.xml"
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(DATA_EXTRACTION, encoding="utf-8")
    assert app.get(f"{{{ANDROID_NS}}}allowBackup") == "false"


def harden_ios(mobile: pathlib.Path) -> None:
    path = mobile / "ios/Runner/AppDelegate.swift"
    data = path.read_text(encoding="utf-8")
    if CHANNEL in data:
        return
    modern = "GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)"
    legacy = "GeneratedPluginRegistrant.register(with: self)"
    if data.count(modern) == 1:
        # Flutter 3.41+ uses UIScene; plugin channel goes on the implicit engine.
        anchor = modern
        snippet = SWIFT_SECURITY.replace(
            'if let controller = window?.rootViewController as? FlutterViewController {',
            'if let registrar = engineBridge.pluginRegistry.registrar('
            'forPlugin: "dyrakdgramSecurity") {').replace(
            'controller.binaryMessenger', 'registrar.messenger()')
    elif data.count(legacy) == 1:
        anchor = legacy
        snippet = SWIFT_SECURITY
    else:
        raise ValueError("Unexpected iOS AppDelegate structure; refusing to patch")
    data = data.replace(anchor, anchor + snippet)
    path.write_text(data, encoding="utf-8")
    if CHANNEL not in path.read_text(encoding="utf-8"):
        raise ValueError("iOS security channel was not installed")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mobile", type=pathlib.Path, default=pathlib.Path("mobile"))
    parser.add_argument("--platform", choices=("android", "ios", "all"),
                        default="all")
    args = parser.parse_args()
    try:
        if args.platform in ("all", "android"):
            harden_android(args.mobile)
        if args.platform in ("all", "ios"):
            harden_ios(args.mobile)
    except (OSError, ET.ParseError, ValueError) as error:
        print(f"Failed to harden generated mobile platforms: {error}", file=sys.stderr)
        return 1
    print("Generated mobile platform security policies installed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
