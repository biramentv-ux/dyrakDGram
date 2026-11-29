import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:archive/archive.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:dyrakdgram_mobile/foreign_plugin_quarantine.dart';

Uint8List pythonFixture() => Uint8List.fromList(utf8.encode(
  "__id__ = 'sample_check'\n"
  "__name__ = 'Read-only sample'\n"
  "__version__ = '1.0'\n"
  "from base_plugin import BasePlugin\n"
  "class Demo(BasePlugin): pass\n"
));

Uint8List elyxFixture() {
  final a=Archive()
    ..add(ArchiveFile.string('refmap.yaml','main: main.py\nmetainfo: metainfo.yaml\n'))
    ..add(ArchiveFile.string('metainfo.yaml',
        "id: portable_example\nname: Portable test\nversion: '1.0'\n"))
    ..add(ArchiveFile.string('main.py',"print('must never run')"));
  return ZipEncoder().encodeBytes(a);
}
void main(){
  test('Python source import reports quarantine only, no execution grants',(){
    final r=ForeignInspector.inspect('test.plugin',pythonFixture());
    expect(r.id,'sample_check');
    expect(r.name,'Read-only sample');
    expect(r.executionPermitted,isFalse);
    expect(r.status,'quarantined');
    expect(r.sha256.length,64);
    expect(()=>ForeignInspector.inspect('test.exe',pythonFixture()),throwsFormatException);
    expect(()=>ForeignInspector.inspect('test.plugin',
        Uint8List.fromList(utf8.encode("__id__=f()\nBasePlugin"))),throwsFormatException);
  });
  test('Elyx and EAF ZIP contain refmap and metainfo, never execute main.py',(){
    final archive=elyxFixture();
    for(final extension in ['elyx','eaf','elyx.zip','eaf.zip']){
      final r=ForeignInspector.inspect('example.$extension',archive);
      expect(r.id,'portable_example');
      expect(r.name,'Portable test');
      expect(r.executionPermitted,isFalse);
    }
    expect(()=>ForeignInspector.inspect('fail.elyx',pythonFixture()),throwsA(anything));
  });
  test('malformed entrypoints and traversal are not admitted',(){
    final a=Archive()
      ..add(ArchiveFile.string('refmap.yaml','main: ../main.py\nmetainfo: metainfo.yaml\n'))
      ..add(ArchiveFile.string('metainfo.yaml','id: test_package\nname: Demo\n'))
      ..add(ArchiveFile.string('../main.py','print("bad")'));
    final bad=ZipEncoder().encodeBytes(a);
    expect(()=>ForeignInspector.inspect('malicious.elyx',bad),throwsFormatException);
  });
  test('device/account-isolated quarantine persists and can be removed',() async {
    final dir=await Directory.systemTemp.createTemp('dyrak-exdesktop-test-');
    try{
      final store=ForeignQuarantine();
      await store.load(dir.path,'test',accountId:'12345');
      final result=await store.importBytes('safe.plugin',pythonFixture());
      expect(store.reports.length,1);
      expect(store.reports.single.status,'quarantined');
      expect(()=>store.importBytes('safe.plugin',pythonFixture()),throwsFormatException);
      final other=ForeignQuarantine();
      await other.load(dir.path,'test',accountId:'77777');
      expect(other.reports,isEmpty);
      store.clear();
      await store.load(dir.path,'test',accountId:'12345');
      expect(store.reports.single.sha256,result.sha256);
      await store.remove(result.sha256);
      expect(store.reports,isEmpty);
      await expectLater(store.remove('../unsafe'),throwsStateError);
    }finally{
      await dir.delete(recursive:true);
    }
  });
  test('no account and test/prod boundary cannot import plugins',() async {
    final dir=await Directory.systemTemp.createTemp('dyrak-exdesktop-test-');
    try{
      final store=ForeignQuarantine();
      await expectLater(store.importBytes('x.plugin',pythonFixture()),throwsStateError);
      await expectLater(store.load(dir.path,'unknown',accountId:'123'),throwsArgumentError);
      await expectLater(store.load(dir.path,'production',accountId:'../'),throwsArgumentError);
      await store.load(dir.path,'production',accountId:'123');
      await store.importBytes('valid.plugin',pythonFixture());
      final testScope=ForeignQuarantine();
      await testScope.load(dir.path,'test',accountId:'123');
      expect(testScope.reports,isEmpty);
    }finally{await dir.delete(recursive:true);}
  });
}
