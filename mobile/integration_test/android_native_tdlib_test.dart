import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:dyrakdgram_mobile/td_transport.dart';

// Real official libtdjson.so loaded by Android JNI FFI isolate on an emulator.
// No Telegram API credentials or SMS OTP are ever sent to CI.
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Android native TDLib receives authorization state', (tester) async {
    final tdlib = NativeTdTransport();
    final first = tdlib.updates.firstWhere((event) {
      if (event['@type'] != 'updateAuthorizationState') return false;
      final dynamic state = event['authorization_state'];
      return state is Map && state['@type']?.toString().startsWith(
          'authorizationState') == true;
    });
    try {
      await tdlib.start();
      final state = await first.timeout(const Duration(seconds: 45));
      expect((state['authorization_state'] as Map)['@type'].toString(),
          startsWith('authorizationState'));
    } finally {
      await tdlib.stop();
    }
  });
}
