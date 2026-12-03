// Trusted first-party offline tools. No Telegram requests, storage, network,
// package loading, background send or arbitrary expression evaluation.
class LoadedPluginText {
  const LoadedPluginText(this.id, this.date, this.text, this.outgoing);
  final int id, date;
  final String text;
  final bool outgoing;
}

class LoadedPluginStats {
  const LoadedPluginStats(this.loaded, this.incoming, this.outgoing, this.withText);
  final int loaded, incoming, outgoing, withText;
}

// The same stable IDs are recorded in shared/plugins/legacy_catalog.json.
// Grant lifetime is the current Telegram authorization, never stored on disk.
class BuiltinPlugins {
  static const supportedIds = <String>[
    'legacy-011', 'legacy-012', 'legacy-013', 'legacy-082', 'legacy-098',
  ];
  static const emoji = <String>[
    '😀', '👍', '❤️', '😂', '🎉', '🙏', '🔥', '👋', '✅', '😊', '💬', '🚀',
  ];
  static const replies = <String, List<String>>{
    'bg': ['Здравей! 👋', 'Благодаря за съобщението.',
      'Ще ти отговоря по-късно.', 'Получих информацията.'],
    'en': ['Hello! 👋', 'Thanks for your message.',
      "I'll reply later.", 'I received the information.'],
    'ru': ['Привет! 👋', 'Спасибо за сообщение.',
      'Отвечу позже.', 'Информацию получил.'],
  };
  final _enabled = <String>{};

  bool enabled(String id) => _enabled.contains(id);
  void setEnabled(String id, bool enabled) {
    if (!supportedIds.contains(id)) throw ArgumentError('Unknown built-in ID');
    if (enabled) {
      _enabled.add(id);
    } else {
      _enabled.remove(id);
    }
  }
  void reset() => _enabled.clear();

  static String quickReply(int index, String locale) {
    if (index < 0 || index >= 4) throw RangeError.index(index, replies['bg']!);
    return (replies[locale] ?? replies['bg']!)[index];
  }
  static String selectEmoji(int index) {
    if (index < 0 || index >= emoji.length) throw RangeError.index(index, emoji);
    return emoji[index];
  }
  static String composeDraft(String original, String addition) {
    if (addition.isEmpty || RegExp(r'[\x00-\x08\x0b-\x1f\x7f]').hasMatch(addition)) {
      throw const FormatException('Invalid draft text');
    }
    final spacer = original.isNotEmpty && !RegExp(r'\s$').hasMatch(original)
        ? ' ' : '';
    final combined = '$original$spacer$addition';
    if (combined.runes.length > 4096) {
      throw const FormatException('Telegram draft size exceeded');
    }
    return combined;
  }

  /// Bound all work to currently loaded standard, savable *text* messages.
  /// The calling controller must separately enforce auth, chat and privacy.
  static List<LoadedPluginText> loadedText(List<dynamic> input) {
    final rows = <LoadedPluginText>[];
    for (final item in input) {
      if (item is! Map) continue;
      final content = item['content'];
      if (content is! Map || content['@type'] != 'messageText' ||
          item['can_be_saved'] == false || item['is_secret'] == true) {
        continue;
      }
      final body = content['text'];
      final text = body is Map ? body['text'] : null;
      final rawId = item['id'];
      final id = rawId is int ? rawId :
          rawId is String && RegExp(r'^[1-9][0-9]{0,18}
      if (text is! String || text.length > 8192 || id is! int || id <= 0 ||
          item['is_outgoing'] is! bool) {
        continue;
      }
      final date = item['date'];
      rows.add(LoadedPluginText(id,
          date is int && date > 0 ? date : 0,
          text.runes.length > 4096 ? String.fromCharCodes(text.runes.take(4096)) : text,
          item['is_outgoing'] as bool));
    }
    rows.sort((a, b) {
      final time = a.date.compareTo(b.date);
      return time != 0 ? time : a.id.compareTo(b.id);
    });
    return rows.length <= 500 ? rows : rows.sublist(rows.length - 500);
  }

  static List<LoadedPluginText> filter(List<LoadedPluginText> input,
      {String query = '', String direction = 'all'}) {
    if (query.runes.length > 100 ||
        !const ['all', 'incoming', 'outgoing'].contains(direction)) {
      throw const FormatException('Invalid local filter');
    }
    final match = query.trim().toLowerCase();
    return input.where((row) =>
        (direction == 'all' || row.outgoing == (direction == 'outgoing')) &&
        (match.isEmpty || row.text.toLowerCase().contains(match))).take(100).toList();
  }

  static LoadedPluginStats stats(List<LoadedPluginText> input) {
    final outgoing = input.where((row) => row.outgoing).length;
    return LoadedPluginStats(input.length, input.length - outgoing, outgoing,
        input.where((row) => row.text.trim().isNotEmpty).length);
  }

  // Intentionally *not* eval, dart:mirrors, VM scripting or a network API.
  // Exactly two bounded signed operands and one binary arithmetic operator.
  static String calculate(String expression) {
    if (expression.runes.length > 80) {
      throw const FormatException('Expression too long');
    }
    final pattern = RegExp(
      r'^\s*(-?\d{1,12}(?:\.\d{1,6})?)\s*([+\-*/])\s*(-?\d{1,12}(?:\.\d{1,6})?)\s*$');
    final m = pattern.firstMatch(expression);
    if (m == null) throw const FormatException('Use e.g. 12 * 3');
    final a = double.parse(m.group(1)!);
    final b = double.parse(m.group(3)!);
    final op = m.group(2);
    final double value;
    switch (op) {
      case '+': value = a + b;
      case '-': value = a - b;
      case '*': value = a * b;
      case '/':
        if (b == 0) throw const FormatException('Division by zero');
        value = a / b;
      default: throw const FormatException('Unsupported operator');
    }
    if (!value.isFinite || value.abs() > 9999999999999) {
      throw const FormatException('Result out of range');
    }
    if (value.abs() < 0.0000005) return '0';
    var result = value.toStringAsFixed(6);
    result = result.replaceFirst(RegExp(r'0+$'), '').replaceFirst(RegExp(r'\.$'), '');
    return result;
  }
}
).hasMatch(rawId)
              ? int.tryParse(rawId) : null;
      if (text is! String || text.length > 8192 || id is! int || id <= 0 ||
          item['is_outgoing'] is! bool) {
        continue;
      }
      final date = item['date'];
      rows.add(LoadedPluginText(id,
          date is int && date > 0 ? date : 0,
          text.runes.length > 4096 ? String.fromCharCodes(text.runes.take(4096)) : text,
          item['is_outgoing'] as bool));
    }
    rows.sort((a, b) {
      final time = a.date.compareTo(b.date);
      return time != 0 ? time : a.id.compareTo(b.id);
    });
    return rows.length <= 500 ? rows : rows.sublist(rows.length - 500);
  }

  static List<LoadedPluginText> filter(List<LoadedPluginText> input,
      {String query = '', String direction = 'all'}) {
    if (query.runes.length > 100 ||
        !const ['all', 'incoming', 'outgoing'].contains(direction)) {
      throw const FormatException('Invalid local filter');
    }
    final match = query.trim().toLowerCase();
    return input.where((row) =>
        (direction == 'all' || row.outgoing == (direction == 'outgoing')) &&
        (match.isEmpty || row.text.toLowerCase().contains(match))).take(100).toList();
  }

  static LoadedPluginStats stats(List<LoadedPluginText> input) {
    final outgoing = input.where((row) => row.outgoing).length;
    return LoadedPluginStats(input.length, input.length - outgoing, outgoing,
        input.where((row) => row.text.trim().isNotEmpty).length);
  }

  // Intentionally *not* eval, dart:mirrors, VM scripting or a network API.
  // Exactly two bounded signed operands and one binary arithmetic operator.
  static String calculate(String expression) {
    if (expression.runes.length > 80) {
      throw const FormatException('Expression too long');
    }
    final pattern = RegExp(
      r'^\s*(-?\d{1,12}(?:\.\d{1,6})?)\s*([+\-*/])\s*(-?\d{1,12}(?:\.\d{1,6})?)\s*$');
    final m = pattern.firstMatch(expression);
    if (m == null) throw const FormatException('Use e.g. 12 * 3');
    final a = double.parse(m.group(1)!);
    final b = double.parse(m.group(3)!);
    final op = m.group(2);
    final double value;
    switch (op) {
      case '+': value = a + b;
      case '-': value = a - b;
      case '*': value = a * b;
      case '/':
        if (b == 0) throw const FormatException('Division by zero');
        value = a / b;
      default: throw const FormatException('Unsupported operator');
    }
    if (!value.isFinite || value.abs() > 9999999999999) {
      throw const FormatException('Result out of range');
    }
    if (value.abs() < 0.0000005) return '0';
    var result = value.toStringAsFixed(6);
    result = result.replaceFirst(RegExp(r'0+$'), '').replaceFirst(RegExp(r'\.$'), '');
    return result;
  }
}
