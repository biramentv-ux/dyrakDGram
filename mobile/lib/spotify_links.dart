/// Only canonical public Spotify content links. No Web API, account tokens, or downloads.
class SpotifyLinks {
  static const kinds = <String>{
    'track', 'album', 'artist', 'playlist', 'episode', 'show',
  };
  static final idPattern = RegExp(r'^[A-Za-z0-9]{22}$');
  static final controlPattern = RegExp(r'[\x00-\x1f\x7f]');

  static String normalize(String input) {
    if (input.length > 1024 || controlPattern.hasMatch(input)) {
      throw const FormatException('Invalid Spotify share link');
    }
    final uri = Uri.tryParse(input.trim());
    if (uri == null || uri.scheme != 'https' ||
        uri.host != 'open.spotify.com' || uri.userInfo.isNotEmpty ||
        uri.hasPort || uri.pathSegments.length != 2 ||
        !kinds.contains(uri.pathSegments[0]) ||
        !idPattern.hasMatch(uri.pathSegments[1])) {
      throw const FormatException('Only official Spotify public content links');
    }
    return 'https://open.spotify.com/${uri.pathSegments[0]}/${uri.pathSegments[1]}';
  }
}
