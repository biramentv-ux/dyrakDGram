import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const sandbox={window:{},URL};
runInNewContext(readFileSync(new URL("../web/app/spotify_links.js",import.meta.url),"utf8"),
  sandbox,{filename:"spotify_links.js"});
const normalize=sandbox.window.DyrakSpotifyLinks.normalizeSpotifyLink;
const id="AbC123".repeat(3)+"AbC1";
test("Spotify links are official HTTPS URLs and tracking query is removed",()=>{
  for(const kind of ["track","album","artist","playlist","episode","show"]){
    const url="https://open.spotify.com/"+kind+"/"+id+"?si=token&utm_source=copy";
    assert.equal(normalize(url),"https://open.spotify.com/"+kind+"/"+id);
  }
});
test("Spotify integration refuses URL/credential attacks, redirects and unsupported paths",()=>{
  for(const input of [
    "javascript:alert(1)","http://open.spotify.com/track/"+id,
    "https://open.spotify.com.evil.test/track/"+id,
    "https://open.spotify.com@evil.test/track/"+id,
    "https://user:pass@open.spotify.com/track/"+id,
    "https://open.spotify.com:444/track/"+id,
    "https://open.spotify.com/track/"+id+"/extra",
    "https://open.spotify.com/intl-bg/track/"+id,
    "https://open.spotify.com/track/"+id.slice(0,20),
    "https://open.spotify.com/playlist/%2e%2e/",
    "https://spotify.link/secret","https://open.spotify.com/redirect/"+id,
    "https://open.spotify.com/track/"+id+"\nhttps://attacker.test",
  ])assert.throws(()=>normalize(input));
});
test("Spotify sanitizer contains no network, third-party login or playback access",()=>{
  const code=readFileSync(new URL("../web/app/spotify_links.js",import.meta.url),"utf8");
  for(const forbidden of ["fetch(","XMLHttpRequest","WebSocket(","access_token",
    "api.spotify.com","downloadFile","audio.src","localStorage"]){
    assert.equal(code.includes(forbidden),false,forbidden);
  }
});
