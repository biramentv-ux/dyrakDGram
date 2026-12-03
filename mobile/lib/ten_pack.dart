// Trusted in-memory stage-three utilities. This has no Telegram, IO, storage,
// network, native permissions or background message-sending capabilities.
class TenPackEntry {
 const TenPackEntry(this.id,this.text,{this.extra='',this.done=false});
 final int id;
 final String text,extra;
 final bool done;
 TenPackEntry toggled()=>TenPackEntry(id,text,extra:extra,done:!done);
}

class TenPackStore {
 static const ids=<String>[
  'legacy-017','legacy-018','legacy-019','legacy-020','legacy-022',
  'legacy-026','legacy-042','legacy-043','legacy-097','legacy-099'
 ];
 static const accents=<String>['blue','violet','green'];
 static const units=<String>['km-mi','mi-km','kg-lb','lb-kg','c-f','f-c'];

 final _grants=<String>{};
 final _tasks=<TenPackEntry>[], _notes=<TenPackEntry>[], _cards=<TenPackEntry>[];
 int _counter=0;
 String theme='dark',accent='blue';
 bool economy=false;
 bool enabled(String id)=>_grants.contains(id);
 void setEnabled(String id,bool value){
  if(!ids.contains(id))throw ArgumentError('Unknown ten-pack ID');
  if(value){_grants.add(id);}else{
   _grants.remove(id);
   if(id=='legacy-042')_tasks.clear();
   if(id=='legacy-043')_notes.clear();
   if(id=='legacy-097')_cards.clear();
   if(id=='legacy-017')theme='dark';
   if(id=='legacy-018')accent='blue';
   if(id=='legacy-020')economy=false;
  }
 }
 void require(String id){if(!enabled(id))throw StateError('Feature disabled');}
 void reset(){
  _grants.clear();_tasks.clear();_notes.clear();_cards.clear();_counter=0;
  theme='dark';accent='blue';economy=false;
 }
 void setTheme(String mode){
  require('legacy-017');
  if(!const ['dark','light'].contains(mode))throw const FormatException('Unknown theme');
  theme=mode;
 }
 void setAccent(String value){
  require('legacy-018');
  if(!accents.contains(value))throw const FormatException('Unknown accent');
  accent=value;
 }
 void setEconomy(bool value){require('legacy-020');economy=value;}
 List<TenPackEntry> get tasks=>List.unmodifiable(_tasks);
 List<TenPackEntry> get notes=>List.unmodifiable(_notes);
 List<TenPackEntry> get cards=>List.unmodifiable(_cards);
 static String text(String raw,int limit){
  if(raw.trim().isEmpty || raw.runes.length>limit ||
    RegExp(r'[\x00-\x1f\x7f]').hasMatch(raw)){
   throw const FormatException('Invalid local text');
  }
  return raw.trim();
 }
 void addTask(String value){
  require('legacy-042');
  if(_tasks.length>=32)throw StateError('Task limit');
  _tasks.add(TenPackEntry(++_counter,text(value,160)));
 }
 void addNote(String value){
  require('legacy-043');
  if(_notes.length>=16)throw StateError('Note limit');
  _notes.add(TenPackEntry(++_counter,text(value,300)));
 }
 void addCard(String front,String back){
  require('legacy-097');
  if(_cards.length>=20)throw StateError('Flashcard limit');
  _cards.add(TenPackEntry(++_counter,text(front,120),extra:text(back,120)));
 }
 void toggleTask(int id){
  require('legacy-042');
  final index=_tasks.indexWhere((e)=>e.id==id);
  if(index<0)throw StateError('Unknown task');
  _tasks[index]=_tasks[index].toggled();
 }
 void remove(String collection,int id){
  final required={'tasks':'legacy-042','notes':'legacy-043','cards':'legacy-097'}[collection];
  if(required==null)throw ArgumentError('Unknown collection');
  require(required);
  final entries= switch(collection){
    'tasks'=>_tasks,'notes'=>_notes,'cards'=>_cards,_=>_tasks
  };
  final index=entries.indexWhere((e)=>e.id==id);
  if(index<0)throw StateError('Unknown item');
  entries.removeAt(index);
 }
 static String convert(String input,String unit){
  if(input.length>30 || !units.contains(unit) ||
   !RegExp(r'^\s*-?\d{1,8}(?:\.\d{1,4})?\s*$').hasMatch(input)){
   throw const FormatException('Invalid unit input');
  }
  final value=double.parse(input.trim());
  if(!value.isFinite || value.abs()>100000000)throw const FormatException('Input out of range');
  final double result;
  switch(unit){
   case 'km-mi':result=value*0.62137119223733;
   case 'mi-km':result=value/0.62137119223733;
   case 'kg-lb':result=value*2.2046226218488;
   case 'lb-kg':result=value/2.2046226218488;
   case 'c-f':result=value*9/5+32;
   case 'f-c':result=(value-32)*5/9;
   default:throw const FormatException('Unknown conversion');
  }
  if(!result.isFinite || result.abs()>1000000000)throw const FormatException('Result out of range');
  return result.toStringAsFixed(5).replaceFirst(RegExp(r'0+$'),'')
      .replaceFirst(RegExp(r'\.$'),'');
 }
}
