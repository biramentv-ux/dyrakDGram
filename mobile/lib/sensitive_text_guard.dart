// Local-only, opt-in warning heuristic. Never records or uploads text.
class SensitiveTextGuard {
  static final patterns = <String,RegExp>{
    'private_key':RegExp(r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'),
    'api_token':RegExp(r'\b(?:sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AIza[0-9A-Za-z_-]{30,})\b'),
    'telegram_bot_token':RegExp(r'\b\d{7,12}:[A-Za-z0-9_-]{30,}\b'),
    'password_assignment':RegExp(r'\b(?:password|passwd|passphrase)\s*[:=]\s*\S{6,}',caseSensitive:false),
  };
  static List<String> categories(String value) {
    if(value.length>32768)return const <String>[];
    return [for(final entry in patterns.entries)
      if(entry.value.hasMatch(value))entry.key];
  }
  static bool flagged(String text)=>categories(text).isNotEmpty;
}
