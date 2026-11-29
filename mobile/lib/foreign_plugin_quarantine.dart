// Foreign exDesktop plugins are imported for inspection ONLY. No Python
// interpreter, hooks, dynamic code execution or TDLib capabilities here.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:archive/archive.dart';
import 'package:crypto/crypto.dart';
import 'package:file_picker/file_picker.dart';

class ForeignReport {
  const ForeignReport({required this.id, required this.name,
    required this.version, required this.format, required this.sha256,
    required this.bytes});
  final String id, name, version, format, sha256;
  final int bytes;
  bool get executionPermitted => false;
  String get status => 'quarantined';
  Map<String, dynamic> toJson() => {
    'id':id,'name':name,'version':version,'format':format,
    'sha256':sha256,'bytes':bytes,'status':status,'execution_permitted':false,
  };
  static ForeignReport fromJson(Map<String,dynamic> m) {
    final hash=m['sha256'];
    if(m['status']!='quarantined' || m['execution_permitted']!=false ||
        hash is! String || !RegExp(r'^[a-f0-9]{64}$').hasMatch(hash) ||
        m['bytes'] is! int || m['bytes']<=0 || m['bytes']>ForeignInspector.maxBytes ||
        m['id'] is! String || m['name'] is! String ||
        m['version'] is! String || m['format'] is! String) {
      throw const FormatException('Invalid quarantine metadata');
    }
    return ForeignReport(id:m['id'],name:m['name'],version:m['version'],
      format:m['format'],sha256:hash,bytes:m['bytes']);
  }
}

class ForeignInspector {
  static const maxBytes = 8*1024*1024, maxEntries = 128;
  static const maxUnpacked = 16*1024*1024;
  static final idPattern=RegExp(r'^[a-zA-Z][a-zA-Z0-9_-]{2,63}$');
  static String formatOf(String name) {
    final lower=name.toLowerCase();
    if(lower.endsWith('.plugin'))return 'plugin';
    if(lower.endsWith('.elyx')||lower.endsWith('.elyx.zip'))return 'elyx';
    if(lower.endsWith('.eaf')||lower.endsWith('.eaf.zip'))return 'eaf';
    throw const FormatException('Expected .plugin, .elyx or .eaf');
  }
  static String? scalar(String raw) {
    var s=raw.trim();
    if(s.length>=2 && ((s.startsWith('"')&&s.endsWith('"')) ||
        (s.startsWith("'")&&s.endsWith("'")))) {
      s=s.substring(1,s.length-1);
    }
    if(s.isEmpty||s.runes.length>128||s.contains(r'\')||
       s.contains('#')||s.runes.any((c)=>c<32||c==127)) { return null; }
    return s;
  }
  static String? pythonField(String source,String field) {
    for(final line in const LineSplitter().convert(source)) {
      if(!line.startsWith(field))continue;
      final eq=line.indexOf('=');
      if(eq<0||line.substring(0,eq).trim()!=field)continue;
      final value=line.substring(eq+1).trim();
      if(!value.startsWith("'")&&!value.startsWith('"'))return null;
      return scalar(value);
    }
    return null;
  }
  static String? metadata(Uint8List data,String name,String field) {
    final raw=utf8.decode(data,allowMalformed:false).replaceFirst('\uFEFF','');
    if(name.endsWith('.json')) {
      final map=jsonDecode(raw);
      if(map is! Map)return null;
      final result=map[field];
      return result is String ? scalar(result) : null;
    }
    for(final line in const LineSplitter().convert(raw)) {
      if(line.startsWith(' ')||line.startsWith('\t')||line.startsWith('#'))continue;
      final colon=line.indexOf(':');
      if(colon<0||line.substring(0,colon).trim()!=field)continue;
      return scalar(line.substring(colon+1));
    }
    return null;
  }
  static ForeignReport inspect(String name,Uint8List bytes) {
    final format=formatOf(name);
    if(bytes.isEmpty||bytes.lengthInBytes>maxBytes){
      throw const FormatException('Package size must be 1..8 MiB');
    }
    String id,title,version;
    if(format=='plugin') {
      if(bytes.lengthInBytes>512*1024)throw const FormatException('Python plugin too large');
      final source=utf8.decode(bytes,allowMalformed:false);
      if(source.contains('\x00')||!source.contains('BasePlugin')){
        throw const FormatException('Not an exDesktop Python plugin');
      }
      id=pythonField(source,'__id__')??'';
      title=pythonField(source,'__name__')??id;
      version=pythonField(source,'__version__')??'1.0';
    } else {
      // Use lazy ZIP decode, validate central directory sizes/paths BEFORE
      // accessing any compressed metadata bytes. Never extract files.
      final zipped=ZipDecoder().decodeBytes(bytes,verify:false);
      if(zipped.isEmpty||zipped.length>maxEntries) {
        throw const FormatException('ZIP entry count limit');
      }
      final byName=<String,ArchiveFile>{};
      var total=0;
      for(final file in zipped) {
        final path=file.name;
        if(path.isEmpty||path.startsWith('/')||path.contains('\\')||
            path.contains(':')||path.split('/').contains('..')||
            file.isSymbolicLink) {
          throw const FormatException('Unsafe/duplicate ZIP entry');
        }
        final key=path.toLowerCase();
        if(byName.containsKey(key))throw const FormatException('Duplicate ZIP path');
        total+=file.size;
        if(file.size>maxBytes||total>maxUnpacked) {
          throw const FormatException('ZIP uncompressed quota exceeded');
        }
        byName[key]=file;
      }
      Uint8List readMeta(String path){
        final f=byName[path.toLowerCase()];
        if(f==null||!f.isFile||f.size>64*1024){
          throw const FormatException('Missing/suspicious ZIP metadata');
        }
        final read=f.readBytes();
        if(read==null||read.length>64*1024){
          throw const FormatException('Unreadable ZIP metadata');
        }
        return read;
      }
      final ref=['refmap.yaml','refmap.yml','refmap.json']
          .where(byName.containsKey).firstOrNull;
      if(ref==null)throw const FormatException('Missing refmap');
      final map=readMeta(ref);
      final entry=metadata(map,ref,'main')??'main.py';
      final meta=metadata(map,ref,'metainfo')??
          ['metainfo.yaml','metainfo.yml','metainfo.json']
          .where(byName.containsKey).firstOrNull;
      if(meta==null||!entry.endsWith('.py')||
          !byName.containsKey(entry.toLowerCase())||!byName.containsKey(meta.toLowerCase())){
        throw const FormatException('Missing declared Elyx/EAF entrypoints');
      }
      final bytesMeta=readMeta(meta);
      id=metadata(bytesMeta,meta,'id')??'';
      title=metadata(bytesMeta,meta,'name')??id;
      version=metadata(bytesMeta,meta,'version')??'1.0';
    }
    if(!idPattern.hasMatch(id)||title.isEmpty||title.runes.length>96||
        version.isEmpty||version.runes.length>32) {
      throw const FormatException('Invalid exDesktop metadata');
    }
    return ForeignReport(id:id,name:title,version:version,
      format:format,sha256:sha256.convert(bytes).toString(),bytes:bytes.lengthInBytes);
  }
}

class ForeignQuarantine {
  Directory? _dir;
  int _epoch=0;
  final Map<String,ForeignReport> _reports={};
  List<ForeignReport> get reports=>List.unmodifiable(_reports.values);
  void clear(){_epoch++;_dir=null;_reports.clear();}
  static Future<void> safeDir(Directory d) async {
    final kind=await FileSystemEntity.type(d.path,followLinks:false);
    if(kind==FileSystemEntityType.notFound){
      await d.create(recursive:true);
    } else if(kind!=FileSystemEntityType.directory){
      throw const FileSystemException('Unsafe quarantine path');
    }
    if(await FileSystemEntity.type(d.path,followLinks:false)!=FileSystemEntityType.directory){
      throw const FileSystemException('Invalid quarantine path');
    }
  }
  Future<void> load(String root,String environment,{required String accountId}) async {
    if(environment!='production'&&environment!='test')throw ArgumentError('Unknown environment');
    if(!RegExp(r'^[1-9][0-9]{0,18}$').hasMatch(accountId)){
      throw ArgumentError('Verified Telegram account required');
    }
    clear();
    final epoch=_epoch,sep=Platform.pathSeparator;
    final directories=[
      Directory('$root${sep}extensions'),
      Directory('$root${sep}extensions${sep}foreign-quarantine'),
      Directory('$root${sep}extensions${sep}foreign-quarantine$sep$environment'),
      Directory('$root${sep}extensions${sep}foreign-quarantine$sep$environment$sep$accountId')
    ];
    for(final d in directories) { await safeDir(d); }
    final target=directories.last;
    final found=<String,ForeignReport>{};
    await for(final item in target.list(followLinks:false)){
      final kind=await FileSystemEntity.type(item.path,followLinks:false);
      if(kind==FileSystemEntityType.link)throw const FileSystemException('Symlinked package');
      if(item is! File||!item.path.endsWith('.json'))continue;
      if(found.length>=32)throw const FormatException('Too many quarantined packages');
      final sha=item.uri.pathSegments.last.replaceFirst(RegExp(r'\.json$'),'');
      if(!RegExp(r'^[a-f0-9]{64}$').hasMatch(sha)||await item.length()>4096){
        throw const FormatException('Unsafe package metadata');
      }
      final data=jsonDecode(await item.readAsString());
      if(data is! Map<String,dynamic>)throw const FormatException('Invalid quarantine data');
      final report=ForeignReport.fromJson(data);
      final archive=File('${target.path}$sep$sha.package');
      if(report.sha256!=sha||await FileSystemEntity.type(archive.path,followLinks:false)!=
          FileSystemEntityType.file||await archive.length()!=report.bytes){
        throw const FormatException('Quarantine package/metadata mismatch');
      }
      found[sha]=report;
    }
    if(epoch!=_epoch)throw StateError('Telegram session changed');
    _reports.addAll(found);
    _dir=target;
  }
  Future<ForeignReport?> importFromPicker() async {
    final e=_epoch;
    final file=await FilePicker.pickFile(type:FileType.custom,
      allowedExtensions:const ['plugin','elyx','eaf','zip']);
    if(file==null)return null;
    final size=file.lengthSync()??await file.length();
    if(size==null||size<=0||size>ForeignInspector.maxBytes){
      throw const FormatException('Package size must be 1..8 MiB');
    }
    final bytes=await file.readAsBytes();
    if(_epoch!=e)throw StateError('Telegram session changed');
    return importBytes(file.name,bytes,epoch:e);
  }
  Future<ForeignReport> importBytes(String filename,Uint8List bytes,{int? epoch}) async {
    final report=ForeignInspector.inspect(filename,bytes);
    final target=_dir;
    if(target==null||(epoch!=null&&epoch!=_epoch))throw StateError('No active account');
    if(_reports.length>=32)throw const FormatException('Quarantine full');
    if(_reports.containsKey(report.sha256))throw const FormatException('Already quarantined');
    await safeDir(target);
    final sep=Platform.pathSeparator;
    final pkg=File('${target.path}$sep${report.sha256}.package');
    final meta=File('${target.path}$sep${report.sha256}.json');
    await pkg.create(exclusive:true);
    try{
      await pkg.writeAsBytes(bytes,flush:true);
      await meta.create(exclusive:true);
      await meta.writeAsString(jsonEncode(report.toJson()),flush:true);
      if(epoch!=null&&epoch!=_epoch)throw StateError('Session changed');
      _reports[report.sha256]=report;
    }catch(_){
      if(await pkg.exists())await pkg.delete();
      if(await meta.exists())await meta.delete();
      rethrow;
    }
    return report;
  }
  Future<void> remove(String hash) async {
    final target=_dir;
    if(target==null||!_reports.containsKey(hash)||!
        RegExp(r'^[a-f0-9]{64}$').hasMatch(hash)) {
      throw StateError('Unknown package');
    }
    final sep=Platform.pathSeparator;
    final pkg=File('${target.path}$sep$hash.package');
    final meta=File('${target.path}$sep$hash.json');
    if(await FileSystemEntity.type(pkg.path,followLinks:false)!=FileSystemEntityType.file ||
        await FileSystemEntity.type(meta.path,followLinks:false)!=FileSystemEntityType.file){
      throw const FileSystemException('Unsafe package path');
    }
    await pkg.delete();
    await meta.delete();
    _reports.remove(hash);
  }
}
).hasMatch(hash)){ throw StateError('Unknown package'); }
    final sep=Platform.pathSeparator;
    final pkg=File('${target.path}$sep$hash.package');
    final meta=File('${target.path}$sep$hash.json');
    if(await FileSystemEntity.type(pkg.path,followLinks:false)!=FileSystemEntityType.file ||
        await FileSystemEntity.type(meta.path,followLinks:false)!=FileSystemEntityType.file){
      throw const FileSystemException('Unsafe package path');
    }
    await pkg.delete();
    await meta.delete();
    _reports.remove(hash);
  }
}
