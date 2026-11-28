import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:dyrakdgram_mobile/template_extensions.dart';
import 'package:flutter_test/flutter_test.dart';

Uint8List payload(String id, {String text = 'Здравей!'}) =>
    Uint8List.fromList(utf8.encode(jsonEncode({
      'schema_version': 1,
      'id': id,
      'name': 'Тестови шаблони',
      'version': '1.0.0',
      'templates': [{'id': 'hello', 'label': 'Поздрав', 'text': text}],
    })));

void main() {
  late Directory root;
  late TemplateExtensions extensions;
  setUp(() async {
    root = await Directory.systemTemp.createTemp('dyrak-plugins-');
    extensions = TemplateExtensions();
    await extensions.load(root.path, 'production');
  });
  tearDown(() async {
    extensions.clear();
    await root.delete(recursive: true);
  });

  test('imported text requires manual send, is never interpreted as HTML', () async {
    await extensions.importBytes(payload('hello-world', text: '<script>alert(1)</script>'));
    expect(extensions.enabledTemplates, hasLength(1));
    expect(extensions.enabledTemplates.first.text, '<script>alert(1)</script>');
    expect(extensions.plugins.single.id, 'hello-world');
  });

  test('enable/disable persists only within one Telegram environment', () async {
    await extensions.importBytes(payload('hello-world'));
    await extensions.setEnabled('hello-world', false);
    expect(extensions.enabledTemplates, isEmpty);
    await extensions.load(root.path, 'production');
    expect(extensions.plugins, hasLength(1));
    expect(extensions.enabledTemplates, isEmpty);
    await extensions.setEnabled('hello-world', true);
    expect(extensions.enabledTemplates, hasLength(1));
    await extensions.load(root.path, 'test');
    expect(extensions.plugins, isEmpty);
    await extensions.load(root.path, 'production');
    expect(extensions.enabledTemplates, hasLength(1));
  });

  test('rejects duplicate imports and unknown plugins', () async {
    await extensions.importBytes(payload('test-plugin'));
    await expectLater(extensions.importBytes(payload('test-plugin')), throwsFormatException);
    await expectLater(extensions.setEnabled('unknown', true), throwsArgumentError);
  });

  test('rejects executable permissions, duplicate IDs, and malformed sizes', () {
    final bad = Uint8List.fromList(utf8.encode(
      '{"schema_version":1,"id":"x-good","name":"X","version":"1",'
      '"permissions":["telegram.send"],"templates":['
      '{"id":"hello","label":"Hi","text":"HELLO"}]}'));
    expect(() => TemplateExtensions.parse(bad), throwsFormatException);
    expect(() => TemplateExtensions.parse(Uint8List(32769)), throwsFormatException);
    expect(() => TemplateExtensions.parse(payload('../path')), throwsFormatException);
    final dupe = Uint8List.fromList(utf8.encode(jsonEncode({
      'schema_version': 1, 'id': 'plugin-name',
      'name': 'Name', 'version': '1',
      'templates': [
        {'id': 'same', 'label': 'One', 'text': 'A'},
        {'id': 'same', 'label': 'Two', 'text': 'B'},
      ]
    })));
    expect(() => TemplateExtensions.parse(dupe), throwsFormatException);
  });

  test('shared desktop/mobile manifest vectors remain compatible', () {
    final raw = File('../shared/plugins/test_vectors.json').readAsStringSync();
    final fixtures = jsonDecode(raw) as Map<String, dynamic>;
    for (final vector in fixtures['valid'] as List) {
      final source = Uint8List.fromList(utf8.encode(vector['raw'] as String));
      expect(() => TemplateExtensions.parse(source), returnsNormally,
          reason: vector['id'] as String);
    }
    for (final vector in fixtures['invalid'] as List) {
      final source = Uint8List.fromList(utf8.encode(vector['raw'] as String));
      expect(() => TemplateExtensions.parse(source), throwsFormatException,
          reason: vector['id'] as String);
    }
  });

  test('does not load symlinked plugin manifests', () async {
    await extensions.importBytes(payload('first-plugin'));
    final dir = Directory(root.path + Platform.pathSeparator +
        'extensions' + Platform.pathSeparator + 'templates' +
        Platform.pathSeparator + 'production');
    final target = File(dir.path + Platform.pathSeparator + 'first-plugin.json');
    final link = Link(dir.path + Platform.pathSeparator + 'another-plugin.json');
    await link.create(target.path);
    await expectLater(extensions.load(root.path, 'production'),
        throwsA(isA<FileSystemException>()));
  });
}
