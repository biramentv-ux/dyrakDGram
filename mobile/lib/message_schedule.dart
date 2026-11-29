// One-time Telegram scheduling. No local timers, paid features or Ghost claims.
class MessageSchedule {
  static Map<String,dynamic> options(DateTime at,{DateTime? now}) {
    final unix=at.millisecondsSinceEpoch ~/ 1000;
    final current=(now ?? DateTime.now()).millisecondsSinceEpoch ~/ 1000;
    if(unix<current+60 || unix>current+367*86400 || unix>2147483647) {
      throw const FormatException('Schedule must be between 60 seconds and 367 days ahead.');
    }
    return {
      '@type':'messageSendOptions',
      'scheduling_state':{
        '@type':'messageSchedulingStateSendAtDate',
        'send_date':unix,
        'repeat_period':0,
      }
    };
  }
}
