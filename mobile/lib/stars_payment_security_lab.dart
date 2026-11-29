// First-party local Stars payment SECURITY LAB. No TDLib, network, or
// Telegram Bot API imports. Never grants a real Stars entitlement.
import 'package:material_ui/material_ui.dart';

import 'app_i18n.dart';

class StarsPaymentSecurityLab {
  static const id = 'stars-payment-security-lab';
  static const orderId = 'lab-order-001';
  static const invoicePayload = 'lab-fixture-order-001';
  static const currency = 'XTR';
  static const totalAmount = 30;

  bool _checkoutStarted = false;
  bool _cancelled = false;
  bool _fulfilledInSimulation = false;
  int _deliveries = 0;
  final List<String> _log = <String>[];

  bool get simulatedContentUnlocked => _fulfilledInSimulation;
  int get simulatedDeliveries => _deliveries;
  List<String> get log => List<String>.unmodifiable(_log);
  bool get offlineOnly => true;

  void reset() {
    _checkoutStarted = false;
    _cancelled = false;
    _fulfilledInSimulation = false;
    _deliveries = 0;
    _log.clear();
  }

  void dispatch(String event) {
    switch (event) {
      case 'checkout':
        if (!_checkoutStarted && !_cancelled && !_fulfilledInSimulation) {
          _checkoutStarted = true;
          _log.add('pre_checkout_query: приета предварителна проверка. '
              'Нищо не е платено.');
        } else {
          _log.add('Повторна предварителна заявка е игнорирана.');
        }
      case 'client_result':
        _log.add('Локалният интерфейс може да показва успех, '
            'но това не е сървърно потвърждение на плащане.');
      case 'cancelled':
        if (_checkoutStarted && !_fulfilledInSimulation) {
          _cancelled = true;
        }
        _log.add('Плащането е отказано; няма предоставено съдържание.');
      case 'wrong_amount':
        _log.add('Тестова разписка с грешна сума: отказана.');
      case 'wrong_payload':
        _log.add('Тестова разписка с чужда поръчка: отказана.');
      case 'receipt':
        if (_checkoutStarted && !_cancelled && !_fulfilledInSimulation) {
          // Static synthetic receipt only; a real merchant must validate its
          // own Telegram successful_payment update on its own backend.
          const receiptPayload = invoicePayload;
          const receiptCurrency = currency;
          const receiptAmount = totalAmount;
          if (receiptPayload == invoicePayload &&
              receiptCurrency == 'XTR' &&
              receiptAmount == totalAmount) {
            _fulfilledInSimulation = true;
            _deliveries++;
            _log.add('САМО СИМУЛАЦИЯ: фиктивната поръчка е изпълнена веднъж.');
          }
        } else {
          _log.add('Разписка без контекст, след отказ или повторена: игнорирана.');
        }
      case 'duplicate':
        _log.add('Повторен резултат: никаква допълнителна доставка.');
      default:
        throw ArgumentError.value(event, 'event', 'Непознат тестов сценарий');
    }
  }
}

class StarsPaymentLabDialog extends StatefulWidget {
  const StarsPaymentLabDialog({super.key});

  @override
  State<StarsPaymentLabDialog> createState() => _StarsPaymentLabDialogState();
}

class _StarsPaymentLabDialogState extends State<StarsPaymentLabDialog> {
  final StarsPaymentSecurityLab lab = StarsPaymentSecurityLab();

  Widget _scenario(String event, String title) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 3, vertical: 3),
        child: OutlinedButton(
          onPressed: () => setState(() => lab.dispatch(event)),
          child: I18nText(title),
        ),
      );

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const I18nText('⭐ Stars Payment Security Lab'),
        content: SizedBox(
          width: 560,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                const I18nText('САМО ЛОКАЛНА СИМУЛАЦИЯ. '
                    'Не изпраща заявки към Telegram и не отключва чуждо съдържание.',
                    style: TextStyle(fontWeight: FontWeight.bold)),
                const SizedBox(height: 8),
                const I18nText('Тестова поръчка: lab-order-001, 30 фиктивни Stars (XTR)'),
                const SizedBox(height: 8),
                Wrap(
                  children: [
                    _scenario('checkout', '1. pre_checkout_query'),
                    _scenario('client_result', '2. Локален резултат'),
                    _scenario('receipt', '3. successful_payment (тест)'),
                    _scenario('wrong_amount', 'Грешна сума'),
                    _scenario('wrong_payload', 'Грешна поръчка'),
                    _scenario('cancelled', 'Отказ'),
                    _scenario('duplicate', 'Повторение'),
                  ],
                ),
                const SizedBox(height: 12),
                I18nText(
                  lab.simulatedContentUnlocked
                      ? 'САМО ТЕСТ: фиктивното съдържание е отключено.'
                      : 'САМО ТЕСТ: съдържанието остава заключено.',
                  key: const Key('stars-lab-status'),
                ),
                I18nText(AppLanguage.t('Тестови доставки: {count}',
                      {'count': lab.simulatedDeliveries}),
                    key: const Key('stars-lab-deliveries')),
                ...lab.log.map((item) => I18nText(item)),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => setState(lab.reset),
            child: const I18nText('Нулирай'),
          ),
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const I18nText('Затвори'),
          ),
        ],
      );
}
