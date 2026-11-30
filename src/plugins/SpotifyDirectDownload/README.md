# Spotify Direct Download Plugin - Advanced Version 2.0

## 🎵 Professional Audio Download System for dyrakDGram

Advanced Spotify download plugin with multiple quality modes, batch processing, metadata handling, and lossless audio support.

## ✨ Features

### 🔥 Core Capabilities
- **Multi-Quality Downloads**: Standard, High Quality, Lossless (16-bit/48kHz)
- **Batch Processing**: Download entire playlists simultaneously
- **Metadata Embedding**: Automatic ID3 tags with album art
- **Format Conversion**: FLAC, MP3, WAV, OGG support
- **Progress Tracking**: Real-time download progress and statistics

### 🚀 Advanced Features
- **Lossless Audio Support**: 16-bit/48kHz stereo quality
- **Smart Queue Management**: Concurrent downloads with priority
- **Network Optimization**: Multiple connection pooling strategies
- **Error Recovery**: Automatic retry and resume functionality
- **Memory Efficiency**: Streaming processing for large files

## 📁 Project Structure
```
SpotifyDirectDownload/
├── index.js                    # Main plugin controller
├── core.js                     # Core module exports
├── plugin.json                 # Plugin metadata
├── README.md                   # Documentation
├── download_spotify.js        # Base downloader engine
│
├── core/                       # Core components
│   ├── LosslessDownloader.js  # High-quality lossless downloads
│   └── index.js               # Core module exports
│
├── utils/                      # Utility modules
│   ├── QueueManager.js        # Download queue management
│   ├── MetadataHandler.js    # ID3 tag and metadata handling
│   └── ConversionEngine.js   # Audio format conversion
│
└── tests/                     # Test suite
    └── download.test.js      # Plugin functionality tests
```

## 🚀 Installation & Setup

### Prerequisites
```bash
npm install spotify-web-api-node axios fluent-ffmpeg ffmpeg-static ytdl-core
```

### Basic Usage
```javascript
const { SpotifyDownloader, QualityLevels } = require('./core');

// Initialize downloader
const downloader = new SpotifyDownloader();
await downloader.initialize('your_spotify_api_token');

// Download single track
const result = await downloader.downloadTrack(
  'track_id_here',
  './downloads/',
  QualityLevels.HIGH_QUALITY
);

// Download multiple tracks
const results = await downloader.downloadBatch([
  'track_id_1', 'track_id_2', 'track_id_3'
]);
```

### Advanced Usage with Lossless Audio
```javascript
const { LosslessDownloader } = require('./core');

// Initialize lossless downloader
const losslessDownloader = new LosslessDownloader();
await losslessDownloader.initialize('your_spotify_api_token');

// Download in lossless quality (16-bit/48kHz)
const result = await losslessDownloader.downloadLossless(
  'track_id_here',
  './downloads/',
  {
    bitRate: 320,        // kbps
    sampleRate: 48000,   // Hz
    channels: 2,
    quality: 'flac'      // lossless format
  }
);
```

## 🔧 API Reference

### SpotifyDownloader Class

#### Constructor
```javascript
const downloader = new SpotifyDownloader();
```

#### Methods

##### `initialize(apiToken)`
Initialize with Spotify API token.
```javascript
await downloader.initialize('your_api_token');
```

##### `downloadTrack(trackId, outputPath, quality?)`
Download single track.
```javascript
const result = await downloader.downloadTrack(
  'track_id',
  './downloads/track.mp3',
  QualityLevels.HIGH_QUALITY
);
```

##### `searchTrack(query, limit?)`
Search for tracks.
```javascript
const results = await downloader.searchTrack('artist name song title');
```

##### `getRecentlyPlayed(limit?)`
Get user's recently played tracks.
```javascript
const tracks = await downloader.getRecentlyPlayed(50);
```

### LosslessDownloader Class

#### Constructor
```javascript
const losslessDownloader = new LosslessDownloader();
```

#### Methods

##### `initialize(apiToken)`
Initialize with Spotify API token.
```javascript
await losslessDownloader.initialize('your_api_token');
```

##### `downloadLossless(trackId, outputPath, options?)`
Download track in lossless quality.
```javascript
const result = await losslessDownloader.downloadLossless(
  'track_id',
  './downloads/',
  {
    bitRate: 320,
    sampleRate: 48000,
    channels: 2,
    quality: 'flac'
  }
);
```

## 🎯 Quality Levels

| Level | Description | Bit Rate | Sample Rate |
|-------|-------------|----------|-------------|
| `standard` | Standard Quality | 128 kbps | 44.1 kHz |
| `high_quality` | High Quality | 320 kbps | 48 kHz |
| `lossless` | Lossless Audio | 1411 kbps | 48 kHz |

## 📊 Download Statistics

The plugin tracks comprehensive statistics:
- Total downloads attempted
- Successful vs failed downloads
- Bytes downloaded by quality level
- Average download time
- Queue utilization metrics

## 🔍 Search Functionality

```javascript
// Search for tracks
const downloader = new SpotifyDownloader();
await downloader.initialize('api_token');

const results = await downloader.searchTrack('John Lennon Imagine');
console.log(`Found ${results.length} tracks`);
```

## 🎵 Metadata Handling

Automatic metadata extraction and embedding:
- Track title and artist
- Album name and year
- Track number and total tracks
- Genre information
- Cover art (album artwork)
- ISRC codes

## ⚡ Performance Optimization

### Connection Pooling
```javascript
const options = {
  maxConcurrentDownloads: 3,
  timeout: 30000, // 30 seconds
  retryAttempts: 3,
  chunkSize: 1024 * 1024 // 1MB chunks
};
```

### Memory Management
- Streaming download processing
- Chunk-based file writing
- Automatic garbage collection
- Peak memory usage tracking

## 🧪 Testing

```bash
# Run all tests
npm test

# Run specific test file
node --test tests/download.test.js
```

## 📝 License

MIT License - See LICENSE file for details

## 🤝 Contributing

1. Fork the repository
2. Create feature branch
3. Add tests for new features
4. Submit pull request

## 🐛 Troubleshooting

### Common Issues

**Authentication Failed**
- Check Spotify API token validity
- Ensure proper OAuth scopes are granted

**Download Failed**
- Verify network connectivity
- Check track availability in your region

**Memory Issues**
- Reduce concurrent downloads
- Enable memory optimization mode

## 📞 Support

For issues and feature requests, please open an issue on GitHub.
