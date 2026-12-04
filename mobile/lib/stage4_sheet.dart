// Trusted Flutter UI for eight local, opt-in and ephemeral catalog features.
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'app_i18n.dart';
import 'stage4_tools.dart';
import 'telegram_controller.dart';
const _labels=<String,Map<String,String>>{
 'bg':{
  'title':'🧩 Етап 4 · 8 функции','hint':'Само текущата сесия. Без автоматично изпращане или съхранение.',
  'locked':'Избери разрешен обикновен чат.',
  'save':'Запази','joke':'Следваща шега','doc':'Локален текст',
  'budget':'Бюджет (100.00)','set':'Задай','expense':'Разход','amount':'Сума (5.20)',
  'add':'Добави','delete':'Изтрий','spent':'Изразходвано','remain':'Остава',
  'quiz':'Нова дума','answer':'Твоят превод','check':'Провери',
  'correct':'Правилно','wrong':'Опитай отново','word':'Потърси дума на BG/EN/RU',
  'search':'Потърси','notfound':'Няма я в малкия речник',
  'water':'Минути (5–240)','start':'Старт','refresh':'Провери',
  'due':'Време е за вода 💧','minutes':'Минути остават',
  'habit':'Нов навик','today':'За днес','completed':'Отметнато','notcompleted':'Не е отметнато',
  'error':'Невалидни данни или няма разрешение','done':'Само локално','empty':'Няма записи'},
 'en':{
  'title':'🧩 Stage 4 · Eight utilities','hint':'Session-only. No automatic sending or storage.',
  'locked':'Select an allowed normal chat.',
  'save':'Save','joke':'Next joke','doc':'Local text',
  'budget':'Budget (100.00)','set':'Set','expense':'Expense','amount':'Amount (5.20)',
  'add':'Add','delete':'Delete','spent':'Spent','remain':'Remaining',
  'quiz':'Next word','answer':'Your translation','check':'Check',
  'correct':'Correct','wrong':'Try again','word':'Look up BG/EN/RU word',
  'search':'Look up','notfound':'Not in the small dictionary',
  'water':'Minutes (5–240)','start':'Start','refresh':'Check',
  'due':'Time for water 💧','minutes':'Minutes remaining',
  'habit':'New habit','today':'Today','completed':'Completed','notcompleted':'Not completed',
  'error':'Invalid data or permission unavailable','done':'Locally only','empty':'No entries'},
 'ru':{
  'title':'🧩 Этап 4 · 8 инструментов','hint':'Только текущая сессия. Без автоотправки и хранения.',
  'locked':'Выберите доступный обычный чат.',
  'save':'Сохранить','joke':'Следующая шутка','doc':'Локальный текст',
  'budget':'Бюджет (100.00)','set':'Задать','expense':'Расход','amount':'Сумма (5.20)',
  'add':'Добавить','delete':'Удалить','spent':'Потрачено','remain':'Осталось',
  'quiz':'Новое слово','answer':'Ваш перевод','check':'Проверить',
  'correct':'Правильно','wrong':'Попробуйте ещё','word':'Поиск BG/EN/RU',
  'search':'Поиск','notfound':'Нет в небольшом словаре',
  'water':'Минуты (5–240)','start':'Начать','refresh':'Проверить',
  'due':'Время пить воду 💧','minutes':'Минут осталось',
  'habit':'Новая привычка','today':'Сегодня','completed':'Отмечено','notcompleted':'Не отмечено',
  'error':'Неверные данные или недоступное действие','done':'Только локально','empty':'Нет записей'}
};
String _t(String s)=>(_labels[AppLanguage.code]??_labels['bg']!)[s]??s;
class Stage4Sheet extends StatefulWidget {
 const Stage4Sheet({super.key,required this.controller,required this.chatId});
 final TelegramController controller;
 final String chatId;
 @override
 State<Stage4Sheet> createState()=>_Stage4SheetState();
}
class _Stage4SheetState extends State<Stage4Sheet> {
 final document=TextEditingController(),budget=TextEditingController(text:'0.00'),
  expense=TextEditingController(),amount=TextEditingController(),
  word=TextEditingController(),guess=TextEditingController(),
  water=TextEditingController(text:'30'),habit=TextEditingController();
 Timer? waterTimer;
 String result='',error='';
 bool get allowed=>widget.controller.builtinAllowed(widget.chatId);
 Stage4Tools get tool=>widget.controller.stage4Tools;
 @override
 void dispose(){
  waterTimer?.cancel();
  for(final field in [document,budget,expense,amount,word,guess,water,habit]){
   field.dispose();
  }
  super.dispose();
 }
 void mutate(String id,void Function() fn){
  if(!allowed||!tool.enabled(id))return;
  try{fn();setState(()=>error='');}catch(_){setState(()=>error=_t('error'));}
 }
 @override
 Widget build(BuildContext context)=>AnimatedBuilder(
  animation:widget.controller,
  builder:(context,_) {
   final ready=allowed;
   final entries=<Widget>[];
   for(var index=0;index<Stage4Tools.ids.length;index++){
    final id=Stage4Tools.ids[index];
    entries.add(SwitchListTile(key:Key('stage4-grant-$id'),
     title:Text((Stage4Tools.titles[AppLanguage.code]??Stage4Tools.titles['bg']!)[index]),
     value:ready&&tool.enabled(id),
     onChanged:ready?(value){
      if(!value&&id=='legacy-103'){waterTimer?.cancel();waterTimer=null;}
      try{
       widget.controller.setStage4Enabled(widget.chatId,id,value);
       setState(()=>error='');
      }catch(_){setState(()=>error=_t('error'));}
     }:null));
   }
   if(ready&&tool.enabled('legacy-044')){
    entries.add(TextField(key:const Key('stage4-document'),controller:document,
     maxLength:6000,maxLines:4,decoration:InputDecoration(labelText:_t('doc'))));
    entries.add(OutlinedButton(key:const Key('stage4-document-save'),
     onPressed:()=>mutate('legacy-044',(){tool.setDocument(document.text);}),
     child:Text(_t('save'))));
   }
   if(ready&&tool.enabled('legacy-085')){
    entries.add(Text(Stage4Tools.jokeAt(tool.jokeIndex,AppLanguage.code),
     key:const Key('stage4-joke-output')));
    entries.add(OutlinedButton(key:const Key('stage4-joke-next'),
     onPressed:()=>mutate('legacy-085',(){tool.jokeIndex++;}),
     child:Text(_t('joke'))));
   }
   if(ready&&tool.enabled('legacy-091')){
    entries.add(TextField(key:const Key('stage4-budget'),controller:budget,
     maxLength:12,keyboardType:TextInputType.number,
     decoration:InputDecoration(labelText:_t('budget'))));
    entries.add(OutlinedButton(key:const Key('stage4-budget-set'),
     onPressed:()=>mutate('legacy-091',(){tool.setBudget(budget.text);}),
     child:Text(_t('set'))));
   }
   if(ready&&tool.enabled('legacy-092')){
    entries.add(TextField(key:const Key('stage4-expense-name'),controller:expense,
     maxLength:80,decoration:InputDecoration(labelText:_t('expense'))));
    entries.add(TextField(key:const Key('stage4-expense-amount'),controller:amount,
     maxLength:12,keyboardType:TextInputType.number,
     decoration:InputDecoration(labelText:_t('amount'))));
    entries.add(OutlinedButton(key:const Key('stage4-expense-add'),
     onPressed:()=>mutate('legacy-092',(){
      tool.addExpense(expense.text,amount.text);expense.clear();amount.clear();
     }),child:Text(_t('add'))));
    for(final entry in tool.expenses){
     entries.add(ListTile(key:Key('stage4-expense-${entry.id}'),
      title:Text(entry.name),subtitle:Text(Stage4Tools.centsToText(entry.cents)),
      trailing:IconButton(icon:const Icon(Icons.delete_outline),
       tooltip:_t('delete'),onPressed:()=>mutate('legacy-092',(){
        tool.removeExpense(entry.id);
       }))));
    }
   }
   if(ready&&(tool.enabled('legacy-091')||tool.enabled('legacy-092'))){
    final sum=tool.budgetSummary();
    final remaining=sum.remaining==null?'':
      ' · ${_t('remain')}: ${Stage4Tools.centsToText(sum.remaining!)}';
    entries.add(Text('${_t('spent')}: ${Stage4Tools.centsToText(sum.spent)}$remaining',
      key:const Key('stage4-finance-summary')));
   }
   if(ready&&tool.enabled('legacy-096')){
    final q=Stage4Tools.wordQuiz(tool.quizIndex%Stage4Tools.words.length,AppLanguage.code);
    entries.add(Text('${q['prompt']!} → ${AppLanguage.code.toUpperCase()}'));
    entries.add(TextField(key:const Key('stage4-answer'),controller:guess,maxLength:80,
     decoration:InputDecoration(labelText:_t('answer'))));
    entries.add(OutlinedButton(key:const Key('stage4-answer-check'),
     onPressed:()=>mutate('legacy-096',(){
      result=Stage4Tools.checkAnswer(guess.text,q['answer']!)?_t('correct'):_t('wrong');
     }),child:Text(_t('check'))));
    entries.add(OutlinedButton(key:const Key('stage4-quiz-next'),
     onPressed:()=>mutate('legacy-096',(){
      tool.quizIndex++;result='';guess.clear();
     }),child:Text(_t('quiz'))));
   }
   if(ready&&tool.enabled('legacy-100')){
    entries.add(TextField(key:const Key('stage4-word'),controller:word,maxLength:50,
     decoration:InputDecoration(labelText:_t('word'))));
    entries.add(OutlinedButton(key:const Key('stage4-word-search'),
     onPressed:()=>mutate('legacy-100',(){
      final found=Stage4Tools.lookupWord(word.text);
      result=found==null?_t('notfound'):
       '${found['bg']!} · ${found['en']!} · ${found['ru']!}';
     }),child:Text(_t('search'))));
   }
   if(ready&&result.isNotEmpty){
    entries.add(Text(result,key:const Key('stage4-local-result')));
   }
   if(ready&&tool.enabled('legacy-103')){
    entries.add(TextField(key:const Key('stage4-water-minutes'),controller:water,
     maxLength:3,keyboardType:TextInputType.number,
     decoration:InputDecoration(labelText:_t('water'))));
    entries.add(OutlinedButton(key:const Key('stage4-water-start'),
     onPressed:()=>mutate('legacy-103',(){
      final value=int.parse(water.text);
      tool.scheduleWater(value);
      waterTimer?.cancel();
      waterTimer=Timer(Duration(minutes:value),(){
       if(!mounted||!allowed||!tool.enabled('legacy-103'))return;
       setState(()=>result=_t('due'));
      });
     }),child:Text(_t('start'))));
    final status=tool.waterStatus();
    entries.add(Text(!status.scheduled?_t('empty'):
      status.due?_t('due'):'${_t('minutes')}: ${status.minutesLeft}',
      key:const Key('stage4-water-status')));
    entries.add(OutlinedButton(key:const Key('stage4-water-check'),
     onPressed:()=>mutate('legacy-103',(){result='';}),
     child:Text(_t('refresh'))));
   }
   if(ready&&tool.enabled('legacy-105')){
    entries.add(TextField(key:const Key('stage4-habit-input'),controller:habit,maxLength:80,
     decoration:InputDecoration(labelText:_t('habit'))));
    entries.add(OutlinedButton(key:const Key('stage4-habit-add'),
     onPressed:()=>mutate('legacy-105',(){
      tool.addHabit(habit.text);habit.clear();
     }),child:Text(_t('add'))));
    for(final entry in tool.habits){
     final checked=entry.days.contains(Stage4Tools.utcToday());
     entries.add(ListTile(key:Key('stage4-habit-${entry.id}'),
      title:Text(entry.name),subtitle:Text(checked?_t('completed'):_t('notcompleted')),
      trailing:Row(mainAxisSize:MainAxisSize.min,children:[
       IconButton(icon:const Icon(Icons.check_circle_outline),tooltip:_t('today'),
        onPressed:()=>mutate('legacy-105',(){tool.toggleHabit(entry.id);})),
       IconButton(icon:const Icon(Icons.delete_outline),tooltip:_t('delete'),
        onPressed:()=>mutate('legacy-105',(){tool.removeHabit(entry.id);}))
      ])));
    }
   }
   return SafeArea(child:Padding(
    padding:EdgeInsets.fromLTRB(12,12,12,MediaQuery.viewInsetsOf(context).bottom+12),
    child:ListView(shrinkWrap:true,children:[
     Text(_t('title'),style:Theme.of(context).textTheme.titleLarge),
     Text(ready?_t('hint'):_t('locked')),
     ...entries,
     if(error.isNotEmpty)Text(error,key:const Key('stage4-error'))
    ])
   ));
  });
}
