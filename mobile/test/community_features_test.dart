import 'dart:convert';
import 'dart:io';
import 'package:dyrakdgram_mobile/community_features.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('shared desktop Flutter vectors for UI masking and count', () {
    final spec = jsonDecode(
      File('../shared/community_features_vectors.json').readAsStringSync())
      as Map<String, dynamic>;
    expect(spec['schema_version'], 1);
    for (final item in spec['character_cases'] as List) {
      final value = item as Map<String, dynamic>;
      expect(CommunityFeatures.characterCount(value['text'] as String),
          value['count'], reason: value['text'] as String);
    }
    for (final item in spec['privacy_cases'] as List) {
      final value = item as Map<String, dynamic>;
      final mode = value['streamer'] as bool;
      expect(CommunityFeatures.visibleTitle(value['title'] as String, mode),
          value['visible_title']);
      expect(CommunityFeatures.visibleMessage(value['message'] as String, mode),
          value['visible_message']);
    }
    for (final item in spec['unread_cases'] as List) {
      final value = item as Map<String, dynamic>;
      expect(CommunityFeatures.visibleChat(value['unread'], value['only'] as bool),
          value['visible']);
    }
  });
  test('streamer mode affects rendering, not underlying Telegram data', () {
    const privateMessage = 'Лично 😀';
    expect(CommunityFeatures.visibleMessage(privateMessage, true),
        'Съобщението е скрито');
    expect(CommunityFeatures.visibleMessage(privateMessage, false),
        privateMessage);
    expect(CommunityFeatures.visibleChat('not-a-number', true), isFalse);
    expect(CommunityFeatures.visibleChat(-2, true), isFalse);
  });
}
