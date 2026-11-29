import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:cryptography/cryptography.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:dyrakdgram_mobile/signed_wasm_plugins.dart';

final _identity=Uint8List.fromList([
  0,97,115,109,1,0,0,0,
  1,7,1,96,2,127,127,1,127,
  3,2,1,0,
  5,4,1,1,1,16,
  7,22,2,6,109,101,109,111,114,121,2,0,
  9,116,114,97,110,115,102,111,114,109,0,0,
  10,6,1,4,0,32,1,11
]);
final _loop=Uint8List.fromList([
  ..._identity.sublist(0,_identity.length-8),
  10,11,1,9,0,3,64,12,0,11,65,0,11
]);

class _Fixture {
  _Fixture(this.manifest,this.payload,this.spki);
  final Map<String,dynamic> manifest;
  final Uint8List payload;
  final String spki;
}

Future<_Fixture> _fixture({Uint8List? wasm, String platform='android'}) async {
  final content=wasm??_identity;
  final algo=Ed25519(),key=await Ed25519().newKeyPair();
  final pub=await key.extractPublicKey();
  final spki=base64Encode([
    0x30,0x2a,0x30,0x05,0x06,0x03,0x2b,0x65,0x70,0x03,0x21,0x00,
    ...pub.bytes
  ]);
  final m=<String,dynamic>{
    'schema_version':2,
    'package_id':'native-test',
    'package_version':'1.0.0',
    'minimum_host_version':'0.4.0',
    'platforms':['android','ios','web','windows','macos','linux'],
    'capabilities':['text.transform_local'],
    'execution_kind':'wasm_pure',
    'payload_sha256':sha256.convert(content).toString(),
    'signer_key_id':'mobile-test-publisher',
  };
  final signature=await algo.sign(utf8.encode(canonicalSignedJson(m)),keyPair:key);
  return _Fixture({...m,'signature_ed25519':base64Encode(signature.bytes)},
      Uint8List.fromList(content),spki);
}

void main() {
  test('pure WASM binary is admitted and malformed memory is rejected',(){
    expect(()=>validatePureWasm(_identity),returnsNormally);
    final invalid=Uint8List.fromList(_identity);
    final index=invalid.indexOf(5);
    // Locate memory section exactly; do not rely on file offsets.
    final memory=List<int>.generate(invalid.length-6,(i)=>i).firstWhere(
      (i)=>invalid.sublist(i,i+6).join(',')=='5,4,1,1,1,16');
    expect(memory,greaterThan(index));
    invalid[memory+5]=17;
    expect(()=>validatePureWasm(invalid),throwsFormatException);
    expect(()=>validatePureWasm(Uint8List.fromList([1,2,3])),throwsFormatException);
  });

  test('Ed25519 verifies exact metadata, version and mobile target',() async {
    final f=await _fixture();
    final approved=await inspectSignedWasm(
      manifest:f.manifest,payload:f.payload,signerSpkiBase64:f.spki,
      platform:'android');
    expect(approved.id,'native-test');
    expect(approved.fingerprint,hasLength(64));
    expect((await inspectSignedWasm(
      manifest:f.manifest,payload:f.payload,signerSpkiBase64:f.spki,
      platform:'ios')).platform,'ios');
    await expectLater(inspectSignedWasm(
      manifest:{...f.manifest,'package_version':'1.0.1'},
      payload:f.payload,signerSpkiBase64:f.spki,platform:'ios'),
      throwsFormatException);
    await expectLater(inspectSignedWasm(
      manifest:{...f.manifest,'capabilities':['telegram.send']},
      payload:f.payload,signerSpkiBase64:f.spki,platform:'android'),
      throwsFormatException);
    await expectLater(inspectSignedWasm(
      manifest:{...f.manifest,'platforms':['ios']},
      payload:f.payload,signerSpkiBase64:f.spki,platform:'android'),
      throwsFormatException);
    await expectLater(inspectSignedWasm(
      manifest:{...f.manifest,'script':'hidden'},
      payload:f.payload,signerSpkiBase64:f.spki,platform:'android'),
      throwsFormatException);
    await expectLater(inspectSignedWasm(
      manifest:f.manifest,payload:Uint8List.fromList([...f.payload,0]),
      signerSpkiBase64:f.spki,platform:'android'),
      throwsFormatException);
  });

  test('requires independent publisher trust AND exact capability opt-in',() async {
    final f=await _fixture();
    final host=SignedWasmPlugins(platform:'android');
    await expectLater(host.install(manifest:f.manifest,payload:f.payload,
      signerSpkiBase64:f.spki,trustPublisher:false,grantTextTransform:true),
      throwsStateError);
    await expectLater(host.install(manifest:f.manifest,payload:f.payload,
      signerSpkiBase64:f.spki,trustPublisher:true,grantTextTransform:false),
      throwsStateError);
    expect(host.packages,isEmpty);
    final info=await host.install(manifest:f.manifest,payload:f.payload,
      signerSpkiBase64:f.spki,trustPublisher:true,grantTextTransform:true);
    expect(info.granted,isTrue);
    expect(host.packages.single.id,info.id);
    host.revokeGrant(info.id);
    expect(host.packages.single.granted,isFalse);
    await expectLater(host.run(info.id,'hi'),throwsStateError);
    host.reset();
    expect(host.packages,isEmpty);
  });

  test('actually executes a signed WASM transform in a killable Dart isolate',() async {
    final f=await _fixture();
    final host=SignedWasmPlugins(platform:'android');
    await host.install(manifest:f.manifest,payload:f.payload,signerSpkiBase64:f.spki,
        trustPublisher:true,grantTextTransform:true);
    final result=await host.run('native-test','Български тест',timeoutMs:2000);
    expect(result,'Български тест');
    expect(host.packages.single.granted,isTrue);
    host.reset();
  });

  test('time limit kills infinite-loop WASM isolate without blocking UI',() async {
    final f=await _fixture(wasm:_loop);
    final host=SignedWasmPlugins(platform:'ios');
    await host.install(manifest:f.manifest,payload:f.payload,signerSpkiBase64:f.spki,
        trustPublisher:true,grantTextTransform:true);
    await expectLater(host.run('native-test','Test',timeoutMs:200),
        throwsA(isA<TimeoutException>()));
    host.reset();
  });

  test('revocation stops active execution and blocks publisher',() async {
    final f=await _fixture(wasm:_loop);
    final host=SignedWasmPlugins(platform:'android');
    await host.install(manifest:f.manifest,payload:f.payload,signerSpkiBase64:f.spki,
        trustPublisher:true,grantTextTransform:true);
    final pending=host.run('native-test','Test',timeoutMs:2000);
    await Future<void>.delayed(const Duration(milliseconds:80));
    host.revokeSigner('mobile-test-publisher');
    await expectLater(pending,throwsStateError);
    expect(host.packages.single.granted,isFalse);
    await expectLater(host.run('native-test','Test'),throwsStateError);
    await expectLater(host.install(manifest:f.manifest,payload:f.payload,
      signerSpkiBase64:f.spki,trustPublisher:true,grantTextTransform:true),
      throwsStateError);
  });

  test('rejects oversized input and foreign package execution kinds',() async {
    final f=await _fixture();
    final host=SignedWasmPlugins(platform:'android');
    await host.install(manifest:f.manifest,payload:f.payload,signerSpkiBase64:f.spki,
        trustPublisher:true,grantTextTransform:true);
    await expectLater(host.run('native-test','x'*1025),throwsStateError);
    await expectLater(inspectSignedWasm(manifest:{...f.manifest,
      'execution_kind':'native'},payload:f.payload,
      signerSpkiBase64:f.spki,platform:'android'),throwsFormatException);
    host.reset();
  });
}
