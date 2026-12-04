// Generated from shared/plugins/full_catalog_execution_plan.json.
// This is read-only metadata, not executable or installable plugin code.
class FullCatalogEntry {
  const FullCatalogEntry(this.id,this.name,this.category,this.lifecycle,this.stage,this.hasSource);
  final String id,name,category,lifecycle,stage;
  final bool hasSource;
}
class FullCatalogRegistry {
  static const all=<FullCatalogEntry>[
  FullCatalogEntry("legacy-001","MK_FuckPaymentsPlugin","core","server_enforced_not_implementable","not_applicable",false),
  FullCatalogEntry("legacy-002","FakePaymentInterceptorPlugin","core","server_enforced_not_implementable","not_applicable",false),
  FullCatalogEntry("legacy-003","UnlockStarsContentPlugin","core","server_enforced_not_implementable","not_applicable",false),
  FullCatalogEntry("legacy-004","LocalTelegramPremiumPlugin","core","server_enforced_not_implementable","not_applicable",false),
  FullCatalogEntry("legacy-005","SpotyDown","core","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-006","Message scheduling","utilities","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-007","Auto-reply","utilities","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-008","Message templates","utilities","existing_source","existing",true),
  FullCatalogEntry("legacy-009","Batch operations","utilities","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-010","Message search","utilities","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-011","Quick replies","utilities","existing_source","existing",true),
  FullCatalogEntry("legacy-012","Message filtering","utilities","existing_source","existing",true),
  FullCatalogEntry("legacy-013","Message statistics","utilities","existing_source","existing",true),
  FullCatalogEntry("legacy-014","Auto-cleanup","utilities","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-015","Backup manager","utilities","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-016","Import/export","utilities","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-017","Dark mode","utilities","existing_source","existing",true),
  FullCatalogEntry("legacy-018","Theme customizer","utilities","existing_source","existing",true),
  FullCatalogEntry("legacy-019","Notification manager","utilities","existing_source","existing",true),
  FullCatalogEntry("legacy-020","Power saving","utilities","existing_source","existing",true),
  FullCatalogEntry("legacy-021","Battery monitor","utilities","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-022","Performance monitor","utilities","existing_source","existing",true),
  FullCatalogEntry("legacy-023","Memory optimizer","utilities","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-024","Startup manager","utilities","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-025","System integration","utilities","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-026","Quick launch","utilities","existing_source","existing",true),
  FullCatalogEntry("legacy-027","Desktop shortcuts","utilities","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-028","File manager","utilities","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-029","Unspecified utility idea 24","utilities","requires_product_definition","definition_required",false),
  FullCatalogEntry("legacy-030","Unspecified utility idea 25","utilities","requires_product_definition","definition_required",false),
  FullCatalogEntry("legacy-031","Facebook","social","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-032","Twitter","social","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-033","Instagram","social","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-034","YouTube","social","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-035","TikTok","social","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-036","Reddit","social","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-037","LinkedIn","social","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-038","Pinterest","social","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-039","Snapchat","social","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-040","Discord","social","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-041","Calendar integration","productivity","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-042","Task manager","productivity","existing_source","existing",true),
  FullCatalogEntry("legacy-043","Note taking","productivity","existing_source","existing",true),
  FullCatalogEntry("legacy-044","Document editor","productivity","source_implemented_stage4","4",true),
  FullCatalogEntry("legacy-045","Spreadsheet viewer","productivity","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-046","Presentation viewer","productivity","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-047","PDF viewer","productivity","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-048","Code editor","productivity","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-049","Terminal emulator","productivity","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-050","System monitor","productivity","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-051","Audio player","multimedia","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-052","Video player","multimedia","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-053","Image editor","multimedia","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-054","GIF maker","multimedia","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-055","Screen recorder","multimedia","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-056","Voice recorder","multimedia","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-057","Audio converter","multimedia","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-058","Video converter","multimedia","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-059","Image converter","multimedia","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-060","Media organizer","multimedia","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-061","Message encryption","security","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-062","File encryption","security","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-063","VPN integration","security","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-064","Ad blocker","security","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-065","Tracker blocker","security","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-066","Privacy manager","security","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-067","Security auditor","security","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-068","Password manager","security","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-069","Two-factor authentication","security","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-070","Biometric authentication","security","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-071","Auto-responder","automation","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-072","Message scheduler","automation","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-073","Chat bot","automation","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-074","Workflow automation","automation","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-075","Macro recorder","automation","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-076","API tester","developer","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-077","WebSocket client","developer","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-078","HTTP client","developer","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-079","Code debugger","developer","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-080","Terminal","developer","high_risk_requires_security_design","7",false),
  FullCatalogEntry("legacy-081","Game center","entertainment","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-082","Emoji picker","entertainment","existing_source","existing",true),
  FullCatalogEntry("legacy-083","Sticker maker","entertainment","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-084","Meme generator","entertainment","planned_requires_individual_implementation","5",false),
  FullCatalogEntry("legacy-085","Joke generator","entertainment","source_implemented_stage4","4",true),
  FullCatalogEntry("legacy-086","News feed","news","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-087","Weather","news","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-088","Stocks","news","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-089","Cryptocurrency","news","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-090","Sports","news","external_provider_and_api_required","8",false),
  FullCatalogEntry("legacy-091","Budget tracker","finance","source_implemented_stage4","4",true),
  FullCatalogEntry("legacy-092","Expense manager","finance","source_implemented_stage4","4",true),
  FullCatalogEntry("legacy-093","Tax calculator","finance","planned_requires_individual_implementation","6",false),
  FullCatalogEntry("legacy-094","Investment tracker","finance","planned_requires_individual_implementation","6",false),
  FullCatalogEntry("legacy-095","Crypto wallet","finance","planned_requires_individual_implementation","6",false),
  FullCatalogEntry("legacy-096","Language learner","education","source_implemented_stage4","4",true),
  FullCatalogEntry("legacy-097","Flashcards","education","existing_source","existing",true),
  FullCatalogEntry("legacy-098","Calculator","education","existing_source","existing",true),
  FullCatalogEntry("legacy-099","Unit converter","education","existing_source","existing",true),
  FullCatalogEntry("legacy-100","Dictionary","education","source_implemented_stage4","4",true),
  FullCatalogEntry("legacy-101","Fitness tracker","health","planned_requires_individual_implementation","6",false),
  FullCatalogEntry("legacy-102","Meditation guide","health","planned_requires_individual_implementation","6",false),
  FullCatalogEntry("legacy-103","Water reminder","health","source_implemented_stage4","4",true),
  FullCatalogEntry("legacy-104","Sleep tracker","health","planned_requires_individual_implementation","6",false),
  FullCatalogEntry("legacy-105","Habit tracker","health","source_implemented_stage4","4",true),
  ];
  static bool restricted(FullCatalogEntry row)=>
    const ['server_enforced_not_implementable','needs_legal_or_platform_review',
      'requires_product_definition'].contains(row.lifecycle);
  static String category(FullCatalogEntry row){
    if(restricted(row))return 'restricted';
    return row.hasSource?'source':'planned';
  }
  static List<FullCatalogEntry> filter(String text,{String kind='all'}){
    if(text.runes.length>80||!const ['all','source','planned','restricted'].contains(kind)){
      throw const FormatException('Unsupported catalog filter');
    }
    final query=text.trim().toLowerCase();
    return List.unmodifiable(all.where((row)=>
      (kind=='all'||category(row)==kind) &&
      (query.isEmpty||row.id.contains(query)||row.name.toLowerCase().contains(query))));
  }
}
