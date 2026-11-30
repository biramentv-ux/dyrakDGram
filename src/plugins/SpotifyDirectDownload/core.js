/**
 * Spotify Direct Download Core Module
 * Main entry point for all download functionality
 */

// Export all core components from their respective files
const { SpotifyDownloader, QualityLevels, OutputFormats } = require('./download_spotify');
const LosslessDownloader = require('./core/LosslessDownloader');
const QueueManager = require('./utils/QueueManager');
const MetadataHandler = require('./utils/MetadataHandler');
const ConversionEngine = require('./utils/ConversionEngine');

// Re-export everything for easy access
module.exports = {
  // Main downloaders
  SpotifyDownloader,
  LosslessDownloader,
  
  // Utilities
  QueueManager,
  MetadataHandler,
  ConversionEngine,
  
  // Constants and enums
  QualityLevels,
  OutputFormats,
  
  // Version info
  VERSION: '2.0.0',
  NAME: 'Spotify Direct Download Plugin'
};