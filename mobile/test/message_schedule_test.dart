import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:dyrakdgram_mobile/message_schedule.dart';
void main(){
  test('one-time scheduling follows shared desktop fixture boundaries',(){
    final spec=jsonDecode(File('../shared/message_schedule_vectors.json').readAsStringSync()) as Map<String,dynamic>;
    final start=spec['now_epoch_seconds'] as int;
    final now=DateTime.fromMillisecondsSinceEpoch(start*1000,isUtc:true);
    for(final row in spec['cases'] as List){
      final c=row as Map<String,dynamic>;
      final date=DateTime.fromMillisecondsSinceEpoch((start+(c['offset'] as int))*1000,isUtc:true);
      if(c['accepted']==true){
        final opt=MessageSchedule.options(date,now:now);
        final schedule=opt['scheduling_state'] as Map<String,dynamic>;
        expect(opt['@type'],'messageSendOptions');
        expect(schedule['@type'],'messageSchedulingStateSendAtDate');
        expect(schedule['send_date'],date.millisecondsSinceEpoch~/1000);
        expect(schedule['repeat_period'],0);
        expect(opt.keys,unorderedEquals(['@type','scheduling_state']));
      } else{
        expect(()=>MessageSchedule.options(date,now:now),throwsFormatException,reason:c['id'] as String);
      }
    }
  });
}
