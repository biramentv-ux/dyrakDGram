# Spotify Direct Download Plugin - Integration Guide

## 📋 Table of Contents
1. [Getting Started](#getting-started)
2. [Installation](#installation)
3. [Basic Usage](#basic-usage)
4. [Advanced Features](#advanced-features)
5. [API Reference](#api-reference)
6. [Configuration](#configuration)
7. [Examples](#examples)
8. [Troubleshooting](#troubleshooting)

## Getting Started

### Prerequisites
```bash
npm install spotify-web-api-node axios fluent-ffmpeg ffmpeg-static ytdl-core
```

### Quick Setup
```javascript
const { SpotifyDownloader } = require('./core');

// Initialize
const downloader = new SpotifyDownloader();
await downloader.initialize('your_spotify_api_token');

// Download a track
await downloader.downloadTrack('track_id', './downloads/');
```

## Installation

### 1. Install Dependencies
```bash
# Required dependencies
npm install spotify-web-api-node axios fluent-ffmpeg ffmpeg-static

# Optional: For better audio processing
npm install ytdl-core
```

### 2. Configure Spotify API Access

#### Create Spotify Developer Account
1. Go to [Spotify Developer Dashboard](https://developer.spotify.com/)
2. Create an application
3. Add redirect URI (localhost for development)
4. Copy your Client ID and Client Secret

#### Get OAuth Token
```javascript
const axios = require('axios');

async function getAccessToken() {
  const { data } = await axios.post('https://accounts.spotify.com/api/token', {
    grant_type: 'client_credentials',
    client_id: 'YOUR_CLIENT_ID',
    client_secret: 'YOUR_CLIENT_SECRET'
  });
  
  return data.access_token;
}
```

## Basic Usage

### Track Search
```javascript
const { SpotifyDownloader } = require('./core');

async function searchAndDownload() {
  const downloader = new SpotifyDownloader();
  await downloader.initialize('your_api_token');
  
  // Search for tracks
  const results = await downloader.searchTrack('Imagine John Lennon');
  console.log(`Found ${results.length} tracks`);
  
  // Download first result
  if (results.length > 0) {
    await downloader.downloadTrack(
      results[0].id,
      './downloads/',
      'high'
    );
  }
}
```

### Single Track Download
```javascript
async function downloadSingleTrack(trackId) {
  const downloader = new SpotifyDownloader();
  await downloader.initialize('your_api_token');
  
  const result = await downloader.downloadTrack(
    trackId,
    './downloads/',
    'high'
  );
  
  if (result) {
    console.log(`Downloaded: ${result.filename}`);
  }
}
```

### Batch Downloads
```javascript
async function batchDownload(trackIds) {
  const downloader = new SpotifyDownloader();
  await downloader.initialize('your_api_token');
  
  const results = await downloader.downloadTracksBatch(
    trackIds,
    {
      concurrent: 3,
      outputPath: './batch_downloads/',
      quality: 'high'
    }
  );
  
  console.log(`Downloaded ${results.length} tracks`);
}
```

## Advanced Features

### Lossless Audio Download
```javascript
const { LosslessDownloader } = require('./core');

async function losslessDownload() {
  const downloader = new LosslessDownloader();
  await downloader.initialize('your_api_token');
  
  const result = await downloader.downloadLossless(
    'track_id',
    './lossless_downloads/',
    {
      bitRate: 320,
      sampleRate: 48000,
      channels: 2,
      quality: 'flac'
    }
  );
}
```

### User Profile Integration
```javascript
async function getUserData() {
  const downloader = new SpotifyDownloader();
  await downloader.initialize('your_api_token');
  
  // Recently played tracks
  const recent = await downloader.getRecentlyPlayed(50);
  
  // Top artists
  const artists = await downloader.getTopArtists(20, 'long_term');
}
```

### Progress Tracking
```javascript
const downloader = new SpotifyDownloader();
downloader.on('progress', ({ track, progress }) => {
  console.log(`Progress: ${Math.round(progress * 100)}%`);
});

downloader.on('complete', (result) => {
  console.log(`Downloaded: ${result.filename}`);
});
```

## API Reference

### SpotifyDownloader Class

#### Constructor
```javascript
const downloader = new SpotifyDownloader();
```

#### Methods

##### `initialize(apiToken)`
Initialize with Spotify API token.

**Parameters:**
- `apiToken` (string): Spotify API access token

**Returns:** Boolean indicating success

##### `downloadTrack(trackId, outputPath, quality?)`
Download a single track.

**Parameters:**
- `trackId` (string): Spotify track ID
- `outputPath` (string): Output file path or directory
- `quality` (enum): Quality level ('standard', 'high_quality', 'lossless')

**Returns:** Object with download result info

##### `searchTrack(query, limit?)`
Search for tracks.

**Parameters:**
- `query` (string): Search query
- `limit` (number): Maximum results (default: 10)

**Returns:** Array of track objects

##### `getRecentlyPlayed(limit?)`
Get user's recently played tracks.

**Parameters:**
- `limit` (number): Number of tracks to retrieve (default: 50)

**Returns:** Array of recently played tracks

### LosslessDownloader Class

#### Constructor
```javascript
const losslessDownloader = new LosslessDownloader();
```

#### Methods

##### `downloadLossless(trackId, outputPath, options?)`
Download track in lossless quality.

**Parameters:**
- `trackId` (string): Spotify track ID
- `outputPath` (string): Output path
- `options` (object): Download options
  - `bitRate` (number): Bit rate in kbps (default: 320)
  - `sampleRate` (number): Sample rate in Hz (default: 48000)
  - `channels` (number): Number of channels (default: 2)
  - `quality` (string): Audio quality format

## Configuration

### Quality Levels
```javascript
const QualityLevels = {
  STANDARD: 'standard',           // 128 kbps, 44.1 kHz
  HIGH_QUALITY: 'high_quality',  // 320 kbps, 48 kHz
  LOSSLESS: 'lossless'            // 1411 kbps, 48 kHz
};
```

### Download Options
```javascript
const downloadOptions = {
  quality: QualityLevels.HIGH_QUALITY,
  format: 'mp3',                 // mp3, flac, wav, ogg
  outputDirectory: './downloads/',
  metadata: true,
  coverArt: true,
  maxBitRate: 320,
  sampleRate: 48000,
  channels: 2,
  timeout: 30000, // milliseconds
  retryAttempts: 3,
  chunkSize: 1024 * 1024 // bytes
};
```

### Queue Management
```javascript
const queueOptions = {
  maxConcurrentDownloads: 3,
  timeout: 30000,
  retryAttempts: 3,
  priorityQueue: true
};
```

## Examples

### Complete Workflow Example
```javascript
const { SpotifyDownloader, QualityLevels } = require('./core');

async function completeWorkflow() {
  try {
    // Initialize
    const downloader = new SpotifyDownloader();
    await downloader.initialize('your_api_token');
    
    // Search for tracks
    console.log('🔍 Searching...');
    const searchResults = await downloader.searchTrack('Imagine John Lennon');
    
    if (searchResults.length === 0) {
      console.log('No tracks found');
      return;
    }
    
    // Select track
    const selectedTrack = searchResults[0];
    console.log(`Selected: ${selectedTrack.name}`);
    
    // Download with progress tracking
    downloader.on('progress', ({ track, progress }) => {
      console.log(`Progress: ${Math.round(progress * 100)}%`);
    });
    
    const result = await downloader.downloadTrack(
      selectedTrack.id,
      './downloads/',
      QualityLevels.HIGH_QUALITY
    );
    
    if (result) {
      console.log(`✅ Downloaded: ${result.filename}`);
    }
  } catch (error) {
    console.error('Error:', error.message);
  }
}
```

## Troubleshooting

### Common Issues

#### Authentication Failed
```javascript
try {
  await downloader.initialize('invalid_token');
} catch (error) {
  console.error('Authentication failed:', error.message);
  // Check your Spotify API credentials
}
```

#### Download Failed
```javascript
try {
  await downloader.downloadTrack('track_id', './output/');
} catch (error) {
  console.error('Download failed:', error.message);
  // Check network connectivity and track availability
}
```

#### Memory Issues
```javascript
// Reduce concurrent downloads
await downloader.initialize('token', {
  maxConcurrentDownloads: 1,
  chunkSize: 512 * 1024 // 512KB chunks
});
```

### Error Codes

| Code | Description | Solution |
|------|-------------|----------|
| `AUTH_FAILED` | Authentication failed | Check API token validity |
| `NETWORK_ERROR` | Network connection error | Verify internet connection |
| `TIMEOUT` | Request timeout | Increase timeout setting |
| `RATE_LIMITED` | Rate limit exceeded | Reduce concurrent downloads |

## Support

For issues and feature requests, please open an issue on GitHub.

---

© 2025 biramentv-ux. MIT License.
