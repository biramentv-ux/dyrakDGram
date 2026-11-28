/// Dedicated TDLib worker isolate. There is deliberately no mocked Telegram data
/// in production. Native binaries must be built and supplied by the integrator.
import 'dart:async';
import 'dart:convert';
import 'dart:ffi';
import 'dart:io';
import 'dart:isolate';

import 'package:ffi/ffi.dart';

typedef TdObject = Map<String, dynamic>;

abstract class TdTransport {
  Stream<TdObject> get updates;
  Future<void> start();
  void send(TdObject request);
  Future<void> stop();
}

class NativeTdTransport implements TdTransport {
  final ReceivePort _messages = ReceivePort();
  final StreamController<TdObject> _updates =
      StreamController<TdObject>.broadcast();
  StreamSubscription<dynamic>? _subscription;
  Isolate? _isolate;
  SendPort? _requests;
  Completer<void>? _ready;
  Completer<void>? _closed;

  @override
  Stream<TdObject> get updates => _updates.stream;

  @override
  Future<void> start() async {
    if (_ready != null) return _ready!.future;
    final ready = _ready = Completer<void>();
    _subscription = _messages.listen((dynamic message) {
      if (message is SendPort) {
        _requests = message;
        if (!ready.isCompleted) ready.complete();
      } else if (message is Map) {
        if (message['kind'] == 'startupError') {
          if (!ready.isCompleted) {
            ready.completeError(StateError(message['message'].toString()));
          } else {
            _updates.add(<String, dynamic>{
              '@type': 'nativeError',
              'message': message['message'].toString(),
            });
          }
        } else if (message['kind'] == 'stopped') {
          if (_closed != null && !_closed!.isCompleted) _closed!.complete();
        } else if (message['kind'] == 'event' && message['data'] is Map) {
          _updates.add(Map<String, dynamic>.from(message['data'] as Map));
        }
      }
    });
    try {
      _isolate = await Isolate.spawn<SendPort>(_nativeWorker, _messages.sendPort);
      await ready.future.timeout(const Duration(seconds: 15));
    } catch (_) {
      _isolate?.kill(priority: Isolate.immediate);
      rethrow;
    }
  }

  @override
  void send(TdObject request) {
    final port = _requests;
    if (port == null) throw StateError('TDLib is not started');
    port.send(<String, dynamic>{'kind': 'request', 'data': request});
  }

  @override
  Future<void> stop() async {
    if (_requests != null) {
      _closed ??= Completer<void>();
      _requests!.send(<String, dynamic>{'kind': 'stop'});
      try {
        await _closed!.future.timeout(const Duration(seconds: 5));
      } on TimeoutException {
        // OS termination may still interrupt TDLib's asynchronous close.
      }
    }
    _isolate?.kill(priority: Isolate.immediate);
    _isolate = null;
    _requests = null;
    await _subscription?.cancel();
    _messages.close();
    await _updates.close();
  }
}

void _nativeWorker(SendPort host) {
  final commands = ReceivePort();
  Timer? polling;
  try {
    // iOS requires TDLib to be linked into the Runner image with exported
    // td_create_client_id/td_send/td_receive symbols. Android bundles libtdjson.so.
    final library = Platform.isAndroid
        ? DynamicLibrary.open('libtdjson.so')
        : Platform.isIOS
            ? DynamicLibrary.process()
            : throw UnsupportedError('Only Android and iOS are supported');
    final create = library.lookupFunction<Int32 Function(), int Function()>(
        'td_create_client_id');
    final send = library.lookupFunction<
        Void Function(Int32, Pointer<Utf8>),
        void Function(int, Pointer<Utf8>)>('td_send');
    final receive = library.lookupFunction<
        Pointer<Utf8> Function(Double),
        Pointer<Utf8> Function(double)>('td_receive');

    final clientId = create();
    void sendJson(Map<String, dynamic> request) {
      final pointer = jsonEncode(request).toNativeUtf8();
      try {
        send(clientId, pointer);
      } finally {
        calloc.free(pointer);
      }
    }

    var shuttingDown = false;
    commands.listen((dynamic message) {
      if (message is! Map) return;
      if (message['kind'] == 'request' &&
          !shuttingDown &&
          message['data'] is Map) {
        sendJson(Map<String, dynamic>.from(message['data'] as Map));
      } else if (message['kind'] == 'stop' && !shuttingDown) {
        shuttingDown = true;
        sendJson(<String, dynamic>{'@type': 'close'});
      }
    });
    polling = Timer.periodic(const Duration(milliseconds: 35), (_) {
      try {
        final pointer = receive(0.01);
        if (pointer == nullptr) return;
        // Copy immediately: TDLib invalidates this pointer at the next receive.
        final raw = pointer.toDartString();
        final decoded = jsonDecode(raw);
        if (decoded is Map) {
          final object = Map<String, dynamic>.from(decoded);
          host.send(<String, dynamic>{'kind': 'event', 'data': object});
          final state = object['authorization_state'];
          if (shuttingDown &&
              object['@type'] == 'updateAuthorizationState' &&
              state is Map &&
              state['@type'] == 'authorizationStateClosed') {
            polling?.cancel();
            commands.close();
            host.send(<String, dynamic>{'kind': 'stopped'});
          }
        }
      } catch (_) {
        // Never forward native payloads or credentials in diagnostic logs.
        polling?.cancel();
        host.send(<String, dynamic>{
          'kind': 'startupError',
          'message': 'TDLib receive loop failed',
        });
      }
    });
    host.send(commands.sendPort);
    // TDLib starts authorization after the first request.
    sendJson(<String, dynamic>{'@type': 'getAuthorizationState'});
  } catch (_) {
    polling?.cancel();
    commands.close();
    host.send(<String, dynamic>{
      'kind': 'startupError',
      'message': 'Official native TDLib is missing or cannot be linked. '
          'Check the iOS/Android installation guide.',
    });
  }
}
