// Data-only Telegram template extensions. Never execute imported code.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:file_picker/file_picker.dart';

class TemplateEntry {
  const TemplateEntry(this.pluginId, this.pluginName, this.id, this.label, this.text);
  final String pluginId, pluginName, id, label, text;
}

class TemplatePlugin {
  const TemplatePlugin(this.id, this.name, this.entries);
  final String id, name;
  final List<TemplateEntry> entries;
}

class TemplateExtensions {
  static const maxBytes = 32768, maxPlugins = 32, maxTemplates = 24;
  Directory? _directory;
  int _epoch = 0;
  final Map<String, TemplatePlugin> _installed = {};
  final Set<String> _disabled = {};
  List<TemplatePlugin> get plugins => _installed.values.toList(growable: false);
  List<TemplateEntry> get enabledTemplates => [
    for (final plugin in _installed.values)
      if (!_disabled.contains(plugin.id)) ...plugin.entries,
  ];
  bool enabled(String id) => _installed.containsKey(id) && !_disabled.contains(id);
  void clear() {
    _epoch++;
    _directory = null;
    _installed.clear();
    _disabled.clear();
  }

  static bool _id(Object? value) =>
      value is String && value.length >= 3 && value.length <= 64 &&
      RegExp(r'^[a-z0-9]+(?:-[a-z0-9]+)*$').hasMatch(value);

  static bool _title(Object? v, int limit) =>
      v is String && v.trim().isNotEmpty && v.runes.length <= limit &&
      !v.runes.any((c) => c < 32 || c == 127);

  static bool _text(Object? v) =>
      v is String && v.trim().isNotEmpty && v.runes.length <= 4096 &&
      !v.runes.any((c) => c == 127 || (c < 32 && c != 9 && c != 10));

  static void _keys(Map<String, dynamic> obj, Set<String> keys) {
    if (obj.keys.toSet().difference(keys).isNotEmpty ||
        keys.difference(obj.keys.toSet()).isNotEmpty) {
      throw const FormatException('Непозволени полета в JSON плъгина.');
    }
  }

  static TemplatePlugin parse(Uint8List bytes) {
    if (bytes.isEmpty || bytes.lengthInBytes > maxBytes) {
      throw const FormatException('JSON плъгинът трябва да е до 32 KiB.');
    }
    final decoded = jsonDecode(utf8.decode(bytes, allowMalformed: false));
    if (decoded is! Map<String, dynamic>) {
      throw const FormatException('Невалиден JSON плъгин.');
    }
    _keys(decoded, {'schema_version', 'id', 'name', 'version', 'templates'});
    final id = decoded['id'], name = decoded['name'], version = decoded['version'];
    final list = decoded['templates'];
    if (decoded['schema_version'] != 1 || !_id(id) || !_title(name, 64) ||
        !_title(version, 32) || list is! List || list.isEmpty ||
        list.length > maxTemplates) {
      throw const FormatException('Невалидни данни на плъгина.');
    }
    final unique = <String>{};
    final entries = <TemplateEntry>[];
    for (final raw in list) {
      if (raw is! Map<String, dynamic>) {
        throw const FormatException('Невалиден шаблон.');
      }
      _keys(raw, {'id', 'label', 'text'});
      final tid = raw['id'], label = raw['label'], content = raw['text'];
      if (!_id(tid) || !unique.add(tid as String) ||
          !_title(label, 64) || !_text(content)) {
        throw const FormatException('Невалиден или повторен шаблон.');
      }
      entries.add(TemplateEntry(id as String, name as String, tid,
          label as String, content as String));
    }
    return TemplatePlugin(id as String, name as String, entries);
  }

  static Future<void> _safeDirectory(Directory dir) async {
    var kind = await FileSystemEntity.type(dir.path, followLinks: false);
    if (kind == FileSystemEntityType.notFound) {
      await dir.create(recursive: true);
      kind = await FileSystemEntity.type(dir.path, followLinks: false);
    }
    if (kind != FileSystemEntityType.directory) {
      throw const FileSystemException('Untrusted extension directory');
    }
  }

  Future<void> load(String root, String environment,
      {required String accountId}) async {
    if (environment != 'test' && environment != 'production') {
      throw ArgumentError('Unknown Telegram environment');
    }
    if (!RegExp(r'^[1-9][0-9]{0,18}$').hasMatch(accountId)) {
      throw ArgumentError('Verified Telegram account ID required');
    }
    clear();
    final current = _epoch;
    final parent = Directory('$root${Platform.pathSeparator}extensions');
    await _safeDirectory(parent);
    final templates = Directory('${parent.path}${Platform.pathSeparator}templates');
    await _safeDirectory(templates);
    final environmentDir = Directory(
        '${templates.path}${Platform.pathSeparator}$environment');
    await _safeDirectory(environmentDir);
    final dir = Directory(
        '${environmentDir.path}${Platform.pathSeparator}$accountId');
    await _safeDirectory(dir);
    final found = <String, TemplatePlugin>{};
    for (final entity in dir.listSync(followLinks: false)) {
      if (await FileSystemEntity.type(entity.path, followLinks: false) ==
          FileSystemEntityType.link) {
        throw const FileSystemException('Symlinked plugins are prohibited');
      }
      if (entity is! File || !entity.path.endsWith('.json')) continue;
      if (found.length == maxPlugins) {
        throw const FormatException('Твърде много плъгини.');
      }
      final size = await entity.length();
      if (size == 0 || size > maxBytes) {
        throw const FormatException('Невалиден размер на плъгин.');
      }
      final parsed = parse(await entity.readAsBytes());
      if (found.containsKey(parsed.id) ||
          !entity.path.endsWith('${parsed.id}.json')) {
        throw const FormatException('Невалидно име или повторен плъгин.');
      }
      found[parsed.id] = parsed;
    }
    final state = File('${dir.path}${Platform.pathSeparator}.disabled.state');
    final disabled = <String>{};
    final stateType = await FileSystemEntity.type(state.path, followLinks: false);
    if (stateType != FileSystemEntityType.notFound) {
      if (stateType != FileSystemEntityType.file ||
          await state.length() > 2048) {
        throw const FormatException('Невалидни настройки на плъгините.');
      }
      final values = jsonDecode(await state.readAsString());
      if (values is! List || values.length > maxPlugins ||
          values.any((value) => !_id(value))) {
        throw const FormatException('Невалидни настройки на плъгините.');
      }
      disabled.addAll(values.cast<String>());
    }
    if (_epoch != current) throw StateError('Telegram session changed');
    _installed.addAll(found);
    _disabled.addAll(disabled);
    _directory = dir;
  }

  Future<String?> importFromPicker() async {
    final epoch = _epoch;
    final file = await FilePicker.pickFile(
      type: FileType.custom, allowedExtensions: const ['json']);
    if (file == null) return null;
    final length = file.lengthSync() ?? await file.length();
    if (length == null || length <= 0 || length > maxBytes ||
        !file.name.toLowerCase().endsWith('.json')) {
      throw const FormatException('Избери JSON файл до 32 KiB.');
    }
    final data = await file.readAsBytes();
    if (epoch != _epoch) throw StateError('Telegram session changed');
    return importBytes(data, epoch: epoch);
  }

  Future<String> importBytes(Uint8List data, {int? epoch}) async {
    final plugin = parse(data);
    final dir = _directory;
    if (dir == null || (epoch != null && epoch != _epoch)) {
      throw StateError('No active Telegram plugin environment');
    }
    if (_installed.containsKey(plugin.id)) {
      throw const FormatException('Този плъгин вече е инсталиран.');
    }
    if (_installed.length >= maxPlugins) {
      throw const FormatException('Лимитът е 32 плъгина.');
    }
    await _safeDirectory(dir);
    final file = File('${dir.path}${Platform.pathSeparator}${plugin.id}.json');
    await file.create(exclusive: true);
    try {
      await file.writeAsBytes(data, flush: true);
      if (epoch != null && epoch != _epoch) {
        throw StateError('Telegram session changed');
      }
      _installed[plugin.id] = plugin;
    } catch (_) {
      await file.delete();
      rethrow;
    }
    return plugin.id;
  }

  Future<void> setEnabled(String id, bool enabled) async {
    if (!_installed.containsKey(id)) throw ArgumentError('Unknown plugin');
    final dir = _directory;
    if (dir == null) throw StateError('No Telegram profile selected');
    final next = Set<String>.of(_disabled);
    if (enabled) { next.remove(id); } else { next.add(id); }
    final state = File('${dir.path}${Platform.pathSeparator}.disabled.state');
    final temporary = File('${dir.path}${Platform.pathSeparator}.disabled.tmp');
    if (await FileSystemEntity.type(temporary.path, followLinks: false) !=
        FileSystemEntityType.notFound) {
      throw const FileSystemException('Unexpected plugin state file');
    }
    await temporary.create(exclusive: true);
    try {
      await temporary.writeAsString(jsonEncode(next.toList()..sort()), flush: true);
      await temporary.rename(state.path);
      _disabled..clear()..addAll(next);
    } catch (_) {
      if (await temporary.exists()) await temporary.delete();
      rethrow;
    }
  }
}
).hasMatch(accountId)) {
      throw ArgumentError('Verified Telegram account ID required');
    }
    clear();
    final current = _epoch;
    final parent = Directory('$root${Platform.pathSeparator}extensions');
    await _safeDirectory(parent);
    final templates = Directory('${parent.path}${Platform.pathSeparator}templates');
    await _safeDirectory(templates);
    final dir = Directory('${templates.path}${Platform.pathSeparator}$environment');
    await _safeDirectory(dir);
    final found = <String, TemplatePlugin>{};
    for (final entity in dir.listSync(followLinks: false)) {
      if (await FileSystemEntity.type(entity.path, followLinks: false) ==
          FileSystemEntityType.link) {
        throw const FileSystemException('Symlinked plugins are prohibited');
      }
      if (entity is! File || !entity.path.endsWith('.json')) continue;
      if (found.length == maxPlugins) {
        throw const FormatException('Твърде много плъгини.');
      }
      final size = await entity.length();
      if (size == 0 || size > maxBytes) {
        throw const FormatException('Невалиден размер на плъгин.');
      }
      final parsed = parse(await entity.readAsBytes());
      if (found.containsKey(parsed.id) ||
          !entity.path.endsWith('${parsed.id}.json')) {
        throw const FormatException('Невалидно име или повторен плъгин.');
      }
      found[parsed.id] = parsed;
    }
    final state = File('${dir.path}${Platform.pathSeparator}.disabled.state');
    final disabled = <String>{};
    final stateType = await FileSystemEntity.type(state.path, followLinks: false);
    if (stateType != FileSystemEntityType.notFound) {
      if (stateType != FileSystemEntityType.file ||
          await state.length() > 2048) {
        throw const FormatException('Невалидни настройки на плъгините.');
      }
      final values = jsonDecode(await state.readAsString());
      if (values is! List || values.length > maxPlugins ||
          values.any((value) => !_id(value))) {
        throw const FormatException('Невалидни настройки на плъгините.');
      }
      disabled.addAll(values.cast<String>());
    }
    if (_epoch != current) throw StateError('Telegram session changed');
    _installed.addAll(found);
    _disabled.addAll(disabled);
    _directory = dir;
  }

  Future<String?> importFromPicker() async {
    final epoch = _epoch;
    final file = await FilePicker.pickFile(
      type: FileType.custom, allowedExtensions: const ['json']);
    if (file == null) return null;
    final length = file.lengthSync() ?? await file.length();
    if (length == null || length <= 0 || length > maxBytes ||
        !file.name.toLowerCase().endsWith('.json')) {
      throw const FormatException('Избери JSON файл до 32 KiB.');
    }
    final data = await file.readAsBytes();
    if (epoch != _epoch) throw StateError('Telegram session changed');
    return importBytes(data, epoch: epoch);
  }

  Future<String> importBytes(Uint8List data, {int? epoch}) async {
    final plugin = parse(data);
    final dir = _directory;
    if (dir == null || (epoch != null && epoch != _epoch)) {
      throw StateError('No active Telegram plugin environment');
    }
    if (_installed.containsKey(plugin.id)) {
      throw const FormatException('Този плъгин вече е инсталиран.');
    }
    if (_installed.length >= maxPlugins) {
      throw const FormatException('Лимитът е 32 плъгина.');
    }
    await _safeDirectory(dir);
    final file = File('${dir.path}${Platform.pathSeparator}${plugin.id}.json');
    await file.create(exclusive: true);
    try {
      await file.writeAsBytes(data, flush: true);
      if (epoch != null && epoch != _epoch) {
        throw StateError('Telegram session changed');
      }
      _installed[plugin.id] = plugin;
    } catch (_) {
      await file.delete();
      rethrow;
    }
    return plugin.id;
  }

  Future<void> setEnabled(String id, bool enabled) async {
    if (!_installed.containsKey(id)) throw ArgumentError('Unknown plugin');
    final dir = _directory;
    if (dir == null) throw StateError('No Telegram profile selected');
    final next = Set<String>.of(_disabled);
    if (enabled) { next.remove(id); } else { next.add(id); }
    final state = File('${dir.path}${Platform.pathSeparator}.disabled.state');
    final temporary = File('${dir.path}${Platform.pathSeparator}.disabled.tmp');
    if (await FileSystemEntity.type(temporary.path, followLinks: false) !=
        FileSystemEntityType.notFound) {
      throw const FileSystemException('Unexpected plugin state file');
    }
    await temporary.create(exclusive: true);
    try {
      await temporary.writeAsString(jsonEncode(next.toList()..sort()), flush: true);
      await temporary.rename(state.path);
      _disabled..clear()..addAll(next);
    } catch (_) {
      if (await temporary.exists()) await temporary.delete();
      rethrow;
    }
  }
}
