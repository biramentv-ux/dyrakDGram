// First-party Flutter plugin panel. No direct send, storage or network access.
import 'package:material_ui/material_ui.dart';
import 'app_i18n.dart';
import 'builtin_plugins.dart';
import 'telegram_controller.dart';

const _words = <String, Map<String, String>>{
 'bg': {'title':'🧩 Вградени плъгини','locked':'Избери разрешен обикновен чат.',
 'hint':'Локално, изключени по подразбиране. Изпращането е ръчно.',
 'quick':'Бързи отговори','filter':'Филтър на съобщения','stats':'Статистика',
 'emoji':'Емоджи','calc':'Калкулатор','insert':'Вмъкни в чернова',
 'search':'Търси в заредените съобщения','all':'Всички','incoming':'Получени',
 'outgoing':'Изпратени','find':'Филтрирай','show':'Покажи статистика',
 'calculate':'Изчисли','formula':'Израз, например 12 * 3','bad':'Невалиден израз',
 'sample':'Само заредена извадка','total':'Заредени','with':'С текст','empty':'Няма резултати'},
 'en': {'title':'🧩 Built-in plugins','locked':'Select an allowed normal chat.',
 'hint':'Local, off by default. Manual sending only.',
 'quick':'Quick replies','filter':'Message filter','stats':'Statistics',
 'emoji':'Emoji picker','calc':'Calculator','insert':'Insert into draft',
 'search':'Search loaded messages','all':'All','incoming':'Incoming',
 'outgoing':'Outgoing','find':'Filter','show':'Show statistics',
 'calculate':'Calculate','formula':'Expression, e.g. 12 * 3','bad':'Invalid expression',
 'sample':'Loaded sample only','total':'Loaded','with':'With text','empty':'No results'},
 'ru': {'title':'🧩 Встроенные плагины','locked':'Выберите доступный обычный чат.',
 'hint':'Локально, изначально выключены. Отправка вручную.',
 'quick':'Быстрые ответы','filter':'Фильтр сообщений','stats':'Статистика',
 'emoji':'Эмодзи','calc':'Калькулятор','insert':'Вставить в черновик',
 'search':'Поиск в загруженных сообщениях','all':'Все','incoming':'Входящие',
 'outgoing':'Исходящие','find':'Фильтровать','show':'Показать статистику',
 'calculate':'Вычислить','formula':'Выражение, например 12 * 3','bad':'Ошибка выражения',
 'sample':'Только загруженная выборка','total':'Загружено','with':'С текстом','empty':'Нет совпадений'}
};
String _t(String key) => (_words[AppLanguage.code] ?? _words['bg']!)[key] ?? key;

class BuiltinPluginsSheet extends StatefulWidget {
 const BuiltinPluginsSheet({super.key,required this.controller,required this.chatId});
 final TelegramController controller;
 final String chatId;
 @override
 State<BuiltinPluginsSheet> createState()=>_BuiltinPluginsSheetState();
}
class _BuiltinPluginsSheetState extends State<BuiltinPluginsSheet> {
 final query=TextEditingController(), expression=TextEditingController();
 int reply=0;
 String direction='all';
 String? result,error;
 List<LoadedPluginText>? filtered;
 LoadedPluginStats? statistics;
 bool get allowed=>widget.controller.builtinAllowed(widget.chatId);
 @override
 void dispose(){query.dispose();expression.dispose();super.dispose();}
 void _grant(String id,bool value){
   if(!allowed)return;
   widget.controller.setBuiltinEnabled(widget.chatId,id,value);
   setState((){filtered=null;statistics=null;result=null;error=null;});
 }
 void _insert(String text){if(allowed)Navigator.pop(context,text);}
 @override
 Widget build(BuildContext context)=>AnimatedBuilder(
  animation:widget.controller,
  builder:(context,_) {
   final ready=allowed, enabled=widget.controller.builtins.enabled;
   return SafeArea(child:Padding(
    padding:EdgeInsets.fromLTRB(12,12,12,MediaQuery.viewInsetsOf(context).bottom+12),
    child:ListView(shrinkWrap:true,children:[
     Text(_t('title'),style:Theme.of(context).textTheme.titleLarge),
     Text(ready?_t('hint'):_t('locked')),
     for(final item in <(String,String)>[
       ('legacy-011','quick'),('legacy-012','filter'),
       ('legacy-013','stats'),('legacy-082','emoji'),('legacy-098','calc')
     ])
       SwitchListTile(
         key:Key('builtin-grant-'+item.$1),title:Text(_t(item.$2)),
         value:ready&&enabled(item.$1),
         onChanged:ready?(value)=>_grant(item.$1,value):null),
     if(ready&&enabled('legacy-011'))...[
       DropdownButton<int>(
        value:reply,isExpanded:true,
        items:[for(var i=0;i<4;i++)DropdownMenuItem(
          value:i,child:Text(BuiltinPlugins.quickReply(i,AppLanguage.code)))],
        onChanged:(value)=>setState(()=>reply=value??0)),
       OutlinedButton(key:const Key('builtin-quick-insert'),
        onPressed:()=>_insert(BuiltinPlugins.quickReply(reply,AppLanguage.code)),
        child:Text(_t('insert'))),
     ],
     if(ready&&enabled('legacy-012'))...[
       TextField(key:const Key('builtin-filter-input'),controller:query,maxLength:100,
        decoration:InputDecoration(labelText:_t('search'))),
       DropdownButton<String>(value:direction,isExpanded:true,
        items:[for(final s in ['all','incoming','outgoing'])
         DropdownMenuItem(value:s,child:Text(_t(s)))],
        onChanged:(v)=>setState(()=>direction=v??'all')),
       OutlinedButton(key:const Key('builtin-filter-run'),
        onPressed:(){
         final rows=BuiltinPlugins.filter(widget.controller.builtinLoadedText(widget.chatId),
          query:query.text,direction:direction);
         setState((){filtered=rows;statistics=null;});
        },child:Text(_t('find'))),
     ],
     if(ready&&enabled('legacy-013'))
       OutlinedButton(key:const Key('builtin-stats-run'),
        onPressed:(){
         final stats=BuiltinPlugins.stats(widget.controller.builtinLoadedText(widget.chatId));
         setState((){statistics=stats;filtered=null;});
        },child:Text(_t('show'))),
     if(ready&&enabled('legacy-082'))
       Wrap(spacing:4,children:[
        for(var i=0;i<BuiltinPlugins.emoji.length;i++)
         OutlinedButton(key:Key('builtin-emoji-'+i.toString()),
          onPressed:()=>_insert(BuiltinPlugins.selectEmoji(i)),
          child:Text(BuiltinPlugins.emoji[i])),
       ]),
     if(ready&&enabled('legacy-098'))...[
       TextField(key:const Key('builtin-expression'),controller:expression,maxLength:80,
        decoration:InputDecoration(labelText:_t('formula'))),
       OutlinedButton(key:const Key('builtin-calculate'),
        onPressed:(){
         try{
          final value=BuiltinPlugins.calculate(expression.text);
          setState((){result=value;error=null;});
         }on FormatException{
          setState((){result=null;error=_t('bad');});
         }
        },child:Text(_t('calculate'))),
       if(result!=null)...[
        SelectableText(result!,key:const Key('builtin-calc-result')),
        OutlinedButton(key:const Key('builtin-calc-insert'),onPressed:()=>_insert(result!),
          child:Text(_t('insert'))),
       ],
     ],
     if(ready&&filtered!=null)...[
      Text(_t('sample')+' ('+filtered!.length.toString()+')'),
      if(filtered!.isEmpty)Text(_t('empty')),
      for(final row in filtered!)ListTile(
       key:Key('builtin-result-'+row.id.toString()),
       title:Text(row.text),subtitle:Text(_t(row.outgoing?'outgoing':'incoming'))),
     ],
     if(ready&&statistics!=null)
       Text(_t('sample')+' · '+_t('total')+': '+statistics!.loaded.toString()+
        ' · '+_t('incoming')+': '+statistics!.incoming.toString()+
        ' · '+_t('outgoing')+': '+statistics!.outgoing.toString()+
        ' · '+_t('with')+': '+statistics!.withText.toString(),
        key:const Key('builtin-stats-result')),
     if(error!=null)Text(error!,key:const Key('builtin-error')),
    ]),
   ));
  });
}
