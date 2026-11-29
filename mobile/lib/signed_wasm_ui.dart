// Mobile UI for signed zero-import WASM extensions. No auto-send.
import 'dart:convert';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:material_ui/material_ui.dart';

import 'app_i18n.dart';

import 'signed_wasm_plugins.dart';
import 'telegram_controller.dart';

Future<Uint8List?> _pickSignedFile(String extension,int maxBytes) async {
  final chosen=await FilePicker.pickFile(
    type:FileType.custom, allowedExtensions:[extension]);
  if(chosen==null)return null;
  final length=chosen.lengthSync()??await chosen.length();
  if(length==null || length<=0 || length>maxBytes ||
      !chosen.name.toLowerCase().endsWith('.$extension')) {
    throw const FormatException('Невалиден размер или тип на файла.');
  }
  return Uint8List.fromList(await chosen.readAsBytes());
}

class SignedWasmManagerPage extends StatefulWidget {
  const SignedWasmManagerPage({super.key,required this.controller});
  final TelegramController controller;
  @override
  State<SignedWasmManagerPage> createState()=>_SignedWasmManagerPageState();
}

class _SignedWasmManagerPageState extends State<SignedWasmManagerPage> {
  final spki=TextEditingController();
  Uint8List? manifestBytes, wasmBytes;
  SignedWasmInfo? inspected;
  Map<String,dynamic>? manifest;
  bool trustPublisher=false, grantText=false, working=false;
  String message='Няма изпълними пакети. Доверието е само за тази Telegram сесия.';

  @override
  void dispose(){spki.dispose();super.dispose();}

  void _invalidate() {
    inspected=null; trustPublisher=false;grantText=false;
  }
  Future<void> _pick(String extension) async {
    try {
      final bytes=await _pickSignedFile(extension,extension=='wasm'?65536:16384);
      if(!mounted||bytes==null)return;
      setState((){
        if(extension=='wasm') {
          wasmBytes=bytes;
        } else {
          manifestBytes=bytes;
        }
        _invalidate();
        message='Файлът е избран. Провери подписа и отпечатъка на издателя.';
      });
    }catch(err){if(mounted)setState(()=>message=err.toString());}
  }
  Future<void> _inspect() async {
    if(working||!widget.controller.signedWasmReady)return;
    setState(()=>working=true);
    try {
      final raw=manifestBytes, module=wasmBytes;
      if(raw==null||module==null)throw StateError('Избери .json и .wasm файлове.');
      final data=jsonDecode(utf8.decode(raw,allowMalformed:false));
      if(data is! Map<String,dynamic>)throw const FormatException('Невалиден JSON манифест.');
      final info=await widget.controller.signedWasm.inspect(data,module,spki.text.trim());
      if(!mounted)return;
      setState((){
        manifest=data;inspected=info;trustPublisher=false;grantText=false;
        message='Подписът е валиден. Сравни SHA-256 отпечатъка по независим канал.';
      });
    }catch(err){if(mounted)setState(()=>message='Отказ: $err');}
    finally{if(mounted)setState(()=>working=false);}
  }
  Future<void> _install() async {
    final info=inspected, data=manifest, bytes=wasmBytes;
    if(info==null||data==null||bytes==null||
        !trustPublisher||!grantText||working||!widget.controller.signedWasmReady) {
      return;
    }
    final confirmation=await showDialog<bool>(context:context,builder:(ctx)=>AlertDialog(
      title:const I18nText('Одобряване на подписан WASM'),
      content:SingleChildScrollView(child:SelectableText(
        'Издател: ${info.signer}\nКлюч SHA-256: ${info.fingerprint}\n'
        'Плъгин: ${info.id} v${info.version}\nPayload SHA-256: ${info.sha256}\n'
        'Право: text.transform_local\n\n'
        'Сравни отпечатъка от независим източник. Валиден подпис НЕ доказва кой стои зад ключа. '
        'Само локална обработка на текста, без автоматично изпращане.')),
      actions:[
        TextButton(onPressed:()=>Navigator.pop(ctx,false),child:const I18nText('Отказ')),
        FilledButton(onPressed:()=>Navigator.pop(ctx,true),child:const I18nText('Одобрявам')),
      ],
    ));
    if(confirmation!=true||!mounted)return;
    setState(()=>working=true);
    try {
      final result=await widget.controller.signedWasm.install(
        manifest:data,payload:bytes,signerSpkiBase64:spki.text.trim(),
        trustPublisher:trustPublisher,grantTextTransform:grantText);
      if(!mounted)return;
      setState((){
        message='Разрешен: ${result.id}. Нужен е преглед преди вмъкване.';
        manifestBytes=null;wasmBytes=null;manifest=null;spki.clear();_invalidate();
      });
    }catch(err){if(mounted)setState(()=>message='Отказ: $err');}
    finally{if(mounted)setState(()=>working=false);}
  }
  void _revoke(String id){
    widget.controller.signedWasm.revokeGrant(id);
    setState(()=>message='Разрешението е отнето; текущото изпълнение е прекратено.');
  }
  Future<void> _revokeSigner(SignedWasmInfo info) async {
    final yes=await showDialog<bool>(context:context,builder:(ctx)=>AlertDialog(
      title:const I18nText('Блокиране на издател'),
      content:Text(AppLanguage.t('Да блокирам {signer} до приключване на сесията?',
        {'signer': info.signer})),
      actions:[
        TextButton(onPressed:()=>Navigator.pop(ctx,false),child:const I18nText('Не')),
        FilledButton(onPressed:()=>Navigator.pop(ctx,true),child:const I18nText('Блокирай')),
      ],
    ));
    if(yes!=true||!mounted)return;
    widget.controller.signedWasm.revokeSigner(info.signer);
    setState(()=>message='Издателят е блокиран в текущата сесия.');
  }
  @override
  Widget build(BuildContext context) {
    final allowed=widget.controller.signedWasmReady;
    final entries=widget.controller.signedWasm.packages;
    return Scaffold(
      appBar:AppBar(title:const I18nText('🧩 Подписани WASM плъгини')),
      body:SafeArea(child:ListView(padding:const EdgeInsets.all(16),children:[
        const I18nText('Android / iOS: pure Dart WASM интерпретатор в прекратим isolate. '
          'Само текст до 1024 UTF-8 байта, без WASI, файлове, мрежа и Telegram API. '
          'Това НЕ е отделен OS процес или сертифициран sandbox.'),
        const SizedBox(height:12),
        ListTile(title:const I18nText('1. Подписан JSON (.json)'),
          subtitle:Text(manifestBytes==null?'Не е избран':'Избран: ${manifestBytes!.length} байта'),
          trailing:const Icon(Icons.file_open),
          onTap:allowed&&!working?()=>_pick('json'):null),
        ListTile(title:const I18nText('2. WASM модул (.wasm)'),
          subtitle:Text(wasmBytes==null?'Не е избран':'Избран: ${wasmBytes!.length} байта'),
          trailing:const Icon(Icons.extension),
          onTap:allowed&&!working?()=>_pick('wasm'):null),
        TextField(controller:spki,minLines:1,maxLines:3,enabled:allowed&&!working,
          onChanged:(_)=>setState(_invalidate),
          decoration:const InputDecoration(labelText: AppLanguage.t('3. Ed25519 SPKI ключ (base64)'),
            helperText:'Вземи публичния ключ от издателя, не от непроверен пакет.',
            border:OutlineInputBorder())),
        const SizedBox(height:8),
        OutlinedButton(onPressed:allowed&&!working?_inspect:null,
          child:const I18nText('Провери Ed25519 + SHA-256')),
        if(inspected case final SignedWasmInfo info)...[
          SelectableText('Плъгин: ${info.id} v${info.version}\n'
            'Издател: ${info.signer}\n'
            'Отпечатък на ключа SHA-256: ${info.fingerprint}\n'
            'Отпечатък на WASM: ${info.sha256}\nРазрешение: text.transform_local'),
          CheckboxListTile(title:const I18nText('Доверявам се на този издател САМО за текущата сесия.'),
            value:trustPublisher,onChanged:(x)=>setState(()=>trustPublisher=x??false)),
          CheckboxListTile(title:const I18nText('Разрешавам само text.transform_local за тази версия.'),
            value:grantText,onChanged:(x)=>setState(()=>grantText=x??false)),
          FilledButton(onPressed:allowed&&!working&&trustPublisher&&grantText?_install:null,
            child:const I18nText('Инсталирай с изрично съгласие')),
        ],
        const Divider(),
        for(final info in entries) Card(child:Padding(
          padding:const EdgeInsets.all(8),child:Column(
          crossAxisAlignment:CrossAxisAlignment.start,children:[
          I18nText('${info.id} v${info.version}',style:Theme.of(context).textTheme.titleMedium),
          Text(AppLanguage.t('Подписал: ') + info.signer + '\n' +
               AppLanguage.t('Разрешение: ') +
               AppLanguage.t(info.granted ? 'АКТИВНО' : 'ОТНЕТО')),
          Wrap(spacing:6,children:[
            OutlinedButton(onPressed:info.granted?()=>_revoke(info.id):null,
              child:const I18nText('Отнеми разрешението')),
            OutlinedButton(onPressed:()=>_revokeSigner(info),
              child:const I18nText('Блокирай издателя')),
            TextButton(onPressed:(){
              widget.controller.signedWasm.remove(info.id);
              setState(()=>message='Плъгинът е премахнат.');
            },child:const I18nText('Премахни')),
          ]),
        ]))),
        if(!allowed)const I18nText('Изисква се потвърден Telegram акаунт.'),
        Text(message,key:const Key('signed-wasm-status')),
      ])),
    );
  }
}

/// Shows the output for independent approval. This screen never calls sendText.
class SignedWasmRunSheet extends StatefulWidget {
  const SignedWasmRunSheet({super.key,required this.controller,
    required this.chatId,required this.source});
  final TelegramController controller;
  final String chatId, source;
  @override
  State<SignedWasmRunSheet> createState()=>_SignedWasmRunSheetState();
}
class _SignedWasmRunSheetState extends State<SignedWasmRunSheet> {
  String? selected, preview, error;
  bool busy=false;
  @override
  void dispose(){
    widget.controller.signedWasm.cancelActive('Editor closed');
    super.dispose();
  }
  Future<void> _run() async {
    final id=selected;
    if(id==null||busy)return;
    setState((){
      busy=true;preview=null;error=null;
    });
    try {
      if(!widget.controller.signedWasmReady ||
          widget.controller.activeChatId!=widget.chatId) {
        throw StateError('Chat changed');
      }
      final text=await widget.controller.signedWasm.run(id,widget.source);
      if(!mounted)return;
      if(!widget.controller.signedWasmReady ||
          widget.controller.activeChatId!=widget.chatId) {
        throw StateError('Chat changed');
      }
      setState(()=>preview=text);
    }catch(e){if(mounted)setState(()=>error=e.toString());}
    finally{if(mounted)setState(()=>busy=false);}
  }
  @override
  Widget build(BuildContext context) {
    final items=widget.controller.signedWasm.packages.where((x)=>x.granted).toList();
    selected ??=items.isEmpty?null:items.first.id;
    if(selected!=null&&!items.any((x)=>x.id==selected))selected=null;
    return SafeArea(child:Padding(
      padding:EdgeInsets.fromLTRB(16,12,16,MediaQuery.viewInsetsOf(context).bottom+16),
      child:ListView(shrinkWrap:true,children:[
        const I18nText('🧩 WASM обработка на черновата',style:TextStyle(fontSize:20)),
        const I18nText('Подава се САМО текущият текст, не историята на чата. '
          'Резултатът не се изпраща автоматично.'),
        DropdownButton<String>(
          value:selected,isExpanded:true,
          hint:const I18nText('Няма разрешени плъгини'),
          items:[for(final info in items) DropdownMenuItem(
              value:info.id,child:I18nText('${info.id} v${info.version}'))],
          onChanged:busy?null:(value)=>setState((){
            selected=value;preview=null;
          }),
        ),
        FilledButton(onPressed:!busy&&selected!=null?_run:null,
          child:const I18nText('▶ Изпълни')),
        if(busy)const LinearProgressIndicator(),
        if(error!=null)Text(error!,style:const TextStyle(color:Colors.redAccent)),
        if(preview!=null)...[
          const I18nText('ПРЕГЛЕД:'),
          SelectableText(preview!,key:const Key('signed-wasm-preview')),
          FilledButton(
            key:const Key('signed-wasm-insert'),
            onPressed:!busy?()=>Navigator.pop(context,preview):null,
            child:const I18nText('Вмъкни в редактора (НЕ изпращай)'),
          ),
        ],
      ]),
    ));
  }
}
