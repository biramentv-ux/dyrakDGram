import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_localizations/flutter_localizations.dart' as flutter_l10n;

import 'app_i18n.dart';

import 'td_transport.dart';
import 'telegram_controller.dart';
import 'template_extensions.dart';
import 'stars_payment_security_lab.dart';
import 'message_schedule.dart';
import 'sensitive_text_guard.dart';
import 'community_features.dart';
import 'builtin_plugins.dart';
import 'builtin_plugins_sheet.dart';
import 'ten_pack_sheet.dart';
import 'stage4_sheet.dart';
import 'full_catalog_sheet.dart';
import 'signed_wasm_ui.dart';
import 'spotify_links.dart';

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
    AppLanguage.restore();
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
  Widget build(BuildContext context) => ValueListenableBuilder<int>(
        valueListenable: controller.tenPackThemeEpoch,
        builder: (context, themeEpoch, _) => ValueListenableBuilder<String>(
        valueListenable: AppLanguage.current,
        builder: (context, language, child) => MaterialApp(
          locale: Locale(language),
          supportedLocales: const [Locale('bg'), Locale('en'), Locale('ru')],
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            flutter_l10n.GlobalWidgetsLocalizations.delegate,
            // ignore: deprecated_member_use
            flutter_l10n.GlobalCupertinoLocalizations.delegate,
          ],
        title: 'dyrakDGram',
        debugShowCheckedModeBanner: false,
        theme: ThemeData(
          colorScheme: ColorScheme.fromSeed(
            seedColor: controller.tenPack.enabled('legacy-018')
              ? switch(controller.tenPack.accent){
                  'violet'=>const Color(0xFF9267CB),
                  'green'=>const Color(0xFF269675),
                  _=>const Color(0xFF5E8AFF)
                } : const Color(0xFF5E8AFF),
            brightness: controller.tenPack.enabled('legacy-017') &&
              controller.tenPack.theme=='light' ? Brightness.light : Brightness.dark,
          ),
          useMaterial3: true,
          splashFactory: controller.tenPack.enabled('legacy-020') &&
             controller.tenPack.economy ? NoSplash.splashFactory : null,
        ),
        builder: (context,child) {
          final data=MediaQuery.of(context);
          return MediaQuery(data:data.copyWith(disableAnimations:
            controller.tenPack.enabled('legacy-020')&&controller.tenPack.economy),
            child:child??const SizedBox.shrink());
        },
        home: MobileHome(controller: controller),
        ),
      ),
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
  final _globalQuery = TextEditingController();
  final _publicName = TextEditingController();
  final _ghostPassphrase = TextEditingController();
  bool _testDc = false;
  late String _lastAuthorizationState;

  @override
  void initState() {
    super.initState();
    _lastAuthorizationState = widget.controller.authorizationState;
    widget.controller.addListener(_clearAuthInputOnTransition);
    widget.controller.addListener(_openPendingPublic);
  }

  void _openPendingPublic() {
    final id = widget.controller.takePendingPublicChat();
    if (id == null || !mounted) return;
    Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => ChatScreen(controller: widget.controller, chatId: id),
    ));
  }

  void _openPublic() {
    try {
      widget.controller.openPublicUsername(_publicName.text);
    } catch (error) {
      _showError(error);
    }
  }

  void _clearAuthInputOnTransition() {
    final next = widget.controller.authorizationState;
    if (next == _lastAuthorizationState) return;
    _lastAuthorizationState = next;
    // The one-time code must never outlive the current authorization state.
    _authValue.clear();
    _lastName.clear();
  }

  @override
  void dispose() {
    widget.controller.removeListener(_clearAuthInputOnTransition);
    widget.controller.removeListener(_openPendingPublic);
    _apiId.dispose();
    _apiHash.dispose();
    _authValue.dispose();
    _lastName.dispose();
    _chatSearch.dispose();
    _globalQuery.dispose();
    _publicName.dispose();
    _ghostPassphrase.dispose();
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
                  title: const I18nText('⭐ Stars Payment Security Lab'),
                  subtitle: const I18nText('Вграден офлайн тест: не извършва реални плащания.'),
                  onTap: () {
                    Navigator.of(sheetContext).pop();
                    _showStarsLab();
                  },
                ),
                ListTile(
                  key: const Key('native-signed-wasm-manager'),
                  leading: const Icon(Icons.verified_user_outlined),
                  title: const I18nText('🔐 Подписани WASM плъгини (Android / iOS)'),
                  subtitle: const I18nText('Изолиран Dart isolate, Ed25519 подпис, '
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
                  title: I18nText('Плъгини: безопасни JSON шаблони'),
                  subtitle: I18nText('Няма изпълнение на код или автоматично изпращане. '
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
                  title: I18nText('📦 exDesktop: .plugin / .elyx / .eaf'),
                  subtitle: I18nText('Безопасна инспекция и карантина. '
                      'Изпълнение на Python код и Telegram hook-ове е забранено.'),
                ),
                for(final entry in widget.controller.foreignQuarantine.reports)
                  ListTile(
                    title: I18nText('${entry.name} (.${entry.format})'),
                    subtitle: Text('${entry.id} · SHA256 ${entry.sha256.substring(0,12)}… · ${AppLanguage.t('КАРАНТИНА (не се изпълнява)')}'),
                    trailing: IconButton(
                      icon: const Icon(Icons.delete_outline),
                      tooltip: AppLanguage.t('Премахни пакета от карантината'),
                      onPressed: () async {
                        final accepted=await showDialog<bool>(
                          context: context,
                          builder: (dialog) => AlertDialog(
                            title: const I18nText('Премахване на карантинен пакет'),
                            content: Text(AppLanguage.t('Да изтрия {name}? Нищо не е изпълнявано.',
                              {'name':entry.name})),
                            actions: [
                              TextButton(onPressed:()=>Navigator.pop(dialog,false),
                                child:const I18nText('Отказ')),
                              TextButton(onPressed:()=>Navigator.pop(dialog,true),
                                child:const I18nText('Изтрий')),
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
                  title: const I18nText('Провери .plugin / .elyx / .eaf'),
                  subtitle: const I18nText('Импорт до 8 MiB, без изпълнение на код'),
                  onTap: () async {
                    try {
                      await widget.controller.importForeignPlugin();
                      if(sheetContext.mounted)refresh((){});
                    }catch(error){_showError(error);}
                  },
                ),
                ListTile(
                  leading: const Icon(Icons.add),
                  title: const I18nText('Импортирай JSON шаблони'),
                  subtitle: const I18nText('Системен избор на файл, до 32 KiB'),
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
              title: const I18nText('✦ dyrakDGram'),
              actions: [
                PopupMenuButton<String>(
                  key: const Key('language-picker-mobile'),
                  tooltip: AppLanguage.t('Избор на език'),
                  icon: const Icon(Icons.language),
                  initialValue: AppLanguage.code,
                  onSelected: AppLanguage.choose,
                  itemBuilder: (context) => const [
                    PopupMenuItem(value: 'bg', child: I18nText('Български')),
                    PopupMenuItem(value: 'en', child: I18nText('English')),
                    PopupMenuItem(value: 'ru', child: I18nText('Русский')),
                  ],
                ),
                IconButton(
                  tooltip: AppLanguage.t('Stars Payment Security Lab (офлайн)'),
                  icon: const Icon(Icons.stars_outlined),
                  onPressed: _showStarsLab,
                ),
                if (state == 'authorizationStateReady')
                  IconButton(
                    tooltip: AppLanguage.t('Плъгини'),
                    icon: const Icon(Icons.extension_outlined),
                    onPressed: _showPlugins,
                  ),
                if (state == 'authorizationStateReady')
                  IconButton(
                    tooltip: AppLanguage.t('Запазени съобщения'),
                    icon: const Icon(Icons.bookmark_outline),
                    onPressed: widget.controller.openSavedMessages,
                  ),
                  IconButton(
                    tooltip: AppLanguage.t('Изход от Telegram'),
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
                          child: const I18nText('Затвори'),
                        )
                      ],
                    ),
                  if (state == 'authorizationStateReady')
                    I18nText(const {
                      'connectionStateReady': 'Свързан',
                      'connectionStateConnecting': 'Свързване към Telegram…',
                      'connectionStateConnectingToProxy': 'Свързване чрез прокси…',
                      'connectionStateWaitingForNetwork': 'Чакане на интернет…',
                      'connectionStateUpdating': 'Синхронизиране…',
                    }[widget.controller.connectionState] ?? widget.controller.connectionState,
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
          child: I18nText(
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
        const I18nText('Вход в Telegram', style: TextStyle(fontSize: 24)),
        const SizedBox(height: 24),
        if (state == 'authorizationStateWaitPhoneNumber') ...[
          const I18nText(
            'Въведи номер с международен код. Telegram определя дали кодът ще пристигне чрез SMS или друг метод.',
          ),
          const SizedBox(height: 14),
        ],
        if (state == 'authorizationStateWaitCode') ...[
          Text(widget.controller.codeDeliveryChannel == null
            ? AppLanguage.t('Въведи кода за вход, изпратен от Telegram.')
            : AppLanguage.t('Telegram изпрати код чрез {channel}.', {
                'channel': AppLanguage.t(widget.controller.codeDeliveryChannel!)
              })),
          const SizedBox(height: 10),
        ],
        TextField(
          controller: _authValue,
          obscureText: field.$2,
          keyboardType: state == 'authorizationStateWaitPhoneNumber'
              ? TextInputType.phone
              : state == 'authorizationStateWaitCode' &&
                      widget.controller.codeIsNumeric
                  ? TextInputType.number
                  : TextInputType.text,
          autofillHints: state == 'authorizationStateWaitCode'
              ? const [AutofillHints.oneTimeCode]
              : field.$2 ? null : const [],
          decoration: InputDecoration(
            labelText: AppLanguage.t(field.$1),
            border: const OutlineInputBorder(),
          ),
          onSubmitted: (_) => _submitAuth(),
        ),
        if (state == 'authorizationStateWaitRegistration') ...[
          const SizedBox(height: 12),
          TextField(
            controller: _lastName,
            decoration: InputDecoration(
              labelText: AppLanguage.t('Фамилия'),
              border: OutlineInputBorder(),
            ),
          ),
        ],
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _submitAuth,
          child: const I18nText('Продължи'),
        ),
        if (state == 'authorizationStateWaitCode') ...[
          const SizedBox(height: 12),
          Text(widget.controller.nextCodeDeliveryChannel == null
              ? AppLanguage.t('Telegram не е разрешил повторно изпращане на код.')
              : AppLanguage.t('Следващ възможен метод: {channel}.', {
                  'channel': AppLanguage.t(widget.controller.nextCodeDeliveryChannel!)
                })),
          const SizedBox(height: 6),
          FilledButton.tonal(
            onPressed: widget.controller.canResendAuthenticationCode
                ? () {
                    try {
                      widget.controller.resendAuthenticationCode();
                    } catch (err) {
                      _showError(err);
                    }
                  }
                : null,
            child: Text(widget.controller.codeResendSeconds > 0 &&
                        widget.controller.nextCodeDeliveryChannel != null
              ? AppLanguage.t('Повторно изпращане след {seconds} сек.', {
                  'seconds': widget.controller.codeResendSeconds
                })
              : AppLanguage.t('Изпрати код отново')),
          ),
          const SizedBox(height: 8),
          const I18nText(
            'Telegram определя дали кодът пристига чрез SMS, в приложението или по друг метод. SMS не може да бъде гарантиран.',
            style: TextStyle(fontSize: 12),
          ),
        ],
      ],
    );
  }

  Widget _apiSetup() => ListView(
        padding: const EdgeInsets.all(24),
        children: [
          const I18nText('Свържи Telegram', style: TextStyle(fontSize: 26)),
          const SizedBox(height: 8),
          const I18nText(
            'Въведи личните си API ID и API hash от my.telegram.org. '
            'Ключът за локалната база се пази в Android Keystore '
            'или iOS Keychain. Няма демонстрационни разговори.',
          ),
          const SizedBox(height: 24),
          TextField(
            controller: _apiId,
            keyboardType: TextInputType.number,
            decoration: InputDecoration(
              labelText: AppLanguage.t('Telegram API ID'),
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _apiHash,
            obscureText: true,
            decoration: InputDecoration(
              labelText: AppLanguage.t('Telegram API hash (32 символа)'),
              border: OutlineInputBorder(),
            ),
          ),
          SwitchListTile(
            title: const I18nText('Telegram тестови сървъри'),
            subtitle: const I18nText('Отделно криптирано хранилище'),
            value: _testDc,
            onChanged: (value) => setState(() => _testDc = value),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: _configure,
            child: const I18nText('Свържи'),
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
            decoration: InputDecoration(
              prefixIcon: Icon(Icons.search),
              labelText: AppLanguage.t('Търси в заредените разговори'),
              border: OutlineInputBorder(),
            ),
          ),
        ),
        ExpansionTile(
          key: const Key('global-message-search-mobile'),
          title: const I18nText('🔎 Търси съобщения във всички чатове'),
          subtitle: const I18nText('Общото търсене изключва тайните беседи.'),
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal:12,vertical:4),
              child: TextField(
                key: const Key('global-search-query-mobile'),
                controller: _globalQuery,
                maxLength:200,
                decoration: InputDecoration(
                  labelText: AppLanguage.t('Търси в Telegram…'),
                  border: const OutlineInputBorder(),
                ),
                onSubmitted: (_) {
                  try { widget.controller.searchAllMessages(_globalQuery.text); }
                  catch (err) { _showError(err); }
                },
              ),
            ),
            FilledButton(
              key: const Key('global-search-submit-mobile'),
              onPressed: widget.controller.streamerMask ? null : () {
                try { widget.controller.searchAllMessages(_globalQuery.text); }
                catch (err) { _showError(err); }
              },
              child: const I18nText('Търси навсякъде'),
            ),
            if (widget.controller.globalSearchLoading)
              const Padding(
                padding: EdgeInsets.all(8),
                child: CircularProgressIndicator(),
              ),
            if (!widget.controller.streamerMask &&
                _globalQuery.text.trim()==widget.controller.globalSearchQuery)
              for (final message in widget.controller.globalSearchResults.take(80))
                ListTile(
                  title: Text(CommunityFeatures.visibleTitle(
                    widget.controller.chats[message['chat_id']?.toString()]?['title']
                      ?.toString() ?? AppLanguage.t('Разговор ')+
                      message['chat_id'].toString(),
                    widget.controller.streamerMask)),
                  subtitle: Text(CommunityFeatures.visibleMessage(
                    TelegramController.preview(message),
                    widget.controller.streamerMask),
                    maxLines:2,overflow:TextOverflow.ellipsis),
                  onTap: () async {
                    try {
                      final id=await widget.controller.openGlobalSearchResult(message);
                      if(!mounted)return;
                      Navigator.of(context).push(MaterialPageRoute<void>(
                        builder: (_) => ChatScreen(controller:widget.controller,chatId:id),
                      ));
                    }catch(err){_showError(err);}
                  },
                ),
            if (!widget.controller.streamerMask &&
                widget.controller.globalSearchNextOffset.isNotEmpty)
              TextButton(
                key: const Key('global-search-more-mobile'),
                onPressed: widget.controller.globalSearchLoading
                    ? null : () => widget.controller.loadMoreGlobalMessages(),
                child: const I18nText('Зареди още резултати'),
              ),
          ],
        ),
        ExpansionTile(
          key: const Key('community-settings'),
          title: const I18nText('⚙️ Настройки AyuGram / exDesktop'),
          subtitle: const I18nText('Локална поверителност и филтри. '
              'Не представляват пълен Telegram Ghost Mode.'),
          children: [
            SwitchListTile(
              key: const Key('streamer-mode-toggle'),
              title: const I18nText('🕶️ Скрий имената и съобщенията'),
              subtitle: const I18nText('Само маскиране в приложението. '
                  'Не блокира заснемането на екрана от ОС.'),
              value: widget.controller.streamerMask,
              onChanged: widget.controller.setStreamerMask,
            ),
            SwitchListTile(
              key: const Key('unread-only-toggle'),
              title: const I18nText('Само непрочетени'),
              value: widget.controller.unreadOnly,
              onChanged: widget.controller.setUnreadOnly,
            ),
            SwitchListTile(
              key: const Key('ghost-mode-toggle'),
              title: const I18nText('👻 Ghost Mode'),
              subtitle: const I18nText('Спира заявките за прочитане и „пише…“ от този клиент. Не гарантира невидим онлайн статус.'),
              value: widget.controller.ghostMode,
              onChanged: widget.controller.setGhostMode,
            ),
            SwitchListTile(
              key: const Key('disable-read-receipts-toggle'),
              title: const I18nText('Не маркирай съобщенията като прочетени'),
              value: !widget.controller.markAsRead,
              onChanged: (enabled) => widget.controller.setReadReceipts(!enabled),
            ),
            SwitchListTile(
              key: const Key('archive-deleted-toggle'),
              title: const I18nText('Запазвай изтритите текстови съобщения'),
              subtitle: const I18nText('Само вече получени текстове в паметта за текущата сесия до 24 часа. Изключването ги изчиства.'),
              value: widget.controller.sessionGhostArchive,
              onChanged: widget.controller.setGhostArchive,
            ),
            ListTile(
              key: const Key('clear-ghost-journal'),
              title: const I18nText('Изчисти запазеното'),
              onTap: widget.controller.clearGhostArchive,
            ),
            ExpansionTile(
              key: const Key('encrypted-ghost-archive'),
              title: const I18nText('🔐 Постоянен криптиран архив'),
              subtitle: const I18nText(
                'Само локално и по желание, AES-256-GCM, до 500 текста за 30 дни. '
                'Без облачно копие. Архивът остава заключен след рестарт.'),
              children: [
                TextField(
                  key: const Key('ghost-archive-passphrase'),
                  controller: _ghostPassphrase,
                  obscureText: true,
                  decoration: InputDecoration(
                    labelText: AppLanguage.t('Парола за криптирания архив (поне 12 символа)'),
                  ),
                ),
                ListTile(
                  key: const Key('ghost-archive-unlock'),
                  title: const I18nText('Създай / отключи архива'),
                  enabled: !widget.controller.encryptedVault.unlocked &&
                      widget.controller.ghostAccountId != null,
                  onTap: () async {
                    final passphrase = _ghostPassphrase.text;
                    _ghostPassphrase.clear();
                    try {
                      await widget.controller.unlockEncryptedArchive(passphrase);
                    } catch (_) {
                      _showError('Архивът не може да се отключи. Провери паролата.');
                    }
                  },
                ),
                ListTile(
                  key: const Key('ghost-archive-lock'),
                  title: const I18nText('Заключи'),
                  enabled: widget.controller.encryptedVault.unlocked,
                  onTap: widget.controller.lockEncryptedArchive,
                ),
                ListTile(
                  key: const Key('ghost-archive-clear'),
                  title: const I18nText('Изтрий архивираните текстове'),
                  enabled: widget.controller.encryptedVault.unlocked &&
                      widget.controller.encryptedVault.size > 0,
                  onTap: () async {
                    final accepted = await showDialog<bool>(
                      context: context,
                      builder: (dialogContext) => AlertDialog(
                        title: const I18nText('Изтрий криптирания архив?'),
                        actions: [
                          TextButton(
                            onPressed: () => Navigator.pop(dialogContext, false),
                            child: const I18nText('Отказ'),
                          ),
                          TextButton(
                            onPressed: () => Navigator.pop(dialogContext, true),
                            child: const I18nText('Изтрий'),
                          ),
                        ],
                      ),
                    );
                    if (accepted != true) return;
                    try { await widget.controller.clearEncryptedArchive(); }
                    catch (_) { _showError('Архивът не можа да бъде изчистен.'); }
                  },
                ),
              ],
            ),
            ExpansionTile(
              key: const Key('ghost-stories-presence'),
              title: const I18nText('👁️ Истории и присъствие'),
              subtitle: const I18nText('Официални Telegram операции, без гаранция за невидимост.'),
              children: [
                ListTile(
                  key: const Key('story-stealth-activate'),
                  title: const I18nText('Активирай Story Stealth Mode (Premium)'),
                  subtitle: const I18nText('Изисква Telegram Premium; Telegram решава дали да го активира.'),
                  onTap: widget.controller.activateStoryStealth,
                ),
                ListTile(
                  key: const Key('presence-offline'),
                  title: const I18nText('Заяви офлайн статус'),
                  subtitle: const I18nText('Не скрива действия на други устройства.'),
                  onTap: () => widget.controller.setOnlinePresence(false),
                ),
                ListTile(
                  key: const Key('presence-online'),
                  title: const I18nText('Възстанови онлайн статус'),
                  onTap: () => widget.controller.setOnlinePresence(true),
                ),
              ],
            ),
            SwitchListTile(
              key: const Key('suppress-typing-toggle'),
              title: const I18nText('Не изпращай „пише…“'),
              subtitle: const I18nText('Изключва заявките sendChatAction от този '
                  'клиент. Не скрива онлайн присъствие.'),
              value: widget.controller.suppressTyping,
              onChanged: widget.controller.setSuppressTyping,
            ),
            SwitchListTile(
              key: const Key('warn-secrets-toggle'),
              title: const I18nText('🛡️ Предупреждение за пароли и API ключове'),
              subtitle: const I18nText('Само локална проверка на черновата. '
                  'Не гарантира откриване на всички тайни.'),
              value: widget.controller.warnSecrets,
              onChanged: widget.controller.setWarnSecrets,
            ),
            SwitchListTile(
              key: const Key('confirm-send-toggle'),
              title: const I18nText('Питай преди изпращане'),
              value: widget.controller.confirmBeforeSend,
              onChanged: widget.controller.setConfirmBeforeSend,
            ),
          ],
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8),
          child: Row(
            children: [
              Expanded(
                child: TextButton(
                  onPressed: () => widget.controller.showChatList('main'),
                  child: Text(
                    AppLanguage.t('Основни'),
                    style: TextStyle(
                      fontWeight: widget.controller.chatListKind == 'main'
                          ? FontWeight.bold
                          : FontWeight.normal,
                    ),
                  ),
                ),
              ),
              Expanded(
                child: TextButton(
                  onPressed: () => widget.controller.showChatList('archive'),
                  child: Text(
                    AppLanguage.t('Архив'),
                    style: TextStyle(
                      fontWeight: widget.controller.chatListKind == 'archive'
                          ? FontWeight.bold
                          : FontWeight.normal,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  key: const Key('public-username-mobile'),
                  controller: _publicName,
                  maxLength: 32,
                  decoration: InputDecoration(
                    labelText: AppLanguage.t('Публичен канал или група'),
                    hintText: '@username',
                    counterText: '',
                    border: const OutlineInputBorder(),
                  ),
                  onSubmitted: (_) => _openPublic(),
                ),
              ),
              const SizedBox(width: 8),
              TextButton(
                onPressed: _openPublic,
                child: Text(AppLanguage.t('Отвори')),
              ),
            ],
          ),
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

  Future<void> _insertSpotifyLink() async {
    if (widget.controller.streamerMask ||
        widget.controller.activeChatId != widget.chatId) {
      return;
    }
    final field=TextEditingController();
    String? submitted;
    try{
      submitted=await showDialog<String>(
        context:context,
        builder:(dialog)=>AlertDialog(
          title:const I18nText('🎵 Spotify линк'),
          content:TextField(
            controller:field,
            maxLength:1024,
            decoration:InputDecoration(
              labelText:AppLanguage.t('Постави официален Spotify линк'),
            ),
          ),
          actions:[
            TextButton(onPressed:()=>Navigator.pop(dialog),
              child:const I18nText('Отказ')),
            TextButton(onPressed:()=>Navigator.pop(dialog,field.text),
              child:const I18nText('Вмъкни')),
          ],
        ),
      );
      if(submitted==null||!mounted)return;
      final safe=SpotifyLinks.normalize(submitted);
      final existing=_composer.text.trimRight();
      final draft=existing.isEmpty ? safe : '$existing\n$safe';
      if(draft.runes.length>4096)throw const FormatException('Draft too long');
      _composer.text=draft;
      _composer.selection=TextSelection.collapsed(offset:_composer.text.length);
      setState((){});
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content:Text(AppLanguage.t('Spotify линкът е добавен само в черновата. Изпращането е ръчно.')),
      ));
    }catch(_){
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(AppLanguage.t('Невалиден официален Spotify линк.')),
        ));
      }
    }finally{
      // Dispose only after the route closes and its TextField is unmounted.
      field.dispose();
    }
  }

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
        title: const I18nText('Възможна поверителна информация'),
        content: const I18nText('Съобщението може да съдържа парола или API ключ. '
            'Проверете получателя. Все пак да изпратите?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialog, false),
              child: const I18nText('Не изпращай')),
          TextButton(onPressed: () => Navigator.pop(dialog, true),
              child: const I18nText('Продължи')),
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
          title: const I18nText('Изпращане на съобщение'),
          content: const I18nText('Да изпратя това съобщение в Telegram?'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialog, false),
                child: const I18nText('Откажи')),
            TextButton(onPressed: () => Navigator.pop(dialog, true),
                child: const I18nText('Изпрати')),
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
          title: const I18nText('Планирано изпращане'),
          content: I18nText(AppLanguage.t(
               'Telegram ще изпрати това съобщение на {date} {time}. Да продължа?',
               {'date': '${chosen.day}.${chosen.month}.${chosen.year}',
                'time': clock.format(context)})),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialog, false),
                child: const I18nText('Отказ')),
            TextButton(onPressed: () => Navigator.pop(dialog, true),
                child: const I18nText('Планирай')),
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
          SnackBar(content: I18nText(AppLanguage.t(
               'Планирането не е изпълнено: {error}', {'error': error}))),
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
        const SnackBar(content: I18nText('Напиши чернова преди изпълнение на WASM.')));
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

  Future<void> _openBuiltins() async {
    if (!widget.controller.builtinAllowed(widget.chatId)) return;
    final snapshot = _composer.text;
    final inserted = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      builder: (context) => BuiltinPluginsSheet(
        controller: widget.controller, chatId: widget.chatId),
    );
    if (!mounted || inserted == null ||
        !widget.controller.builtinAllowed(widget.chatId) ||
        _composer.text != snapshot) {
      return;
    }
    try {
      final draft = BuiltinPlugins.composeDraft(snapshot, inserted);
      setState(() {
        _composer.text = draft;
        _composer.selection = TextSelection.collapsed(offset: draft.length);
      });
      // Normal composer handles the optional subsequent Telegram send.
    } on FormatException {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Черновата надвишава 4096 символа.')));
      }
    }
  }

  Future<void> _insertTemplate() async {
    final templates = widget.controller.templateExtensions.enabledTemplates;
    if (templates.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: I18nText('Няма активни JSON шаблони.')),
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
            title: const I18nText('Отговори'),
            onTap: () => Navigator.pop(context, 'reply'),
          ),
          ListTile(
            title: const I18nText('👍 Реакция'),
            onTap: () => Navigator.pop(context, 'react'),
          ),
          ListTile(
            title: const I18nText('Препрати'),
            onTap: () => Navigator.pop(context, 'forward'),
          ),
          if (message['is_outgoing'] == true)
            ListTile(
              title: const I18nText('Редактирай'),
              onTap: () => Navigator.pop(context, 'edit'),
            ),
          if (TelegramController.fileIdForMessage(message) != null)
            ListTile(
              title: const I18nText('Изтегли файла'),
              onTap: () => Navigator.pop(context, 'download'),
            ),
          ListTile(
            title: const I18nText('Изтрий'),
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
              title: const I18nText('Редакция'),
              content: TextField(controller: _composer),
              actions: [
                TextButton(onPressed: () => Navigator.pop(dialog, false),
                    child: const I18nText('Отказ')),
                TextButton(onPressed: () => Navigator.pop(dialog, true),
                    child: const I18nText('Запази')),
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
              title: const I18nText('Препрати към'),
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
            appBar: AppBar(
              title: Text((chat?['type'] is Map &&
                  (chat!['type'] as Map)['@type']=='chatTypeSecret'
                  ? '🔐 ' : '') + CommunityFeatures.visibleTitle(
                chat?['title']?.toString() ?? 'Разговор',
                widget.controller.streamerMask)),
              actions: [
                IconButton(
                  key: const Key('builtin-mobile-open'),
                  tooltip: '🧩 Built-in plugins',
                  icon: const Icon(Icons.extension_outlined),
                  onPressed: widget.controller.builtinAllowed(widget.chatId)
                      ? _openBuiltins : null,
                ),
                IconButton(
                  key: const Key('ten-pack-mobile-open'),
                  tooltip: '🧩 10 useful plugins',
                  icon: const Icon(Icons.dashboard_customize_outlined),
                  onPressed: widget.controller.builtinAllowed(widget.chatId)
                      ? () => showModalBottomSheet<void>(
                          context: context,isScrollControlled:true,
                          builder: (context) => TenPackSheet(
                            controller: widget.controller,chatId:widget.chatId))
                      : null,
                ),
                IconButton(
                  key: const Key('stage4-mobile-open'),
                  tooltip: '🧩 Stage 4 offline utilities',
                  icon: const Icon(Icons.grid_view_outlined),
                  onPressed: widget.controller.builtinAllowed(widget.chatId)
                      ? () => showModalBottomSheet<void>(
                          context: context,isScrollControlled:true,
                          builder: (context) => Stage4Sheet(
                            controller: widget.controller,chatId:widget.chatId))
                      : null,
                ),
                IconButton(
                  key: const Key('full-catalog-mobile-open'),
                  tooltip: '🧩 Full legacy plugin catalog',
                  icon: const Icon(Icons.view_list_outlined),
                  onPressed: () => showModalBottomSheet<void>(
                    context: context,isScrollControlled:true,
                    builder:(context)=>const FullCatalogSheet()),
                ),
                IconButton(
                  tooltip: AppLanguage.t('Закачи'),
                  icon: const Icon(Icons.push_pin_outlined),
                  onPressed: () => widget.controller.togglePinned(widget.chatId),
                ),
                IconButton(
                  tooltip: AppLanguage.t('Заглуши'),
                  icon: const Icon(Icons.notifications_off_outlined),
                  onPressed: () => widget.controller.toggleMuted(widget.chatId),
                ),
                IconButton(
                  tooltip: AppLanguage.t('Непрочетено'),
                  icon: const Icon(Icons.mark_chat_unread_outlined),
                  onPressed: () => widget.controller.markUnread(widget.chatId),
                ),
                IconButton(
                  tooltip: AppLanguage.t('Архивирай'),
                  icon: const Icon(Icons.archive_outlined),
                  onPressed: () {
                    final positions = widget.controller.chats[widget.chatId]?['positions'];
                    var archived = false;
                    if (positions is List) {
                      for (final row in positions) {
                        if (row is Map && row['list'] is Map &&
                            (row['list'] as Map)['@type'] == 'chatListArchive' &&
                            row['order'] != null && row['order'].toString() != '0') {
                          archived = true;
                        }
                      }
                    }
                    widget.controller.moveChat(widget.chatId, archive: !archived);
                  },
                ),
                if (chat?['type'] is Map &&
                    (chat!['type'] as Map)['@type']=='chatTypePrivate')
                  IconButton(
                    key: const Key('create-native-secret-chat-mobile'),
                    tooltip: AppLanguage.t('🔐 Нова тайна беседа'),
                    icon: const Icon(Icons.lock_outline),
                    onPressed: () async {
                      final approved=await showDialog<bool>(
                        context:context,
                        builder:(dialog)=>AlertDialog(
                          title:const I18nText('🔐 Нова тайна беседа'),
                          content:const I18nText(
                            'Да започна отделна Telegram тайна беседа с този контакт? Криптирането от край до край важи само в официалната тайна беседа на устройствата участници.'),
                          actions:[
                            TextButton(onPressed:()=>Navigator.pop(dialog,false),
                              child:const I18nText('Отказ')),
                            TextButton(onPressed:()=>Navigator.pop(dialog,true),
                              child:const I18nText('Продължи')),
                          ],
                        ),
                      );
                      if(approved!=true)return;
                      try{
                        final id=await widget.controller.createSecretChatFromPrivate(widget.chatId);
                        if(!mounted)return;
                        Navigator.of(this.context).pushReplacement(MaterialPageRoute<void>(
                          builder:(_)=>ChatScreen(controller:widget.controller,chatId:id),
                        ));
                      }catch(err){
                        if(!mounted)return;
                        ScaffoldMessenger.of(this.context).showSnackBar(SnackBar(content:
                          Text(AppLanguage.t('Неуспешно създаване на тайна беседа.'))));
                      }
                    },
                  ),
              ],
            ),
            body: SafeArea(
              child: Column(
                children: [
                  if (widget.controller.typing[widget.chatId] == true)
                    const I18nText('Пише…'),
                  if (widget.controller.forumTopics.isNotEmpty &&
                      widget.controller.activeChatId == widget.chatId)
                    SizedBox(
                      height: 40,
                      child: ListView(
                        scrollDirection: Axis.horizontal,
                        children: [
                          TextButton(
                            onPressed: () => widget.controller.selectTopic(0),
                            child: Text(AppLanguage.t('Цялата група')),
                          ),
                          for (final topic in widget.controller.forumTopics)
                            TextButton(
                              onPressed: () => widget.controller.selectTopic(topic['id'] as int),
                              child: Text(topic['title']?.toString() ?? ''),
                            ),
                        ],
                      ),
                    ),
                  TextButton(
                    onPressed: widget.controller.loadOlder,
                    child: const I18nText('Зареди по-стари съобщения'),
                  ),
                  if (widget.controller.ghostJournal
                      .entriesForChat(widget.chatId).isNotEmpty)
                    ExpansionTile(
                      key: const Key('ghost-journal-history'),
                      title: const I18nText('🗃️ Изтрити и редактирани текстове'),
                      children: [
                        for (final entry in widget.controller.ghostJournal
                            .entriesForChat(widget.chatId).take(10))
                          ListTile(
                            dense: true,
                            title: Text(CommunityFeatures.visibleMessage(
                                entry.text, widget.controller.streamerMask)),
                            subtitle: Text(
                              '${entry.kind == 'deleted' ? AppLanguage.t('Изтрито') : AppLanguage.t('Редактирано')} · ${entry.savedAt.toLocal()}',
                            ),
                          ),
                      ],
                    ),
                  if (widget.controller.encryptedVault
                      .entriesForChat(widget.chatId).isNotEmpty)
                    ExpansionTile(
                      key: const Key('encrypted-ghost-history'),
                      title: const I18nText('🔐 Криптирани изтрити и редактирани текстове'),
                      children: [
                        for (final entry in widget.controller.encryptedVault
                            .entriesForChat(widget.chatId).take(10))
                          ListTile(
                            dense: true,
                            title: Text(CommunityFeatures.visibleMessage(
                                entry.text, widget.controller.streamerMask)),
                            subtitle: Text(
                              '${entry.kind == 'deleted' ? AppLanguage.t('Изтрито') : AppLanguage.t('Редактирано')} · ${entry.savedAt.toLocal()}',
                            ),
                          ),
                      ],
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
                                  if (!widget.controller.streamerMask &&
                                      TelegramController.readMark(message, chat).isNotEmpty)
                                    Text(TelegramController.readMark(message, chat)),
                                  if (!widget.controller.streamerMask)
                                    if (TelegramController.thumbnailBytes(message)
                                        case final bytes?)
                                      Padding(
                                        padding: const EdgeInsets.only(top: 6),
                                        child: Image.memory(bytes, width: 120),
                                      ),
                                  if (TelegramController.fileIdForMessage(message)
                                      case final int fileId)
                                    if (widget.controller.completedFiles
                                        .containsKey(fileId))
                                      const I18nText('✓ Файлът е изтеглен'),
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
                      title: const I18nText('Отговор на съобщение'),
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
                              widget.controller.scheduleDraft(value);
                              setState(() {});
                            },
                            obscureText: widget.controller.streamerMask,
                            enableSuggestions: !widget.controller.streamerMask,
                            autocorrect: !widget.controller.streamerMask,
                            maxLength: 4096,
                            maxLines: widget.controller.streamerMask ? 1 : 3,
                            minLines: 1,
                            decoration: InputDecoration(
                              hintText: AppLanguage.t('Съобщение'),
                              counterText: '${CommunityFeatures.characterCount(_composer.text)}/4096',
                              border: const OutlineInputBorder(),
                            ),
                            onSubmitted: (_) => _send(),
                          ),
                        ),
                        IconButton(
                          key: const Key('spotify-share-mobile'),
                          tooltip: AppLanguage.t('Постави официален Spotify линк'),
                          icon: const Icon(Icons.music_note_outlined),
                          onPressed: widget.controller.streamerMask
                              ? null : _insertSpotifyLink,
                        ),
                        IconButton(
                          key: const Key('run-native-signed-wasm'),
                          tooltip: AppLanguage.t('Изпълни подписан WASM върху черновата'),
                          icon: const Icon(Icons.extension_outlined),
                          onPressed: _runSignedWasm,
                        ),
                        IconButton(
                          tooltip: AppLanguage.t('Вмъкни шаблон'),
                          icon: const Icon(Icons.text_snippet_outlined),
                          onPressed: _insertTemplate,
                        ),
                        IconButton(
                          key: const Key('schedule-message'),
                          tooltip: AppLanguage.t('Планирай съобщение чрез Telegram'),
                          icon: const Icon(Icons.schedule_send_outlined),
                          onPressed: _scheduleText,
                        ),
                        IconButton(
                          tooltip: AppLanguage.t('Изпрати'),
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
