import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:dyrakdgram_mobile/encrypted_ghost_vault.dart';
import 'package:dyrakdgram_mobile/ghost_journal.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory temp;

  setUp(() async {
    temp = await Directory.systemTemp.createTemp('dyrak-vault-test-');
  });
  tearDown(() async {
    if (await temp.exists()) await temp.delete(recursive: true);
  });

  test('encrypted mobile file retains consented records, never plaintext', () async {
    final now = DateTime.utc(2026, 11, 29, 10);
    final vault = EncryptedGhostVault(now: () => now);
    await vault.unlock(
      accountId: '11111', passphrase: 'correct horse battery', directory: temp.path);
    await vault.append(GhostTextEntry(
      chatId: '200', messageId: '300', text: 'Чувствително съобщение',
      kind: 'deleted', savedAt: now));
    expect(vault.size, 1);
    final path = vault.filePath!;
    final encrypted = await File(path).readAsString();
    expect(encrypted, isNot(contains('Чувствително съобщение')));
    expect(encrypted, isNot(contains('200')));
    vault.lock();
    expect(vault.entriesForChat('200'), isEmpty);

    final wrong = EncryptedGhostVault(now: () => now);
    await expectLater(wrong.unlock(
      accountId: '11111', passphrase: 'another password', directory: temp.path),
      throwsA(isA<Exception>()));
    expect(wrong.unlocked, false);

    final restored = EncryptedGhostVault(now: () => now);
    await restored.unlock(
      accountId: '11111', passphrase: 'correct horse battery', directory: temp.path);
    expect(restored.entriesForChat('200').single.text, 'Чувствително съобщение');
    await restored.clearChat('200');
    restored.lock();
    final third = EncryptedGhostVault(now: () => now);
    await third.unlock(
      accountId: '11111', passphrase: 'correct horse battery', directory: temp.path);
    expect(third.size, 0);
  });

  test('account separation, bounded captures, and explicit purge', () async {
    final now = DateTime.utc(2026, 11, 29, 10);
    final first = EncryptedGhostVault(now: () => now);
    await first.unlock(accountId: '111', passphrase: 'long archive passphrase',
      directory: temp.path);
    await first.append(GhostTextEntry(chatId: '20', messageId: '30',
      text: 'only account 111', kind: 'edited', savedAt: now));
    first.lock();

    final second = EncryptedGhostVault(now: () => now);
    await second.unlock(accountId: '222', passphrase: 'long archive passphrase',
      directory: temp.path);
    expect(second.size, 0);
    expect(second.entriesForChat('20'), isEmpty);
    await second.clear();
    second.lock();

    final restored = EncryptedGhostVault(now: () => now);
    await restored.unlock(accountId: '111', passphrase: 'long archive passphrase',
      directory: temp.path);
    expect(restored.entriesForChat('20').single.text, 'only account 111');
    await restored.clear();
    expect(restored.size, 0);
  });
}
