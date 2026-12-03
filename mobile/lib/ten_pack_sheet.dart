// Trusted Flutter UI for 10 local catalog features.
// No arbitrary code, storage, scheduled sends or background message access.
import 'package:material_ui/material_ui.dart';
import 'app_i18n.dart';
import 'ten_pack.dart';
import 'telegram_controller.dart';
const _strings=<String,Map<String,String>>{
 'bg':{
  'title':'🧩 Пакет от 10 плъгина','locked':'Избери разрешен обикновен чат.',
  'hint':'Само текущата сесия. Данните се изчистват при смяна на чат.',
  'dark':'Тъмен/светъл режим','accent':'Цветни теми','notify':'Известия за чата',
  'economy':'Пестене на енергия','perf':'Монитор на изгледа','saved':'Бърз достъп',
  'tasks':'Задачи','notes':'Бележки','cards':'Учебни карти','convert':'Мерни единици',
  'darkvalue':'Тъмен','lightvalue':'Светъл','blue':'Син','violet':'Виолетов','green':'Зелен',
  'mute':'Заглуши/включи текущия чат','economy_button':'Намалени анимации',
  'monitor':'Покажи локални показатели','saved_button':'Отвори Запазени съобщения',
  'task':'Нова задача','note':'Нова бележка','front':'Въпрос','back':'Отговор',
  'add':'Добави','delete':'Изтрий','done':'Готово','undo':'Върни','answer':'Покажи отговор',
  'value':'Стойност','units':'Единици','calculate':'Преобразувай',
  'sample':'Заредени текстове','uptime':'Секунди от отваряне',
  'error':'Невалидни данни или недостъпна операция'},
 'en':{
  'title':'🧩 Pack of 10 plugins','locked':'Select an allowed normal chat.',
  'hint':'Session only. Content is cleared on chat change.',
  'dark':'Dark/light mode','accent':'Color themes','notify':'Chat notifications',
  'economy':'Power saving','perf':'View monitor','saved':'Quick launch',
  'tasks':'Tasks','notes':'Notes','cards':'Flashcards','convert':'Unit converter',
  'darkvalue':'Dark','lightvalue':'Light','blue':'Blue','violet':'Violet','green':'Green',
  'mute':'Mute/unmute current chat','economy_button':'Reduced animations',
  'monitor':'Inspect local metrics','saved_button':'Open Saved Messages',
  'task':'New task','note':'New note','front':'Question','back':'Answer',
  'add':'Add','delete':'Delete','done':'Done','undo':'Undo','answer':'Reveal answer',
  'value':'Value','units':'Units','calculate':'Convert',
  'sample':'Loaded texts','uptime':'Seconds since opening',
  'error':'Invalid data or unavailable action'},
 'ru':{
  'title':'🧩 Пакет из 10 плагинов','locked':'Выберите обычный чат.',
  'hint':'Только текущая сессия. Данные очищаются при смене чата.',
  'dark':'Тёмный/светлый режим','accent':'Цветовые темы','notify':'Уведомления чата',
  'economy':'Экономия энергии','perf':'Монитор экрана','saved':'Быстрый доступ',
  'tasks':'Задачи','notes':'Заметки','cards':'Карточки','convert':'Конвертер',
  'darkvalue':'Тёмный','lightvalue':'Светлый','blue':'Синий','violet':'Фиолетовый','green':'Зелёный',
  'mute':'Заглушить/включить чат','economy_button':'Меньше анимаций',
  'monitor':'Показать метрики','saved_button':'Открыть Избранное',
  'task':'Новая задача','note':'Новая заметка','front':'Вопрос','back':'Ответ',
  'add':'Добавить','delete':'Удалить','done':'Готово','undo':'Вернуть','answer':'Показать ответ',
  'value':'Значение','units':'Единицы','calculate':'Конвертировать',
  'sample':'Загруженные тексты','uptime':'Секунды после открытия',
  'error':'Неверные данные или недоступная операция'}
};
String _t(String s)=>(_strings[AppLanguage.code]??_strings['bg']!)[s]??s;
const _labels=<String,String>{
 'legacy-017':'dark','legacy-018':'accent','legacy-019':'notify',
 'legacy-020':'economy','legacy-022':'perf','legacy-026':'saved',
 'legacy-042':'tasks','legacy-043':'notes','legacy-097':'cards','legacy-099':'convert'
};

class TenPackSheet extends StatefulWidget {
 const TenPackSheet({super.key,required this.controller,required this.chatId});
 final TelegramController controller;
 final String chatId;
 @override
 State<TenPackSheet> createState()=>_TenPackSheetState();
}
class _TenPackSheetState extends State<TenPackSheet> {
 final task=TextEditingController(),note=TextEditingController(),
  front=TextEditingController(),back=TextEditingController(),
  value=TextEditingController();
 final timer=Stopwatch()..start();
 final revealed=<int>{};
 String unit='km-mi',output='',monitor='',message='';
 bool get allowed=>widget.controller.builtinAllowed(widget.chatId);
 TenPackStore get store=>widget.controller.tenPack;
 @override
 void dispose(){
  task.dispose();note.dispose();front.dispose();back.dispose();value.dispose();
  timer.stop();super.dispose();
 }
 void _act(void Function() action){
  if(!allowed)return;
  try{action();setState(()=>message='');}
  catch(_){setState(()=>message=_t('error'));}
 }
 @override
 Widget build(BuildContext context)=>AnimatedBuilder(
  animation:widget.controller,
  builder:(context,_) {
   final ready=allowed;
   final entries=<Widget>[];
   for(final id in TenPackStore.ids){
    entries.add(SwitchListTile(
     key:Key('ten-pack-grant-'+id),title:Text(_t(_labels[id]!)),
     value:ready&&store.enabled(id),
     onChanged:ready?(bool enabled)=>_act((){
      widget.controller.setTenPackEnabled(widget.chatId,id,enabled);
     }):null));
   }
   if(ready&&store.enabled('legacy-017')){
    entries.add(DropdownButton<String>(
     key:const Key('ten-pack-theme'),value:store.theme,isExpanded:true,
     items:const ['dark','light'].map((v)=>DropdownMenuItem(
      value:v,child:Text(v=='dark'?_t('darkvalue'):_t('lightvalue')))).toList(),
     onChanged:(v){if(v!=null)_act((){
      store.setTheme(v);widget.controller.refreshTenPackTheme();
     });}));
   }
   if(ready&&store.enabled('legacy-018')){
    entries.add(DropdownButton<String>(
     key:const Key('ten-pack-accent'),value:store.accent,isExpanded:true,
     items:TenPackStore.accents.map((v)=>DropdownMenuItem(value:v,child:Text(_t(v)))).toList(),
     onChanged:(v){if(v!=null)_act((){
      store.setAccent(v);widget.controller.refreshTenPackTheme();
     });}));
   }
   if(ready&&store.enabled('legacy-019')){
    entries.add(OutlinedButton(
     key:const Key('ten-pack-mute'),onPressed:()=>_act((){
      widget.controller.toggleMuted(widget.chatId);
     }),child:Text(_t('mute'))));
   }
   if(ready&&store.enabled('legacy-020')){
    entries.add(SwitchListTile(
     key:const Key('ten-pack-economy'),title:Text(_t('economy_button')),
     value:store.economy,onChanged:(v)=>_act((){
      store.setEconomy(v);widget.controller.refreshTenPackTheme();
     })));
   }
   if(ready&&store.enabled('legacy-022')){
    entries.add(OutlinedButton(
     key:const Key('ten-pack-monitor'),onPressed:()=>_act((){
      monitor=_t('sample')+': '+widget.controller.builtinLoadedText(widget.chatId).length.toString()+
        ' · '+_t('uptime')+': '+timer.elapsed.inSeconds.toString();
     }),child:Text(_t('monitor'))));
    if(monitor.isNotEmpty)entries.add(Text(monitor,key:const Key('ten-pack-monitor-result')));
   }
   if(ready&&store.enabled('legacy-026')){
    entries.add(OutlinedButton(
     key:const Key('ten-pack-saved'),onPressed:()=>_act((){
      widget.controller.openSavedMessages();
     }),child:Text(_t('saved_button'))));
   }
   if(ready&&store.enabled('legacy-042')){
    entries.add(TextField(key:const Key('ten-pack-task-input'),
      controller:task,maxLength:160,decoration:InputDecoration(labelText:_t('task'))));
    entries.add(OutlinedButton(
     key:const Key('ten-pack-task-add'),onPressed:()=>_act((){
      store.addTask(task.text);task.clear();
     }),child:Text(_t('add'))));
    for(final item in store.tasks){
     entries.add(ListTile(key:Key('ten-pack-task-'+item.id.toString()),
      title:Text(item.text),subtitle:Text(item.done?_t('done'):''),
      trailing:Wrap(mainAxisSize:MainAxisSize.min,children:[
       IconButton(icon:const Icon(Icons.check_circle_outline),
        tooltip:item.done?_t('undo'):_t('done'),
        onPressed:()=>_act(()=>store.toggleTask(item.id))),
       IconButton(icon:const Icon(Icons.delete_outline),tooltip:_t('delete'),
        onPressed:()=>_act(()=>store.remove('tasks',item.id)))])));
    }
   }
   if(ready&&store.enabled('legacy-043')){
    entries.add(TextField(key:const Key('ten-pack-note-input'),
     controller:note,maxLength:300,maxLines:2,
     decoration:InputDecoration(labelText:_t('note'))));
    entries.add(OutlinedButton(
     key:const Key('ten-pack-note-add'),onPressed:()=>_act((){
      store.addNote(note.text);note.clear();
     }),child:Text(_t('add'))));
    for(final item in store.notes){
     entries.add(ListTile(key:Key('ten-pack-note-'+item.id.toString()),
      title:Text(item.text),
      trailing:IconButton(icon:const Icon(Icons.delete_outline),tooltip:_t('delete'),
       onPressed:()=>_act(()=>store.remove('notes',item.id)))));
    }
   }
   if(ready&&store.enabled('legacy-097')){
    entries.add(TextField(key:const Key('ten-pack-front-input'),
     controller:front,maxLength:120,decoration:InputDecoration(labelText:_t('front'))));
    entries.add(TextField(key:const Key('ten-pack-back-input'),
     controller:back,maxLength:120,decoration:InputDecoration(labelText:_t('back'))));
    entries.add(OutlinedButton(
     key:const Key('ten-pack-card-add'),onPressed:()=>_act((){
      store.addCard(front.text,back.text);front.clear();back.clear();
     }),child:Text(_t('add'))));
    for(final item in store.cards){
     entries.add(ListTile(key:Key('ten-pack-card-'+item.id.toString()),
      title:Text(item.text),
      subtitle:revealed.contains(item.id)?Text(item.extra):null,
      trailing:Wrap(mainAxisSize:MainAxisSize.min,children:[
       IconButton(icon:const Icon(Icons.visibility_outlined),tooltip:_t('answer'),
        onPressed:()=>setState((){
         if(!revealed.add(item.id))revealed.remove(item.id);
        })),
       IconButton(icon:const Icon(Icons.delete_outline),tooltip:_t('delete'),
        onPressed:()=>_act((){
         revealed.remove(item.id);store.remove('cards',item.id);
        }))])));
    }
   }
   if(ready&&store.enabled('legacy-099')){
    entries.add(TextField(key:const Key('ten-pack-unit-value'),
     controller:value,maxLength:30,keyboardType:TextInputType.number,
     decoration:InputDecoration(labelText:_t('value'))));
    entries.add(DropdownButton<String>(
     value:unit,isExpanded:true,
     items:TenPackStore.units.map((x)=>DropdownMenuItem(value:x,child:Text(x))).toList(),
     onChanged:(v)=>setState(()=>unit=v??unit)));
    entries.add(OutlinedButton(key:const Key('ten-pack-convert'),
     onPressed:()=>_act((){
      output=TenPackStore.convert(value.text,unit);
     }),child:Text(_t('calculate'))));
    if(output.isNotEmpty)entries.add(SelectableText(output,key:const Key('ten-pack-unit-result')));
   }
   return SafeArea(child:Padding(
    padding:EdgeInsets.fromLTRB(12,12,12,MediaQuery.viewInsetsOf(context).bottom+12),
    child:ListView(shrinkWrap:true,children:[
     Text(_t('title'),style:Theme.of(context).textTheme.titleLarge),
     Text(ready?_t('hint'):_t('locked')),
     ...entries,
     if(message.isNotEmpty)Text(message,key:const Key('ten-pack-error'))
    ]),
   ));
  });
}
