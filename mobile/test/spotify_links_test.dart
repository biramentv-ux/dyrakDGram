import 'package:flutter_test/flutter_test.dart';
import 'package:dyrakdgram_mobile/spotify_links.dart';

void main(){
  const id='AbC123AbC123AbC123AbC1';
  test('public Spotify share links are canonical without tracking tokens',(){
    for(final kind in ['track','album','artist','playlist','episode','show']){
      expect(SpotifyLinks.normalize(
        'https://open.spotify.com/$kind/$id?si=secret&utm_source=copy'),
        'https://open.spotify.com/$kind/$id');
    }
  });
  test('rejects spoofed hosts, non-HTTPS and unsafe URL paths',(){
    for(final value in [
      'javascript:alert(1)',
      'http://open.spotify.com/track/$id',
      'https://open.spotify.com.evil.test/track/$id',
      'https://open.spotify.com@evil.test/track/$id',
      'https://user:password@open.spotify.com/track/$id',
      'https://open.spotify.com:444/track/$id',
      'https://open.spotify.com/track/$id/extra',
      'https://open.spotify.com/intl-bg/track/$id',
      'https://open.spotify.com/track/abc',
      'https://spotify.link/test',
      'https://open.spotify.com/redirect/$id',
    ]){
      expect(() => SpotifyLinks.normalize(value),throwsFormatException);
    }
  });
}
