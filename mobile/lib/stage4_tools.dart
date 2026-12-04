// Trusted in-memory stage-four tools, no Telegram API, persistence,
// network, native background services, card/payment capture or external plugins.
class LocalExpense {
  const LocalExpense(this.id,this.name,this.cents);
  final int id,cents;
  final String name;
}
class LocalHabit {
  LocalHabit(this.id,this.name);
  final int id;
  final String name;
  List<String> days=<String>[];
}
class LocalBudgetSummary {
 const LocalBudgetSummary(this.budget,this.spent,this.remaining,this.count);
 final int? budget,remaining;
 final int spent,count;
}
class Stage4Tools {
 static const ids=<String>[
  'legacy-044','legacy-085','legacy-091','legacy-092',
  'legacy-096','legacy-100','legacy-103','legacy-105'
 ];
 static const titles=<String,List<String>>{
  'bg':['Текстов редактор','Шеги','Бюджет','Разходи',
   'Учене на думи','Речник','Напомняне за вода','Навици'],
  'en':['Text editor','Jokes','Budget','Expenses',
   'Word practice','Dictionary','Water reminder','Habits'],
  'ru':['Текстовый редактор','Шутки','Бюджет','Расходы',
   'Изучение слов','Словарь','Напоминание о воде','Привычки'],
 };
 static const words=<Map<String,String>>[
  {'en':'hello','bg':'здравей','ru':'привет'},
  {'en':'thank you','bg':'благодаря','ru':'спасибо'},
  {'en':'please','bg':'моля','ru':'пожалуйста'},
  {'en':'water','bg':'вода','ru':'вода'},
  {'en':'message','bg':'съобщение','ru':'сообщение'},
  {'en':'friend','bg':'приятел','ru':'друг'},
  {'en':'music','bg':'музика','ru':'музыка'},
  {'en':'computer','bg':'компютър','ru':'компьютер'},
  {'en':'morning','bg':'сутрин','ru':'утро'},
  {'en':'night','bg':'нощ','ru':'ночь'},
  {'en':'health','bg':'здраве','ru':'здоровье'},
  {'en':'time','bg':'време','ru':'время'},
 ];
 static const jokes=<String,List<String>>{
  'bg':['Компютърът поиска почивка. Дадох му режим на заспиване.',
   'Програмистът си легнал рано. Времето за компилация не било съгласно.',
   'Писах списък със задачи. Сега имам задача да го намеря.',
   'Телефонът ми е умен. Батерията още не е убедена.'],
  'en':['My computer asked for a break. I put it to sleep.',
   'The programmer went to bed early. The compiler disagreed.',
   'I wrote a task list. Finding the list is now a task.',
   'My phone is smart. Its battery is unconvinced.'],
  'ru':['Компьютер попросил отдых. Я отправил его в сон.',
   'Программист лёг рано. Компилятор был против.',
   'Я написал список дел. Теперь надо его найти.',
   'Телефон умный. Батарея сомневается.']
 };
 final _grants=<String>{};
 String document='';
 int budgetCents=0,waterInterval=0,counter=0,jokeIndex=0,quizIndex=0;
 int? waterDueAt;
 final _expenses=<LocalExpense>[];
 final _habits=<LocalHabit>[];
 bool enabled(String id)=>_grants.contains(id);
 void require(String id){if(!enabled(id))throw StateError('Stage-4 extension disabled');}
 void setEnabled(String id,bool enabled){
  if(!ids.contains(id))throw ArgumentError('Unknown extension');
  if(enabled){_grants.add(id);}else{
   _grants.remove(id);
   if(id=='legacy-044')document='';
   if(id=='legacy-091')budgetCents=0;
   if(id=='legacy-092')_expenses.clear();
   if(id=='legacy-103'){waterDueAt=null;waterInterval=0;}
   if(id=='legacy-105')_habits.clear();
  }
 }
 void reset(){
  _grants.clear();document='';budgetCents=0;waterInterval=0;
  waterDueAt=null;_expenses.clear();_habits.clear();
  counter=0;jokeIndex=0;quizIndex=0;
 }
 static String limitedText(String raw,int max){
  if(raw.trim().isEmpty || raw.runes.length>max ||
    RegExp(r'[\x00-\x1f\x7f]').hasMatch(raw)){
   throw const FormatException('Invalid local text');
  }
  return raw.trim();
 }
 void setDocument(String content){
  require('legacy-044');
  if(content.runes.length>6000 ||
   RegExp(r'[\x00-\x08\x0b-\x1f\x7f]').hasMatch(content)){
   throw const FormatException('Invalid text document');
  }
  document=content;
 }
 static int moneyToCents(String input){
  if(!RegExp(r'^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$').hasMatch(input)){
   throw const FormatException('Invalid amount');
  }
  final parts=input.split('.');
  final cents=int.parse(parts.first)*100+
    int.parse(parts.length==2?parts.last.padRight(2,'0'):'0');
  if(cents<0||cents>10000000000)throw const FormatException('Amount too large');
  return cents;
 }
 static String centsToText(int cents){
  if(cents.abs()>10000000000)throw const FormatException('Amount out of bounds');
  final sign=cents<0?'-':'';
  final value=cents.abs();
  return sign+(value ~/ 100).toString()+'.'+(value%100).toString().padLeft(2,'0');
 }
 void setBudget(String input){require('legacy-091');budgetCents=moneyToCents(input);}
 void addExpense(String name,String amount){
  require('legacy-092');
  if(_expenses.length>=64)throw StateError('Expense limit');
  final cents=moneyToCents(amount);
  if(cents==0)throw const FormatException('Zero expense');
  if(_expenses.fold<int>(0,(sum,item)=>sum+item.cents)+cents>10000000000){
   throw const FormatException('Total expense limit');
  }
  final title=limitedText(name,80);
  _expenses.add(LocalExpense(++counter,title,cents));
 }
 void removeExpense(int id){
  require('legacy-092');
  final index=_expenses.indexWhere((e)=>e.id==id);
  if(index<0)throw StateError('Missing expense');
  _expenses.removeAt(index);
 }
 List<LocalExpense> get expenses=>List.unmodifiable(_expenses);
 LocalBudgetSummary budgetSummary(){
  if(!enabled('legacy-091')&&!enabled('legacy-092'))throw StateError('Finance disabled');
  final spent=enabled('legacy-092')?
    _expenses.fold<int>(0,(sum,item)=>sum+item.cents):0;
  final budget=enabled('legacy-091')?budgetCents:null;
  return LocalBudgetSummary(budget,spent,budget==null?null:budget-spent,
    enabled('legacy-092')?_expenses.length:0);
 }
 static Map<String,String>? lookupWord(String word){
  final key=limitedText(word,50).toLowerCase();
  for(final row in words){
   if(row.values.any((v)=>v.toLowerCase()==key))return row;
  }
  return null;
 }
 static Map<String,String> wordQuiz(int index,String locale){
  if(index<0||index>=words.length)throw RangeError.index(index,words);
  final value=words[index];
  return {'prompt':value['en']!,'answer':value[locale]??value['bg']!};
 }
 static bool checkAnswer(String entered,String expected){
  if(entered.runes.length>80)throw const FormatException('Long answer');
  return entered.trim().toLowerCase()==expected.trim().toLowerCase();
 }
 static String jokeAt(int index,String locale){
  if(index<0)throw RangeError('Bad joke index');
  final list=jokes[locale]??jokes['bg']!;
  return list[index%list.length];
 }
 void scheduleWater(int minutes,{int? now}){
  require('legacy-103');
  if(minutes<5||minutes>240)throw const FormatException('Invalid interval');
  waterInterval=minutes;
  waterDueAt=(now??DateTime.now().millisecondsSinceEpoch)+minutes*60000;
 }
 ({bool scheduled,bool due,int? minutesLeft}) waterStatus({int? now}){
  require('legacy-103');
  final dueAt=waterDueAt;
  if(dueAt==null)return(scheduled:false,due:false,minutesLeft:null);
  final remaining=dueAt-(now??DateTime.now().millisecondsSinceEpoch);
  return(scheduled:true,due:remaining<=0,
    minutesLeft:remaining<=0?0:(remaining+59999)~/60000);
 }
 void addHabit(String text){
  require('legacy-105');
  if(_habits.length>=20)throw StateError('Habit limit');
  _habits.add(LocalHabit(++counter,limitedText(text,80)));
 }
 static String utcToday([DateTime? time])=>
  (time??DateTime.now()).toUtc().toIso8601String().substring(0,10);
 bool toggleHabit(int id,{String? day}){
  require('legacy-105');
  final key=day??utcToday();
  if(!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(key)){
   throw const FormatException('Invalid date');
  }
  LocalHabit? row;
  for(final item in _habits){if(item.id==id){row=item;break;}}
  if(row==null)throw StateError('Missing habit');
  final i=row.days.indexOf(key);
  if(i>=0){row.days.removeAt(i);return false;}
  row.days.add(key);
  if(row.days.length>31){row.days=row.days.sublist(row.days.length-31);}
  return true;
 }
 void removeHabit(int id){
  require('legacy-105');
  final ix=_habits.indexWhere((x)=>x.id==id);
  if(ix<0)throw StateError('Missing habit');
  _habits.removeAt(ix);
 }
 List<LocalHabit> get habits=>List.unmodifiable(_habits);
}
