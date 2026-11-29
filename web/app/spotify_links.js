// Independent safe Spotify share-link insertion. No API tokens, downloads or playback.
(function(root){
  "use strict";
  const kinds=new Set(["track","album","artist","playlist","episode","show"]);
  function normalizeSpotifyLink(input){
    if(typeof input!=="string" || input.length>1024 ||
       /[\x00-\x1f\x7f]/.test(input))throw new Error("Invalid Spotify URL");
    let parsed;
    try {parsed=new URL(input.trim());}
    catch {throw new Error("Invalid Spotify URL");}
    if(parsed.protocol!=="https:" || parsed.hostname!=="open.spotify.com" ||
       parsed.username || parsed.password || parsed.port) {
      throw new Error("Only official open.spotify.com HTTPS links are allowed");
    }
    const parts=parsed.pathname.split("/");
    if(parts.length!==3 || parts[0]!=="" || !kinds.has(parts[1]) ||
       !/^[a-zA-Z0-9]{22}$/.test(parts[2])){
      throw new Error("Unsupported Spotify content URL");
    }
    return "https://open.spotify.com/"+parts[1]+"/"+parts[2];
  }
  root.DyrakSpotifyLinks=Object.freeze({normalizeSpotifyLink});
})(typeof window!=="undefined"?window:globalThis);
