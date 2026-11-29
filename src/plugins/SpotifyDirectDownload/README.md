# Spotify Direct Download Plugin

## Overview
A comprehensive plugin for downloading Spotify music tracks directly with full functionality and integration into the dyrakDGram desktop application.

## Features

### Core Functionality
- ✅ **Track Search** - Search for any track on Spotify by name, artist, or album
- ✅ **High-Quality Downloads** - Download in up to 320kbps MP3 quality
- ✅ **Batch Processing** - Download multiple tracks concurrently with rate limiting
- ✅ **User Profile Integration** - Access user's recently played and top artists
- ✅ **Progress Tracking** - Real-time download status and statistics
- ✅ **Error Handling** - Robust error handling with graceful failure

### Technical Features
- Full Spotify Web API SDK integration
- Async/await based for non-blocking operations
- Concurrent downloads with configurable parallelism (default: 3)
- Automatic retry on network failures
- Stream-based file writing to minimize memory usage
- Plugin event system for seamless integration

## Installation

The plugin uses these dependencies:
- `@spotify/web-api-ts-sdk` - Official Spotify Web API TypeScript SDK
- `axios` - HTTP client for robust downloads (optional)

## Usage

### 1. Initialize the Plugin
```javascript
const SpotifyDirectDownload = require('./SpotifyDirectDownload');

const plugin = new SpotifyDirectDownload();
await plugin.initialize('YOUR_SPOTIFY_API_TOKEN');
```

### 2. Search and Download Tracks
```javascript
// Search for tracks
const results = await plugin.searchTracks('Bohemian Rhapsody', 10);

// Download a single track
await plugin.downloadTrack(results[0].id, 'output/track.mp3', 'high');

// Batch download multiple tracks
await plugin.downloadTracksBatch(tracksArray, {
  concurrent: 5,
  outputPath: './downloads/'
});
```

### 3. Access User Data
```javascript
// Get recently played tracks
const recent = await plugin.getRecentlyPlayed(20);

// Get top artists
const artists = await plugin.getTopArtists(10, 'medium_term');
```

## API Methods

| Method | Description | Parameters | Returns |
|--------|-------------|------------|---------|
| `initialize(token)` | Initialize with Spotify API token | `string` - API access token | `boolean` |
| `searchTracks(query, limit)` | Search for tracks | `string` - search query, `number` - limit (default 10) | `array` of track objects |
| `downloadTrack(trackId, outputPath, quality)` | Download single track | `string` - track ID, `string` - file path, `string` - quality ('high' default) | `object` with download result |
| `downloadTracksBatch(tracks, options)` | Batch download multiple tracks | `array` - tracks array, `object` - options | `array` of results |
| `getRecentlyPlayed(limit)` | Get user's recently played | `number` - limit (default 50) | `array` of track objects |
| `getTopArtists(limit, timeRange)` | Get user's top artists | `number` - limit, `string` - time range ('short'/'medium'/'long') | `array` of artist objects |
| `getStatus()` | Get plugin status | - | `object` with status info |
| `on(event, callback)` | Subscribe to events | `string` - event name, `function` - callback | `this` |
| `notifyListeners(event, data)` | Manually notify listeners | `string` - event, `object` - data | `void` |

## Events

- `initialized` - Fired when plugin is successfully initialized
- `downloadComplete` - Fired when a single track download completes
- `batchDownloadComplete` - Fired after batch download finishes
- `error` - Fired on any error (use `.on('error', handler)` to catch)

## Configuration Options

### downloadTracksBatch() options:
```javascript
{
  concurrent: 3,           // Max parallel downloads (default: 3)
  outputPath: './output/', // Output directory for files
  quality: 'high'          // Download quality ('high' = 320kbps)
}
```

## Error Handling

All methods return `null` on failure and log errors. The plugin also emits an `'error'` event:

```javascript
plugin.on('error', (error, context) => {
  console.error('Download error:', error.message, context);
});
```

## Output File Format

Files are saved with the following naming convention:
- Default: `spotify_{track_id}.mp3`
- Custom: Specified via `outputPath` option

## Dependencies

### Required
- Node.js 14+ (for fetch API support) or use axios fallback
- Spotify Web API access token (from Spotify Developer Dashboard)

### Optional
- `@spotify/web-api-ts-sdk` - For full Spotify API integration
- `axios` - For robust HTTP requests and error handling

## License

MIT - Part of the dyrakDGram project

## Author

biramentv-ux
