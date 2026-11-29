import Flutter
import Foundation

// Declaring this import forces the native JSON API into the Runner dynamic
// link graph. Dart's DynamicLibrary.process() then resolves the real symbol.
// The plugin is not a network proxy and does not request login credentials.
@_silgen_name("td_execute")
private func td_execute(_ request: UnsafePointer<CChar>) -> UnsafePointer<CChar>?

public final class DyrakTdlibNativePlugin: NSObject, FlutterPlugin {
  public static func register(with registrar: FlutterPluginRegistrar) {
    let channel = FlutterMethodChannel(
      name: "dyrakdgram/native_tdlib", binaryMessenger: registrar.messenger())
    registrar.addMethodCallDelegate(DyrakTdlibNativePlugin(), channel: channel)
  }

  public func handle(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
    if call.method == "verifyNativeTdlib" {
      // Synchronous harmless introspection; no phone, API key or session.
      let available = "{\"@type\":\"getOption\",\"name\":\"version\"}"
        .withCString { td_execute($0) != nil }
      result(available)
    } else {
      result(FlutterMethodNotImplemented)
    }
  }
}
