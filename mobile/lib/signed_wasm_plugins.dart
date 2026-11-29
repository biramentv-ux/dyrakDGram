// Signed, session-only pure WebAssembly text plugins for Android and iOS.
// No WASI, TDLib handles, disk/network imports, persistent grants or auto-send.
// Execution takes place in a killable Dart isolate using the pure-Dart WASD VM.
import 'dart:async';
import 'dart:convert';
import 'dart:isolate';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:cryptography/cryptography.dart';
import 'package:wasd/wasd.dart' as wasm;

const _maxModuleBytes = 65536;
const _maxInputBytes = 1024;
const _maxOutputBytes = 4096;
const _maxMemoryPages = 16;
const _inputOffset = 4096;
const _hostVersion = '0.4.0';
const _capability = 'text.transform_local';
const _manifestKeys = <String>{
  'schema_version','package_id','package_version','minimum_host_version',
  'platforms','capabilities','execution_kind','payload_sha256',
  'signer_key_id','signature_ed25519',
};
const _spkiPrefix = <int>[0x30,0x2a,0x30,0x05,0x06,0x03,0x2b,0x65,0x70,0x03,0x21,0x00];

Never _fail(String why) => throw FormatException(why);
bool _id(dynamic value) => value is String &&
    value.length >= 3 && value.length <= 64 &&
    RegExp(r'^[a-z0-9]+(?:-[a-z0-9]+)*$').hasMatch(value);

List<int> _version(dynamic value) {
  if (value is! String ||
      !RegExp(r'^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$').hasMatch(value)) {
    _fail('Invalid version');
  }
  final parts = value.split('.').map(int.tryParse).toList();
  if (parts.any((part) => part == null)) _fail('Version overflow');
  return parts.cast<int>();
}

bool _atLeast(String current, dynamic minimum) {
  final a=_version(current), b=_version(minimum);
  for (var i=0;i<3;i++) {
    if(a[i] != b[i]) return a[i]>b[i];
  }
  return true;
}

// Exact JSON object key ordering used by scripts/plugin_security.mjs.
// Signed metadata is intentionally limited to ASCII identifiers/strings.
String canonicalSignedJson(Object? value) {
  if(value is Map) {
    if(value.keys.any((k) => k is! String)) _fail('Non-string JSON key');
    final keys=value.keys.cast<String>().toList()..sort();
    return '{${keys.map((key) => '${jsonEncode(key)}:${canonicalSignedJson(value[key])}').join(',')}}';
  }
  if(value is List) return '[${value.map(canonicalSignedJson).join(',')}]';
  if(value == null || value is bool || value is String ||
      (value is num && value.isFinite)) {
    return jsonEncode(value);
  }
  return _fail('Invalid signed JSON field');
}

Uint8List _base64(String value, {required int bytes}) {
  if(value.length > 1024 || !RegExp(r'^[A-Za-z0-9+/]+={0,2}$').hasMatch(value)) {
    _fail('Invalid base64');
  }
  try {
    final decoded=base64Decode(value);
    if(decoded.length != bytes || base64Encode(decoded)!=value) _fail('Non-canonical base64');
    return decoded;
  } on FormatException {
    rethrow;
  } catch (_) {
    return _fail('Invalid base64');
  }
}

int _uleb(Uint8List bytes, List<int> cursor, int end) {
  var result=0,shift=0;
  for(var i=0;i<5;i++) {
    if(cursor[0]>=end) _fail('Truncated WASM section');
    final b=bytes[cursor[0]++];
    if(i==4 && (b & 0xf0)!=0) _fail('WASM LEB overflow');
    result+=(b & 0x7f) << shift;
    if((b & 0x80)==0) {
      if(i>0 && b==0) _fail('Noncanonical WASM LEB');
      return result;
    }
    shift+=7;
  }
  return _fail('WASM LEB overflow');
}

/// Syntactic admission gate before *any* WASM compilation or execution.
void validatePureWasm(Uint8List bytes) {
  if(bytes.length<8 || bytes.length>_maxModuleBytes ||
      bytes.take(8).join(',')!='0,97,115,109,1,0,0,0') {
    _fail('Expected WASM v1, maximum 64 KiB');
  }
  final cursor=<int>[8];
  var foundMemory=false, previousSection=0;
  while(cursor[0]<bytes.length) {
    final kind=bytes[cursor[0]++];
    final length=_uleb(bytes,cursor,bytes.length);
    final end=cursor[0]+length;
    if(end>bytes.length) _fail('Truncated WASM section');
    if(kind!=0) {
      if(kind<=previousSection || kind>12) _fail('Invalid WASM section order');
      previousSection=kind;
    }
    if(kind==2 || kind==4 || kind==8 || kind==9 || kind==13) {
      _fail('WASM imports, tables, start functions and elements are forbidden');
    }
    if(kind==5) {
      foundMemory=true;
      if(_uleb(bytes,cursor,end)!=1 || _uleb(bytes,cursor,end)!=1) {
        _fail('Exactly one bounded private WASM32 memory required');
      }
      final minimum=_uleb(bytes,cursor,end);
      final maximum=_uleb(bytes,cursor,end);
      if(minimum<1 || maximum<minimum || maximum>_maxMemoryPages ||
          cursor[0]!=end) {
        _fail('WASM memory must be limited to 16 pages (1 MiB)');
      }
    }
    cursor[0]=end;
  }
  if(!foundMemory) _fail('WASM memory declaration required');
}

class SignedWasmInfo {
  const SignedWasmInfo({required this.id, required this.version,
    required this.signer, required this.sha256,
    required this.fingerprint, required this.platform, this.granted=false});
  final String id, version, signer, sha256, fingerprint, platform;
  final bool granted;
  SignedWasmInfo withGrant(bool value) => SignedWasmInfo(
      id:id, version:version, signer:signer, sha256:sha256,
      fingerprint:fingerprint, platform:platform, granted:value);
}

/// Standalone verifier. Supplying the public key NEVER automatically trusts it.
Future<SignedWasmInfo> inspectSignedWasm({
  required Map<String,dynamic> manifest,
  required Uint8List payload,
  required String signerSpkiBase64,
  required String platform,
}) async {
  if(platform!='android' && platform!='ios') _fail('Unsupported mobile platform');
  if(manifest.keys.toSet().length!=_manifestKeys.length ||
      !manifest.keys.toSet().containsAll(_manifestKeys)) {
    _fail('Manifest schema mismatch');
  }
  if(manifest['schema_version']!=2 || manifest['execution_kind']!='wasm_pure' ||
      !_id(manifest['package_id']) || !_id(manifest['signer_key_id']) ||
      !_atLeast(_hostVersion,manifest['minimum_host_version'])) {
    _fail('Unsupported signed manifest');
  }
  _version(manifest['package_version']);
  final platforms=manifest['platforms'];
  if(platforms is! List || platforms.isEmpty ||
      platforms.any((v) => v is! String ||
        !['windows','macos','linux','android','ios','web'].contains(v)) ||
      platforms.toSet().length!=platforms.length || !platforms.contains(platform)) {
    _fail('Platform mismatch');
  }
  final capabilities=manifest['capabilities'];
  if(capabilities is! List || capabilities.length!=1 ||
      capabilities.single!=_capability) {
    _fail('Capability not permitted');
  }
  validatePureWasm(payload);
  final hash=sha256.convert(payload).toString();
  if(manifest['payload_sha256']!=hash) _fail('Payload SHA-256 mismatch');
  if(manifest['signature_ed25519'] is! String) _fail('Missing signature');
  final signature=_base64(manifest['signature_ed25519'] as String,bytes:64);
  final spki=_base64(signerSpkiBase64,bytes:44);
  if(!spki.take(_spkiPrefix.length).toList().asMap().entries.every(
      (e)=>e.value==_spkiPrefix[e.key])) {
    _fail('Not an Ed25519 SPKI key');
  }
  final publicKey=SimplePublicKey(spki.sublist(_spkiPrefix.length),
      type:KeyPairType.ed25519);
  final body=Map<String,dynamic>.from(manifest)..remove('signature_ed25519');
  final approved=await Ed25519().verify(utf8.encode(canonicalSignedJson(body)),
      signature:Signature(signature,publicKey:publicKey));
  if(!approved) _fail('Ed25519 signature invalid');
  return SignedWasmInfo(
    id:manifest['package_id'] as String,
    version:manifest['package_version'] as String,
    signer:manifest['signer_key_id'] as String,
    sha256:hash,
    fingerprint:sha256.convert(spki).toString(),
    platform:platform,
  );
}

class _InstalledWasm {
  _InstalledWasm(this.info,this.manifest,this.payload,this.spki);
  final SignedWasmInfo info;
  final Map<String,dynamic> manifest;
  final Uint8List payload;
  final String spki;
  bool granted=true;
}

class _ActiveRun {
  final completer=Completer<String>();
  Isolate? isolate;
  ReceivePort? output, errors;
  Timer? deadline;
  void _finish([String? result, Object? failure]) {
    if(completer.isCompleted) return;
    deadline?.cancel();
    isolate?.kill(priority:Isolate.immediate);
    output?.close();
    errors?.close();
    if(failure!=null) {
      completer.completeError(failure);
    } else {
      completer.complete(result!);
    }
  }
  void cancel(String reason)=>_finish(null,StateError(reason));
}

/// Account-scoped in-memory grants. A physical Android/iOS host must inject
/// its actual Platform.isAndroid/Platform.isIOS value (no fallbacks).
class SignedWasmPlugins {
  SignedWasmPlugins({required this.platform});
  final String platform;
  final _packages=<String,_InstalledWasm>{};
  final _trusted=<String,String>{};
  final _revokedSigners=<String>{};
  int _epoch=0;
  _ActiveRun? _active;

  List<SignedWasmInfo> get packages=>_packages.values
      .map((x)=>x.info.withGrant(x.granted)).toList(growable:false);

  Future<SignedWasmInfo> inspect(
      Map<String,dynamic> manifest, Uint8List bytes, String spki) =>
      inspectSignedWasm(manifest:manifest,payload:bytes,
          signerSpkiBase64:spki,platform:platform);

  Future<SignedWasmInfo> install({
    required Map<String,dynamic> manifest,
    required Uint8List payload,
    required String signerSpkiBase64,
    required bool trustPublisher,
    required bool grantTextTransform,
  }) async {
    if(!trustPublisher||!grantTextTransform) {
      throw StateError('Separate signer trust and capability opt-in are required');
    }
    final epoch=_epoch;
    final info=await inspect(manifest,payload,signerSpkiBase64);
    if(epoch!=_epoch || _revokedSigners.contains(info.signer)) {
      throw StateError('Publisher revoked while importing');
    }
    if(_packages.length>=8 || _packages.containsKey(info.id)) {
      throw StateError('Package limit or repeated package; remove before upgrading');
    }
    if(_trusted.containsKey(info.signer) && _trusted[info.signer]!=info.fingerprint) {
      throw StateError('Publisher key changed unexpectedly');
    }
    _trusted[info.signer]=info.fingerprint;
    _packages[info.id]=_InstalledWasm(info,
      jsonDecode(jsonEncode(manifest)) as Map<String,dynamic>,
      Uint8List.fromList(payload),signerSpkiBase64);
    return info.withGrant(true);
  }

  void _cancel(String reason) {
    _epoch++;
    _active?.cancel(reason);
  }
  void cancelActive([String reason='WASM run cancelled'])=>_cancel(reason);
  void revokeGrant(String id) {
    final pkg=_packages[id]; if(pkg==null)return;
    pkg.granted=false;
    _cancel('Plugin grant revoked');
  }
  void revokeSigner(String signer) {
    _revokedSigners.add(signer);
    _trusted.remove(signer);
    for(final pkg in _packages.values) {
      if(pkg.info.signer==signer) pkg.granted=false;
    }
    _cancel('Publisher trust revoked');
  }
  void remove(String id) {
    if(_packages.remove(id)!=null) _cancel('Plugin removed');
  }
  void reset() {
    _cancel('Account session closed');
    _packages.clear();
    _trusted.clear();
    _revokedSigners.clear();
  }

  Future<String> run(String id,String text,{int timeoutMs=1500}) async {
    final installed=_packages[id];
    if(installed==null || !installed.granted ||
        _revokedSigners.contains(installed.info.signer) ||
        _trusted[installed.info.signer]!=installed.info.fingerprint) {
      throw StateError('No authorized plugin grant');
    }
    if(_active!=null) throw StateError('One WASM task at a time');
    if(text.isEmpty || utf8.encode(text).length>_maxInputBytes ||
        timeoutMs<100 || timeoutMs>5000) {
      throw StateError('Text exceeds 1024 UTF-8 bytes or invalid time limit');
    }
    final task=_ActiveRun();
    _active=task;
    final epoch=_epoch;
    Future<void> invoke() async {
      try {
        // Signing and approval checked again, not only at initial install.
        await inspect(installed.manifest,installed.payload,installed.spki);
        if(task.completer.isCompleted || epoch!=_epoch ||
            _packages[id]!=installed || !installed.granted ||
            _trusted[installed.info.signer]!=installed.info.fingerprint) {
          task.cancel('Permission changed during signature verification');
          return;
        }
        final port=ReceivePort(),errors=ReceivePort();
        task.output=port;task.errors=errors;
        port.listen((event) {
          if(task.completer.isCompleted)return;
          if(event is Map && event['ok']==true && event['text'] is String &&
              utf8.encode(event['text'] as String).length<=_maxOutputBytes) {
            task._finish(event['text'] as String);
          } else {
            task._finish(null,StateError('WASM execution denied'));
          }
        });
        errors.listen((_)=>task._finish(null,StateError('WASM isolate failure')));
        final isolate=await Isolate.spawn<List<Object>>(
          _nativeWasmWorker,
          <Object>[port.sendPort,Uint8List.fromList(installed.payload),text],
          onError:errors.sendPort,
        );
        task.isolate=isolate;
        if(task.completer.isCompleted) {
          isolate.kill(priority:Isolate.immediate);
          return;
        }
        task.deadline=Timer(Duration(milliseconds:timeoutMs),
            ()=>task._finish(null,TimeoutException('WASM execution timed out')));
      }catch(_){
        task._finish(null,StateError('WASM compilation or worker startup failed'));
      }
    }
    unawaited(invoke());
    try {
      final output=await task.completer.future;
      if(epoch!=_epoch || _packages[id]!=installed || !installed.granted) {
        throw StateError('WASM result revoked');
      }
      return output;
    } finally {
      task.isolate?.kill(priority:Isolate.immediate);
      task.output?.close();task.errors?.close();task.deadline?.cancel();
      if(identical(_active,task))_active=null;
    }
  }
}

/// Top-level isolate entry. No Flutter plugins, TDLib, WASI or file APIs.
Future<void> _nativeWasmWorker(List<Object> args) async {
  final sendPort=args[0] as SendPort;
  try {
    final bytes=args[1] as Uint8List;
    final text=args[2] as String;
    validatePureWasm(bytes);
    final compiled=await wasm.WebAssembly.compile(bytes.buffer);
    if(wasm.Module.imports(compiled).isNotEmpty) _fail('WASM imports forbidden');
    final symbols=wasm.Module.exports(compiled);
    if(symbols.length!=2 ||
        !symbols.any((s)=>s.name=='memory'&&s.kind==wasm.ImportExportKind.memory) ||
        !symbols.any((s)=>s.name=='transform'&&s.kind==wasm.ImportExportKind.function)) {
      _fail('Only memory + transform exports supported');
    }
    final instance=await wasm.WebAssembly.instantiateModule(compiled);
    final exportMemory=instance.exports['memory'];
    final exportFn=instance.exports['transform'];
    if(exportMemory is! wasm.MemoryImportExportValue ||
        exportFn is! wasm.FunctionImportExportValue) {
      _fail('Invalid WASM exports');
    }
    final memory=exportMemory.ref;
    if(memory.buffer.lengthInBytes < _inputOffset+_maxOutputBytes ||
        memory.buffer.lengthInBytes>_maxMemoryPages*65536) {
      _fail('WASM memory invalid');
    }
    final input=utf8.encode(text);
    if(input.length>_maxInputBytes) _fail('WASM input too long');
    memory.buffer.asUint8List(_inputOffset,_maxOutputBytes).fillRange(0,_maxOutputBytes,0);
    memory.buffer.asUint8List(_inputOffset,input.length).setAll(0,input);
    final outputLength=exportFn.ref([_inputOffset,input.length]);
    if(outputLength is! int || outputLength<0 || outputLength>_maxOutputBytes ||
        memory.buffer.lengthInBytes>_maxMemoryPages*65536) {
      _fail('WASM output out of bounds');
    }
    final result=utf8.decode(memory.buffer.asUint8List(_inputOffset,outputLength),
        allowMalformed:false);
    Isolate.exit(sendPort,{'ok':true,'text':result});
  }catch(_){
    Isolate.exit(sendPort,{'ok':false});
  }
}
