import Darwin
import Flutter
import Foundation

public final class DyrakTdlibNativePlugin: NSObject, FlutterPlugin {
  private typealias Execute = @convention(c) (UnsafePointer<CChar>) -> UnsafePointer<CChar>?

  // Dart resolves TDLib through DynamicLibrary.process(). Keep the verified
  // app-bundled image loaded and its C exports visible for the process lifetime.
  private static let library: UnsafeMutableRawPointer? = {
    guard let frameworks = Bundle.main.privateFrameworksURL else { return nil }
    let binary = frameworks.appendingPathComponent("libtdjson.framework/libtdjson")
    return dlopen(binary.path, RTLD_NOW | RTLD_GLOBAL)
  }()

  public static func register(with registrar: FlutterPluginRegistrar) {
    _ = library
    let channel = FlutterMethodChannel(
      name: "dyrakdgram/native_tdlib", binaryMessenger: registrar.messenger())
    registrar.addMethodCallDelegate(DyrakTdlibNativePlugin(), channel: channel)
  }

  public func handle(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
    guard call.method == "verifyNativeTdlib" else {
      result(FlutterMethodNotImplemented)
      return
    }
    guard let library = Self.library, let symbol = dlsym(library, "td_execute") else {
      result(false)
      return
    }
    let execute = unsafeBitCast(symbol, to: Execute.self)
    let available = "{\"@type\":\"getOption\",\"name\":\"version\"}"
      .withCString { execute($0) != nil }
    result(available)
  }
}
