// Original offline-only warning heuristic. No storage, network or logging.
(function(root){
  "use strict";
  const patterns=[
    ["private_key",/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
    ["api_token",/\b(?:sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AIza[0-9A-Za-z_-]{30,})\b/],
    ["telegram_bot_token",/\b\d{7,12}:[A-Za-z0-9_-]{30,}\b/],
    ["password_assignment",/\b(?:password|passwd|passphrase)\s*[:=]\s*\S{6,}/i]
  ];
  function categories(value){
    if(typeof value!=="string" || value.length>32768)return[];
    return patterns.filter(([,re])=>re.test(value)).map(([category])=>category);
  }
  root.DyrakSensitiveTextGuard=Object.freeze({
    categories,
    flagged:value=>categories(value).length>0
  });
})(typeof window!=="undefined"?window:globalThis);
