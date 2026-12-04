// Read-only Flutter browser of all 105 historical catalog names.
// Viewing an entry never installs code or grants Telegram privileges.
import 'package:material_ui/material_ui.dart';
import 'app_i18n.dart';
import 'full_catalog_registry.dart';
const _words=<String,Map<String,String>>{
 'bg':{
  'title':'🧩 Всички 105 идеи за плъгини','hint':'Реалният статус се вижда долу. Запис в каталога не е инсталиран плъгин.',
  'search':'Търси име или номер','all':'Всички','source':'С реализация на ниво код',
  'planned':'За разработка','restricted':'Ограничени/без спецификация',
  'implemented':'Има изходен код','pending':'Не е реализиран','blocked':'Не може да се включи',
  'results':'Намерени'},
 'en':{
  'title':'🧩 All 105 plugin ideas','hint':'Real status shown. A catalog entry does not install code.',
  'search':'Search name or ID','all':'All','source':'Source implementations',
  'planned':'Not implemented','restricted':'Unavailable/undefined',
  'implemented':'Source implemented','pending':'Not implemented','blocked':'Unavailable',
  'results':'Results'},
 'ru':{
  'title':'🧩 Все 105 идей плагинов','hint':'Указан фактический статус. Запись каталога не устанавливает код.',
  'search':'Поиск имени или номера','all':'Все','source':'Реализован исходный код',
  'planned':'Ещё не реализовано','restricted':'Недоступно/без описания',
  'implemented':'Есть исходный код','pending':'Не реализовано','blocked':'Недоступно',
  'results':'Результаты'}
};
String _t(String key)=>(_words[AppLanguage.code]??_words['bg']!)[key]??key;
class FullCatalogSheet extends StatefulWidget {
 const FullCatalogSheet({super.key});
 @override
 State<FullCatalogSheet> createState()=>_FullCatalogSheetState();
}
class _FullCatalogSheetState extends State<FullCatalogSheet> {
 final search=TextEditingController();
 String kind='all';
 @override
 void dispose(){search.dispose();super.dispose();}
 @override
 Widget build(BuildContext context){
  final rows=FullCatalogRegistry.filter(search.text,kind:kind);
  return SafeArea(child:Padding(
    padding:EdgeInsets.fromLTRB(12,12,12,MediaQuery.viewInsetsOf(context).bottom+12),
    child:SizedBox(height:MediaQuery.sizeOf(context).height*0.68,
    child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
     Text(_t('title'),style:Theme.of(context).textTheme.titleLarge),
     Text(_t('hint')),
     TextField(key:const Key('full-catalog-search'),controller:search,maxLength:80,
      decoration:InputDecoration(labelText:_t('search')),
      onChanged:(_)=>setState((){})),
     DropdownButton<String>(
      key:const Key('full-catalog-filter'),value:kind,isExpanded:true,
      items:[for(final option in ['all','source','planned','restricted'])
       DropdownMenuItem(value:option,child:Text(_t(option)))],
      onChanged:(value)=>setState(()=>kind=value??'all')),
     Text([_t('results'),rows.length.toString(),'/105'].join(' '),
       key:const Key('full-catalog-count')),
     Expanded(child:ListView.builder(
      key:const Key('full-catalog-results'),
      itemCount:rows.length,
      itemBuilder:(context,index){
       final row=rows[index];
       final label=FullCatalogRegistry.restricted(row)?'blocked':
         row.hasSource?'implemented':'pending';
       return ListTile(key:Key('full-catalog-item-${row.id}'),
        dense:true,title:Text([row.id,row.name].join(' · ')),
        subtitle:Text([row.category,_t(label)].join(' · ')));
      })),
    ])),
  ));
 }
}
