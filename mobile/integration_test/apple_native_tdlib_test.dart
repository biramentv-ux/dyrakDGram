import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:dyrakdgram_mobile/td_transport.dart';

// Runs on an actual Xcode iPhone Simulator linked against our pinned,
// locally built official TDLib. No test Telegram accounts, OTPs or keys.
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('official native TDLib C symbols and auth state on iOS Simulator',
      (tester) async {
    const native = MethodChannel('dyrakdgram/native_tdlib');
    final linked = await native.invokeMethod<bool>('verifyNativeTdlib');
    expect(linked, isTrue,
        reason: 'Runner must link and load the official TDLib XCFramework');

    final transport = NativeTdTransport();
    final result = transport.updates.firstWhere((event) =>
        event['@type'] == 'updateAuthorizationState' ||
        event['@type'] == 'authorizationStateWaitTdlibParameters');
    try {
      await transport.start();
      final message = await result.timeout(const Duration(seconds: 40));
      final dynamic state;
      if (message['@type'] == 'updateAuthorizationState') {
        final auth = message['authorization_state'];
        state = auth is Map ? auth['@type'] : null;
      } else {
        state = message['@type'];
      }
      expect(state, isNotNull);
      expect(state.toString(), startsWith('authorizationState'));
    } finally {
      await transport.stop();
    }
  });
}
