import 'package:dyrakdgram_mobile/ghost_journal.dart';
import 'package:flutter_test/flutter_test.dart';

Map<String, dynamic> textMessage(int id, String text, {Map<String, dynamic> extra = const {}}) =>
    <String, dynamic>{
      'id': id, 'chat_id': 20, 'date': 1730000000,
      'content': <String, dynamic>{
        '@type': 'messageText',
        'text': <String, dynamic>{'@type': 'formattedText', 'text': text},
      },
      ...extra,
    };

void main() {
  test('consent is off; only already observed text is locally preserved', () {
    final journal = GhostJournal();
    final messages = [textMessage(1, 'Before deletion')];
    expect(journal.captureDeleted('20', [1], messages, null), 0);
    journal.setEnabled(true);
    expect(journal.captureDeleted('21', [1], messages, null), 0);
    expect(journal.captureDeleted('20', [1, 2], messages, null), 1);
    expect(journal.captureDeleted('20', [1], messages, null), 0);
    expect(journal.entriesForChat('20').single.text, 'Before deletion');
    expect(journal.entriesForChat('21'), isEmpty);
    journal.setEnabled(false);
    expect(journal.size, 0);
    journal.setEnabled(true);
    expect(journal.size, 0);
  });

  test('edits retain earlier revisions and protected content is excluded', () {
    final journal = GhostJournal()..setEnabled(true);
    expect(journal.captureEdited(textMessage(1, 'First'), null), true);
    expect(journal.captureEdited(textMessage(1, 'Second'), null), true);
    expect(journal.entriesForChat('20').map((e) => e.text),
        ['Second', 'First']);
    for (final bad in [
      textMessage(2, 'Secret', extra: {'is_secret': true}),
      textMessage(3, 'Protected', extra: {'can_be_saved': false}),
      textMessage(4, 'TTL', extra: {'ttl': 20}),
      textMessage(5, 'Timer', extra: {'self_destruct_time': 5}),
    ]) {
      expect(journal.captureEdited(bad, null), false);
    }
    expect(journal.captureEdited(textMessage(6, 'Secret chat'),
        {'type': {'@type': 'chatTypeSecret'}}), false);
    expect(journal.captureEdited(textMessage(7, 'No forwards'),
        {'has_protected_content': true}), false);
    expect(journal.size, 2);
    journal.clearChat('20');
    expect(journal.size, 0);
    expect(journal.captureEdited(textMessage(8, 'Only current chat'), null), true);
    journal.clear();
    expect(journal.size, 0);
    expect(journal.enabled, true);
  });

  test('bounded global entries expire and are never restored across sessions', () {
    var now = DateTime.utc(2026, 11, 29, 10);
    final journal = GhostJournal(
      now: () => now, retention: const Duration(hours: 1), maxEntries: 2,
    )..setEnabled(true);
    for (var i = 1; i <= 3; i++) {
      expect(journal.captureEdited(textMessage(i, 'Revision $i'), null), true);
    }
    expect(journal.size, 2);
    expect(journal.entriesForChat('20').map((e) => e.messageId), ['3', '2']);
    now = now.add(const Duration(hours: 1));
    expect(journal.size, 0);
  });
}
