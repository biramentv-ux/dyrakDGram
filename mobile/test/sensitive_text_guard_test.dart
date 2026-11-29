import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:dyrakdgram_mobile/sensitive_text_guard.dart';
void main(){
  test('offline draft patterns match desktop shared vectors',(){
    final fixtures=jsonDecode(File('../shared/sensitive_text_vectors.json').readAsStringSync()) as Map<String,dynamic>;
    for(final raw in fixtures['cases'] as List){
      final item=raw as Map<String,dynamic>;
      final actual=SensitiveTextGuard.categories(item['sample'] as String);
      expect(actual,orderedEquals((item['matches'] as List).cast<String>()),reason:item['id'] as String);
      expect(SensitiveTextGuard.flagged(item['sample'] as String),actual.isNotEmpty);
    }
  });
  test('false positive disclaimer and bounded input',(){
    expect(SensitiveTextGuard.flagged('password is a concept'),false);
    expect(SensitiveTextGuard.categories(List<String>.filled(32769,'a').join()),isEmpty);
  });
}
