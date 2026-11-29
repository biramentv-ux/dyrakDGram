import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'td_transport.dart';
import 'telegram_controller.dart';
import 'template_extensions.dart';
import 'stars_payment_security_lab.dart';
import 'message_schedule.dart';
import 'sensitive_text_guard.dart';
import 'community_features.dart';
import 'signed_wasm_ui.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const DyrakMobileApp());
}

class DyrakMobileApp extends StatefulWidget {
  const DyrakMobileApp({super.key});

  @override
  State<DyrakMobileApp> createState() => _DyrakMobileAppState();
}

class _DyrakMobileAppState extends State<DyrakMobileApp> {
  late final TelegramController controller;

  @override
  void initState() {
    super.initState();
    controller = TelegramController(NativeTdTransport());
    controller.start();
  }

  @override
  void dispose() {
    controller.shutdown();
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'dyrakDGram',
        debugShowCheckedModeBanner: false,
        theme: ThemeData(
          colorScheme: ColorScheme.fromSeed(
            seedColor: const Color(0xFF5E8AFF),
            brightness: Brightness.dark,
          ),
          useMaterial3: true,
        ),
        home: MobileHome(controller: controller),
      );
}

class MobileHome extends StatefulWidget {
  const MobileHome({super.key, required this.controller});
  final TelegramController controller;

  @override
  State<MobileHome> createState() => _MobileHomeState();
}

class _MobileHomeState extends State<MobileHome> {
  final _apiId = TextEditingController();
  final _apiHash = TextEditingController();
  final _authValue = TextEditingController();
  final _lastName = TextEditingController();
  final _chatSearch = TextEditingController();
  bool _testDc = false;

  @override
  void dispose() {
    _apiId.dispose();
    _apiHash.dispose();
    _authValue.dispose();
    _lastName.dispose();
    _chatSearch.dispose();
    super.dispose();
  }

  Future<void> _showStarsLab() => showDialog<void>(
        context: context,
        builder: (context) => const StarsPaymentLabDialog(),
      );

  void _showError(Object err) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(err.toString())),
    );
  }

  Future<void> _configure() async {
    try {
      await widget.controller.configure(
        apiId: _apiId.text,
        apiHash: _apiHash.text,
        testDc: _testDc,
      );
      _apiHash.clear();
    } catch (err) {
      _showError(err);
    }
  }

  void _submitAuth() {
    try {
      widget.controller.submitAuthorization(
        _authValue.text,
        lastName: _lastName.text,
      );
      _authValue.clear();
      _lastName.clear();
    } catch (err) {
      _showError(err);
    }
  }

  Future<void> _showPlugins() async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => StatefulBuilder(
        builder: (context, refresh) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: ListView(
              shrinkWrap: true,
              children: [
                ListTile(
                  leading: const Icon(Icons.security_outlined),
                  title: const Text('⭐ Stars Payment Security Lab'),
                  subtitle: const Text('Вграден офлайн тест: не извършва реални плащания.'),
                  onTap: () {
                    Navigator.of(sheetContext).pop();
                    _showStarsLab();
                  },
                ),
                ListTile(
                  key: const Key('native-signed-wasm-manager'),
                  leading: const Icon(Icons.verified_user_outlined),
                  title: const Text('🔐 Подписани WASM плъгини (Android / iOS)'),
                  subtitle: const Text('Изолиран Dart isolate, Ed25519 подпис, '
                      'отделно доверие и разрешение, отнемане и ръчен преглед.'),
                  onTap: () {
                    Navigator.of(sheetContext).pop();
                    if (!mounted) return;
                    Navigator.of(this.context).push(MaterialPageRoute<void>(
                      builder: (_) => SignedWasmManagerPage(controller: widget.controller),
                    ));
                  },
                ),
                const ListTile(
                  title: Text('Плъгини: безопасни JSON шаблони'),
                  subtitle: Text('Няма изпълнение на код или автоматично изпращане. '
                      'Останалите исторически плъгини не са интегрирани.'),
                ),
                for (final plugin in widget.controller.templateExtensions.plugins)
                  SwitchListTile(
                    title: Text(plugin.name),
                    subtitle: Text(plugin.id),
                    value: widget.controller.templateExtensions.enabled(plugin.id),
                    onChanged: (enabled) async {
                      try {
                        await widget.controller.setTemplateEnabled(plugin.id, enabled);
                        refresh(() {});
                      } catch (error) {
                        _showError(error);
                      }
                    },
                  ),
                const ListTile(
                  title: Text('📦 exDesktop: .plugin / .elyx / .eaf'),
                  subtitle: Text('Безопасна инспекция и карантина. '
                      'Изпълнение на Python код и Telegram hook-ове е забранено.'),
                ),
                for(final entry in widget.controller.foreignQuarantine.reports)
                  ListTile(
                    title: Text('${entry.name} (.${entry.format})'),
                    subtitle: Text('${entry.id} · SHA256 ${entry.sha256.substring(0,12)}… '
                        '· КАРАНТИНА (не се изпълнява)'),
                    trailing: IconButton(
                      icon: const Icon(Icons.delete_outline),
                      tooltip: 'Премахни пакета от карантината',
                      onPressed: () async {
                        final accepted=await showDialog<bool>(
                          context: context,
                          builder: (dialog) => AlertDialog(
                            title: const Text('Премахване на карантинен пакет'),
                            content: Text('Да изтрия ${entry.name}? Нищо не е изпълнявано.'),
                            actions: [
                              TextButton(onPressed:()=>Navigator.pop(dialog,false),
                                child:const Text('Отказ')),
                              TextButton(onPressed:()=>Navigator.pop(dialog,true),
                                child:const Text('Изтрий')),
                            ],
                          ),
                        );
                        if(accepted!=true||!sheetContext.mounted)return;
                        try {
                          await widget.controller.removeForeignPlugin(entry.sha256);
                          if(sheetContext.mounted)refresh((){});
                        }catch(error){_showError(error);}
                      },
                    ),
                  ),
                ListTile(
                  leading: const Icon(Icons.inventory_2_outlined),
                  title: const Text('Провери .plugin / .elyx / .eaf'),
                  subtitle: const Text('Импорт до 8 MiB, без изпълнение на код'),
                  onTap: () async {
                    try {
                      await widget.controller.importForeignPlugin();
                      if(sheetContext.mounted)refresh((){});
                    }catch(error){_showError(error);}
                  },
                ),
                ListTile(
                  leading: const Icon(Icons.add),
                  title: const Text('Импортирай JSON шаблони'),
                  subtitle: const Text('Системен избор на файл, до 32 KiB'),
                  onTap: () async {
                    try {
                      await widget.controller.importTemplateExtension();
                      if (sheetContext.mounted) refresh(() {});
                    } catch (error) {
                      _showError(error);
                    }
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
        animation: widget.controller,
        builder: (context, _) {
          final state = widget.controller.authorizationState;
          return Scaffold(
            appBar: AppBar(
              title: const Text('✦ dyrakDGram'),
              actions: [
                IconButton(
                  tooltip: 'Stars Payment Security Lab (офлайн)',
                  icon: const Icon(Icons.stars_outlined),
                  onPressed: _showStarsLab,
                ),
                if (state == 'authorizationStateReady')
                  IconButton(
                    tooltip: 'Плъгини',
                    icon: const Icon(Icons.extension_outlined),
                    onPressed: _showPlugins,
                  ),
                if (state == 'authorizationStateReady')
                  IconButton(
                    tooltip: 'Запазени съобщения',
                    icon: const Icon(Icons.bookmark_outline),
                    onPressed: widget.controller.openSavedMessages,
                  ),
                  IconButton(
                    tooltip: 'Изход от Telegram',
                    icon: const Icon(Icons.logout),
                    onPressed: widget.controller.logOut,
                  ),
              ],
            ),
            body: SafeArea(
              child: Column(
                children: [
                  if (widget.controller.error != null)
                    MaterialBanner(
                      content: Text(widget.controller.error!),
                      actions: [
                        TextButton(
                          onPressed: widget.controller.clearError,
                          child: const Text('Затвори'),
                        )
                      ],
                    ),
                  if (state == 'authorizationStateReady')
                    Text(widget.controller.connectionState,
                        style: const TextStyle(fontSize: 11)),
                  Expanded(child: _contentForState(state)),
                ],
              ),
            ),
          );
        },
      );

  Widget _contentForState(String state) {
    if (state == 'authorizationStateReady') return _chatList();
    if (state == 'authorizationStateWaitTdlibParameters') return _apiSetup();
    if (state == 'starting') {
      return const Center(child: CircularProgressIndicator());
    }
    if (state == 'nativeUnavailable') {
      return const Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Text(
            'Няма заредена официална TDLib библиотека. '
            'Виж mobile/README.md за свързване на Android/iOS.',
            textAlign: TextAlign.center,
          ),
        ),
      );
    }
    final fields = <String, (String, bool)>{
      'authorizationStateWaitPhoneNumber': ('Телефон с международен код', false),
      'authorizationStateWaitCode': ('Telegram код', false),
      'authorizationStateWaitPassword': ('Парола за двустепенна защита', true),
      'authorizationStateWaitEmailAddress': ('Имейл адрес', false),
      'authorizationStateWaitEmailCode': ('Код от имейл', false),
      'authorizationStateWaitRegistration': ('Собствено име', false),
    };
    if (!fields.containsKey(state)) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            state == 'authorizationStateWaitPremiumPurchase'
                ? 'Telegram изисква официален Premium абонамент за този вход.'
                : 'Състояние на Telegram: $state',
            textAlign: TextAlign.center,
          ),
        ),
      );
    }
    final field = fields[state]!;
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        const Text('Вход в Telegram', style: TextStyle(fontSize: 24)),
        const SizedBox(height: 24),
        TextField(
          controller: _authValue,
          obscureText: field.$2,
          autofillHints: field.$2 ? null : const [],
          decoration: InputDecoration(
            labelText: field.$1,
            border: const OutlineInputBorder(),
          ),
          onSubmitted: (_) => _submitAuth(),
        ),
        if (state == 'authorizationStateWaitRegistration') ...[
          const SizedBox(height: 12),
          TextField(
            controller: _lastName,
            decoration: const InputDecoration(
              labelText: 'Фамилия',
              border: OutlineInputBorder(),
            ),
          ),
        ],
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _submitAuth,
          child: const Text('Продължи'),
        ),
      ],
    );
  }

  Widget _apiSetup() => ListView(
        padding: const EdgeInsets.all(24),
        children: [
          const Text('Свържи Telegram', style: TextStyle(fontSize: 26)),
          const SizedBox(height: 8),
          const Text(
            'Въведи личните си API ID и API hash от my.telegram.org. '
            'Ключът за локалната база се пази в Android Keystore '
            'или iOS Keychain. Няма демонстрационни разговори.',
          ),
          const SizedBox(height: 24),
          TextField(
            controller: _apiId,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(
              labelText: 'Telegram API ID',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _apiHash,
            obscureText: true,
            decoration: const InputDecoration(
              labelText: 'Telegram API hash (32 символа)',
              border: OutlineInputBorder(),
            ),
          ),
          SwitchListTile(
            title: const Text('Telegram тестови сървъри'),
            subtitle: const Text('Отделно криптирано хранилище'),
            value: _testDc,
            onChanged: (value) => setState(() => _testDc = value),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: _configure,
            child: const Text('Свържи'),
          ),
        ],
      );

  Widget _chatList() {
    final query = _chatSearch.text.trim().toLowerCase();
    final chats = widget.controller.orderedChats.where((chat) =>
        CommunityFeatures.visibleChat(
          chat['unread_count'], widget.controller.unreadOnly) &&
        (chat['title']?.toString() ?? '').toLowerCase().contains(query)).toList();
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: TextField(
            controller: _chatSearch,
            onChanged: (_) => setState(() {}),
            decoration: const InputDecoration(
              prefixIcon: Icon(Icons.search),
              labelText: 'Търси в заредените разговори',
              border: OutlineInputBorder(),
            ),
          ),
        ),
        ExpansionTile(
          key: const Key('community-settings'),
          title: const Text('⚙️ Настройки AyuGram / exDesktop'),
          subtitle: const Text('Локална поверителност и филтри. '
              'Не представляват пълен Telegram Ghost Mode.'),
          children: [
            SwitchListTile(
              key: const Key('streamer-mode-toggle'),
              title: const Text('🕶️ Скрий имената и съобщенията'),
              subtitle: const Text('Само маскиране в приложението. '
                  'Не блокира заснемането на екрана от ОС.'),
              value: widget.controller.streamerMask,
              onChanged: widget.controller.setStreamerMask,
            ),
            SwitchListTile(
              key: const Key('unread-only-toggle'),
              title: const Text('Само непрочетени'),
              value: widget.controller.unreadOnly,
              onChanged: widget.controller.setUnreadOnly,
            ),
            SwitchListTile(
              key: const Key('suppress-typing-toggle'),
              title: const Text('Не изпращай „пише…“'),
              subtitle: const Text('Изключва заявките sendChatAction от този '
                  'клиент. Не скрива онлайн присъствие.'),
              value: widget.controller.suppressTyping,
              onChanged: widget.controller.setSuppressTyping,
            ),
            SwitchListTile(
              key: const Key('warn-secrets-toggle'),
              title: const Text('🛡️ Предупреждение за пароли и API ключове'),
              subtitle: const Text('Само локална проверка на черновата. '
                  'Не гарантира откриване на всички тайни.'),
              value: widget.controller.warnSecrets,
              onChanged: widget.controller.setWarnSecrets,
            ),
            SwitchListTile(
              key: const Key('confirm-send-toggle'),
              title: const Text('Питай преди изпращане'),
              value: widget.controller.confirmBeforeSend,
              onChanged: widget.controller.setConfirmBeforeSend,
            ),
          ],
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () async => widget.controller.loadChats(),
            child: ListView.builder(
              physics: const AlwaysScrollableScrollPhysics(),
              itemCount: chats.length,
              itemBuilder: (context, index) {
                final chat = chats[index];
                final id = chat['id'].toString();
                final last = chat['last_message'];
                final preview = last is Map
                    ? TelegramController.preview(Map<String, dynamic>.from(last))
                    : '';
                return ListTile(
                  key: ValueKey('chat-$id'),
                  leading: const CircleAvatar(child: Icon(Icons.forum_outlined)),
                  title: Text(CommunityFeatures.visibleTitle(
                      chat['title']?.toString() ?? id,
                      widget.controller.streamerMask)),
                  subtitle: Text(CommunityFeatures.visibleMessage(
                      preview, widget.controller.streamerMask), maxLines: 1,
                      overflow: TextOverflow.ellipsis),
                  trailing: (chat['unread_count'] is num &&
                          (chat['unread_count'] as num) > 0)
                      ? Badge(label: Text(chat['unread_count'].toString()))
                      : null,
                  onTap: () {
                    widget.controller.selectChat(id);
                    Navigator.of(context).push(MaterialPageRoute<void>(
                      builder: (_) => ChatScreen(
                        controller: widget.controller,
                        chatId: id,
                      ),
                    ));
                  },
                );
              },
            ),
          ),
        ),
      ],
    );
  }
}

class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key, required this.controller, required this.chatId});
  final TelegramController controller;
  final String chatId;

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final _composer = TextEditingController();
  Timer? _typingStop;
  bool _typingStarted = false;

  void _typingChanged(String text) {
    if (text.isNotEmpty && !_typingStarted) {
      widget.controller.setTyping(true);
      _typingStarted = true;
    }
    _typingStop?.cancel();
    _typingStop = Timer(const Duration(seconds: 4), () {
      if (_typingStarted) widget.controller.setTyping(false);
      _typingStarted = false;
    });
    if (text.isEmpty && _typingStarted) {
      widget.controller.setTyping(false);
      _typingStop?.cancel();
      _typingStarted = false;
    }
  }

  @override
  void dispose() {
    widget.controller.signedWasm.cancelActive('Chat screen closed');
    _typingStop?.cancel();
    if (_typingStarted) widget.controller.setTyping(false);
    _composer.dispose();
    super.dispose();
  }

  Future<bool> _confirmSensitiveDraft() async {
    if (!widget.controller.warnSecrets ||
        !SensitiveTextGuard.flagged(_composer.text)) {
      return true;
    }
    final approved = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: const Text('Възможна поверителна информация'),
        content: const Text('Съобщението може да съдържа парола или API ключ. '
            'Проверете получателя. Все пак да изпратите?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialog, false),
              child: const Text('Не изпращай')),
          TextButton(onPressed: () => Navigator.pop(dialog, true),
              child: const Text('Продължи')),
        ],
      ),
    );
    return mounted && approved == true;
  }

  Future<void> _send() async {
    if (_composer.text.trim().isEmpty) return;
    if (!await _confirmSensitiveDraft()) return;
    if (!mounted) return;
    if (widget.controller.confirmBeforeSend) {
      final approved = await showDialog<bool>(
        context: context,
        builder: (dialog) => AlertDialog(
          title: const Text('Изпращане на съобщение'),
          content: const Text('Да изпратя това съобщение в Telegram?'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialog, false),
                child: const Text('Откажи')),
            TextButton(onPressed: () => Navigator.pop(dialog, true),
                child: const Text('Изпрати')),
          ],
        ),
      );
      if (!mounted || approved != true) return;
    }
    try {
      widget.controller.sendText(_composer.text,
          replyToMessageId: widget.controller.pendingReplyMessageId);
      widget.controller.clearReply();
      _composer.clear();
      _typingChanged('');
    } catch (err) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(err.toString())),
        );
      }
    }
  }

  // Native date/time selectors; Telegram schedules on its own servers.
  // Requires another explicit confirmation, no background automation.
  Future<void> _scheduleText() async {
    if (_composer.text.trim().isEmpty) return;
    if (!await _confirmSensitiveDraft()) return;
    if (!mounted) return;
    final now = DateTime.now();
    final day = await showDatePicker(
      context: context,
      initialDate: now.add(const Duration(days: 1)),
      firstDate: now,
      lastDate: now.add(const Duration(days: 367)),
    );
    if (!mounted || day == null) return;
    final clock = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(now.add(const Duration(hours: 1))),
    );
    if (!mounted || clock == null) return;
    final chosen=DateTime(day.year,day.month,day.day,clock.hour,clock.minute);
    try {
      MessageSchedule.options(chosen); // fail closed before asking for consent
      final approved = await showDialog<bool>(
        context: context,
        builder: (dialog) => AlertDialog(
          title: const Text('Планирано изпращане'),
          content: Text('Telegram ще изпрати това съобщение на '
              '${chosen.day}.${chosen.month}.${chosen.year} '
              '${clock.format(context)}. Да продължа?'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialog, false),
                child: const Text('Отказ')),
            TextButton(onPressed: () => Navigator.pop(dialog, true),
                child: const Text('Планирай')),
          ],
        ),
      );
      if (!mounted || approved != true) return;
      widget.controller.sendText(_composer.text,
        scheduledAt: chosen,
        replyToMessageId: widget.controller.pendingReplyMessageId);
      widget.controller.clearReply();
      _composer.clear();
      _typingChanged('');
      setState(() {});
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Планирането не е изпълнено: $error')),
        );
      }
    }
  }

  Future<void> _runSignedWasm() async {
    if (!widget.controller.signedWasmReady ||
        widget.controller.activeChatId != widget.chatId) {
      return;
    }
    final source=_composer.text;
    if(source.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Напиши чернова преди изпълнение на WASM.')));
      return;
    }
    final result=await showModalBottomSheet<String>(
      context:context,
      isScrollControlled:true,
      builder:(_)=>SignedWasmRunSheet(
        controller:widget.controller, chatId:widget.chatId,source:source),
    );
    // Prevent inserting text from a previous conversation or changed draft.
    if(!mounted||result==null ||
        widget.controller.authorizationState!='authorizationStateReady' ||
        widget.controller.activeChatId!=widget.chatId ||
        _composer.text!=source) {
      return;
    }
    setState(()=>_composer.text=result);
  }

  Future<void> _insertTemplate() async {
    final templates = widget.controller.templateExtensions.enabledTemplates;
    if (templates.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Няма активни JSON шаблони.')),
      );
      return;
    }
    final entry = await showModalBottomSheet<TemplateEntry>(
      context: context,
      builder: (dialog) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            for (final item in templates)
              ListTile(
                title: Text(item.label),
                subtitle: Text(item.pluginName),
                onTap: () => Navigator.pop(dialog, item),
              ),
          ],
        ),
      ),
    );
    if (!mounted || entry == null) return;
    // Plain text in composer only: explicitly press Send to deliver.
    setState(() => _composer.text = entry.text);
  }

  Future<void> _messageActions(Map<String, dynamic> message) async {
    final id = message['id']?.toString();
    if (id == null) return;
    final action = await showModalBottomSheet<String>(
      context: context,
      builder: (context) => SafeArea(
        child: Wrap(children: [
          ListTile(
            title: const Text('Отговори'),
            onTap: () => Navigator.pop(context, 'reply'),
          ),
          ListTile(
            title: const Text('👍 Реакция'),
            onTap: () => Navigator.pop(context, 'react'),
          ),
          ListTile(
            title: const Text('Препрати'),
            onTap: () => Navigator.pop(context, 'forward'),
          ),
          if (message['is_outgoing'] == true)
            ListTile(
              title: const Text('Редактирай'),
              onTap: () => Navigator.pop(context, 'edit'),
            ),
          if (TelegramController.fileIdForMessage(message) != null)
            ListTile(
              title: const Text('Изтегли файла'),
              onTap: () => Navigator.pop(context, 'download'),
            ),
          ListTile(
            title: const Text('Изтрий'),
            onTap: () => Navigator.pop(context, 'delete'),
          ),
        ]),
      ),
    );
    if (!mounted) return;
    try {
      switch (action) {
        case 'download':
          final fileId = TelegramController.fileIdForMessage(message);
          if (fileId != null) widget.controller.downloadFile(fileId);
        case 'reply':
          widget.controller.reply(id);
        case 'react':
          widget.controller.addReaction(id, '👍');
        case 'delete':
          widget.controller.deleteMessage(id);
        case 'edit':
          _composer.text = TelegramController.preview(message);
          final edited = await showDialog<bool>(
            context: context,
            builder: (dialog) => AlertDialog(
              title: const Text('Редакция'),
              content: TextField(controller: _composer),
              actions: [
                TextButton(onPressed: () => Navigator.pop(dialog, false),
                    child: const Text('Отказ')),
                TextButton(onPressed: () => Navigator.pop(dialog, true),
                    child: const Text('Запази')),
              ],
            ),
          );
          if (edited == true) {
            widget.controller.editText(id, _composer.text);
            _composer.clear();
          }
        case 'forward':
          final target = await showDialog<String>(
            context: context,
            builder: (dialog) => SimpleDialog(
              title: const Text('Препрати към'),
              children: [
                for (final chat in widget.controller.orderedChats)
                  SimpleDialogOption(
                    onPressed: () => Navigator.pop(dialog, chat['id'].toString()),
                    child: Text(chat['title']?.toString() ?? 'Разговор'),
                  ),
              ],
            ),
          );
          if (target != null) widget.controller.forwardMessage(id, target);
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(error.toString())),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
        animation: widget.controller,
        builder: (context, _) {
          final chat = widget.controller.chats[widget.chatId];
          final items = widget.controller.messages[widget.chatId] ?? [];
          return Scaffold(
            appBar: AppBar(title: Text(CommunityFeatures.visibleTitle(
                chat?['title']?.toString() ?? 'Разговор',
                widget.controller.streamerMask))),
            body: SafeArea(
              child: Column(
                children: [
                  if (widget.controller.typing[widget.chatId] == true)
                    const Text('Пише…'),
                  TextButton(
                    onPressed: widget.controller.loadOlder,
                    child: const Text('Зареди по-стари съобщения'),
                  ),
                  Expanded(
                    child: ListView.builder(
                      reverse: true,
                      itemCount: items.length,
                      itemBuilder: (context, index) {
                        final message = items[items.length - index - 1];
                        return GestureDetector(
                          onLongPress: widget.controller.streamerMask
                              ? null : () => _messageActions(message),
                          child: Align(
                          alignment: message['is_outgoing'] == true
                              ? Alignment.centerRight
                              : Alignment.centerLeft,
                          child: Card(
                            margin: const EdgeInsets.symmetric(
                                horizontal: 12, vertical: 3),
                            child: Padding(
                              padding: const EdgeInsets.all(12),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(CommunityFeatures.visibleMessage(
                                    TelegramController.preview(message),
                                    widget.controller.streamerMask)),
                                  if (TelegramController.fileIdForMessage(message)
                                      case final int fileId)
                                    if (widget.controller.completedFiles
                                        .containsKey(fileId))
                                      const Text('✓ Файлът е изтеглен'),
                                ],
                              ),
                            ),
                          ),
                          ),
                        );
                      },
                    ),
                  ),
                  if (widget.controller.pendingReplyMessageId != null)
                    ListTile(
                      title: const Text('Отговор на съобщение'),
                      trailing: IconButton(
                        icon: const Icon(Icons.close),
                        onPressed: widget.controller.clearReply,
                      ),
                    ),
                  Padding(
                    padding: const EdgeInsets.all(12),
                    child: Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _composer,
                            onChanged: (value) {
                              _typingChanged(value);
                              setState(() {});
                            },
                            obscureText: widget.controller.streamerMask,
                            enableSuggestions: !widget.controller.streamerMask,
                            autocorrect: !widget.controller.streamerMask,
                            maxLength: 4096,
                            maxLines: widget.controller.streamerMask ? 1 : 3,
                            minLines: 1,
                            decoration: InputDecoration(
                              hintText: 'Съобщение',
                              counterText: '${CommunityFeatures.characterCount(_composer.text)}/4096',
                              border: const OutlineInputBorder(),
                            ),
                            onSubmitted: (_) => _send(),
                          ),
                        ),
                        IconButton(
                          key: const Key('run-native-signed-wasm'),
                          tooltip: 'Изпълни подписан WASM върху черновата',
                          icon: const Icon(Icons.extension_outlined),
                          onPressed: _runSignedWasm,
                        ),
                        IconButton(
                          tooltip: 'Вмъкни шаблон',
                          icon: const Icon(Icons.text_snippet_outlined),
                          onPressed: _insertTemplate,
                        ),
                        IconButton(
                          key: const Key('schedule-message'),
                          tooltip: 'Планирай съобщение чрез Telegram',
                          icon: const Icon(Icons.schedule_send_outlined),
                          onPressed: _scheduleText,
                        ),
                        IconButton(
                          tooltip: 'Изпрати',
                          icon: const Icon(Icons.send),
                          onPressed: _send,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      );
}
