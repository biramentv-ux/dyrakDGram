// Offline BG/EN/RU localization. Reviewed catalogue is generated into
// i18n_packs.dart; no private Telegram message ever leaves the device.
import 'dart:ui' show PlatformDispatcher;

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:material_ui/material_ui.dart';

import 'i18n_packs.dart';

class AppLanguage {
  AppLanguage._();

  static const supported = <String>['bg', 'en', 'ru'];
  static const _storageKey = 'dyrakdgram.ui.language.v1';
  static const FlutterSecureStorage _storage = FlutterSecureStorage();

  static String _normalize(String? language) {
    if (language == null || language.isEmpty) return 'bg';
    final normalized = language.toLowerCase().split(RegExp('[-_]')).first;
    return supported.contains(normalized) ? normalized : 'bg';
  }

  static final ValueNotifier<String> current = ValueNotifier<String>(
    _normalize(PlatformDispatcher.instance.locale.languageCode),
  );

  static String get code => current.value;

  static String t(String source, [Map<String, Object?> values = const {}]) {
    var translated = dyrakLanguagePacks[code]?[source] ??
        dyrakLanguagePacks['bg']?[source] ??
        source;
    if (values.isNotEmpty) {
      translated = translated.replaceAllMapped(
        RegExp(r'\{([a-zA-Z][a-zA-Z0-9_]*)\}'),
        (match) => values.containsKey(match.group(1))
            ? values[match.group(1)].toString()
            : match.group(0)!,
      );
    }
    return translated;
  }

  static Future<void> restore() async {
    try {
      final stored = await _storage.read(key: _storageKey);
      if (stored != null && supported.contains(stored)) current.value = stored;
    } catch (_) {
      // Permissions/keychain can be unavailable in Flutter widget tests and
      // early app startup; the OS language remains a safe, offline fallback.
    }
  }

  static Future<bool> choose(String locale) async {
    if (!supported.contains(locale)) return false;
    current.value = locale;
    try {
      await _storage.write(key: _storageKey, value: locale);
    } catch (_) {
      // An OS secure-store failure does not break the current app session.
    }
    return true;
  }
}

/// Translates only known UI keys. Unknown strings pass through unchanged.
/// Prefer wrapping constant UI labels; never use this widget for the
/// contents of a Telegram message or a sender-controlled chat title.
class I18nText extends StatelessWidget {
  const I18nText(this.data, {
    super.key,
    this.style,
    this.textAlign,
    this.overflow,
    this.maxLines,
    this.softWrap,
    this.semanticsLabel,
  });

  final String data;
  final TextStyle? style;
  final TextAlign? textAlign;
  final TextOverflow? overflow;
  final int? maxLines;
  final bool? softWrap;
  final String? semanticsLabel;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<String>(
    valueListenable: AppLanguage.current,
    builder: (context, _, child) => Text(
      AppLanguage.t(data),
      style: style,
      textAlign: textAlign,
      overflow: overflow,
      maxLines: maxLines,
      softWrap: softWrap,
      semanticsLabel: semanticsLabel == null
          ? null
          : AppLanguage.t(semanticsLabel!),
    ),
  );
}
