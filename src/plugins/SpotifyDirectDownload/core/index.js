/**
 * Spotify Direct Download Plugin - Core Module
 * Main entry point for all download functionality
 */

const SpotifyDownloader = require('./SpotifyDownloader');
const DownloadQueue = require('./DownloadQueue');
const MetadataHandler = require('./MetadataHandler');
const ConversionEngine = require('./ConversionEngine');

// Export all components
module.exports = {
  SpotifyDownloader,
  DownloadQueue,
  MetadataHandler,
  ConversionEngine,
  
  // Constants and utilities
  QualityLevels: {
    LOSSLESS: 'lossless',
    HIGH_QUALITY: 'high_quality',
    STANDARD: 'standard',
    MOBILE: 'mobile'
  },
  
  OutputFormats: {
    FLAC: 'flac',
    MP3: 'mp3',
    AAC: 'aac',
    WAV: 'wav'
  }
};