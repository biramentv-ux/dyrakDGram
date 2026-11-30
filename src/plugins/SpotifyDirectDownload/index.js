/**
 * Spotify Direct Download Plugin - Advanced Version 2.0
 * Complete integration with all download engines and features
 */

const { 
  SpotifyDownloader, 
  DownloadQueue, 
  MetadataHandler, 
  ConversionEngine,
  QualityLevels,
  OutputFormats 
} = require('./core');

const LosslessDownloader = require('./core/LosslessDownloader');

/**
 * Main Plugin Controller - Integrates all components
 */
class SpotifyDirectDownloadPlugin {
  constructor() {
    this.downloaders = {};
    this.queue = null;
    this.metadataHandler = new MetadataHandler();
    this.conversionEngine = new ConversionEngine();
    this.losslessDownloader = new LosslessDownloader();
    
    this.isInitialized = false;
    this.listeners = [];
    this.stats = {
      totalDownloads: 0,
      successfulDownloads: 0,
      failedDownloads: 0,
      totalBytesDownloaded: 0,
      downloadsByQuality: {},
      downloadsByFormat: {}
    };
    
    // Default settings
    this.settings = {
      quality: QualityLevels.HIGH_QUALITY,
      outputFormat: OutputFormats.FLAC,
      maxConcurrentDownloads: 3,
      autoEmbedMetadata: true,
      autoConvertFormat: false,
      downloadPath: './downloads/spotify'
    };
  }

  /**
   * Initialize the plugin with Spotify API token
   */
  async initialize(apiToken, options = {}) {
    try {
      console.log('🚀 Initializing Advanced Spotify Direct Download Plugin v2.0...');
      
      // Merge user options with default settings
      this.settings = { ...this.settings, ...options };
      
      // Initialize all downloaders with different quality levels
      for (const [qualityLevel, label] of Object.entries(QualityLevels)) {
        const downloader = new SpotifyDownloader();
        await downloader.initialize(apiToken);
        this.downloaders[qualityLevel] = downloader;
      }
      
      // Initialize download queue
      this.queue = new DownloadQueue(
        this.handleDownload.bind(this),
        { maxConcurrent: this.settings.maxConcurrentDownloads }
      );
      
      // Initialize lossless downloader
      await this.losslessDownloader.initialize(apiToken);
      
      this.isInitialized = true;
      console.log('✅ Advanced Spotify Direct Download Plugin initialized successfully');
      
      // Notify listeners
      this.notifyListeners('initialized', { status: 'ready', version: '2.0.0' });
      return true;
    } catch (error) {
      console.error('✗ Failed to initialize plugin:', error.message);
      return false;
    }
  }

  /**
   * Handle single track download with full functionality
   */
  async handleDownload(trackId, quality = QualityLevels.HIGH_QUALITY) {
    const downloader = this.downloaders[quality] || this.downloaders.standard;
    
    try {
      // Get track info first
      const trackInfo = await downloader.getTrackInfo(trackId);
      if (!trackInfo) throw new Error('Track not found');
      
      // Create output filename based on metadata
      const outputPath = this.createOutputFilename(trackInfo, quality);
      
      // Download the track
      const downloadResult = await downloader.downloadTrack(trackId, outputPath, quality);
      
      if (downloadResult.success) {
        // Embed metadata
        if (this.settings.autoEmbedMetadata) {
          await this.metadataHandler.embedFullMetadata(
            outputPath,
            trackInfo,
            quality
          );
        }
        
        // Convert format if needed
        if (this.settings.autoConvertFormat && downloadResult.format !== this.settings.outputFormat) {
          await this.conversionEngine.convertFile(
            outputPath,
            this.settings.outputFormat,
            quality
          );
        }
        
        return { ...downloadResult, metadata: true };
      }
    } catch (error) {
      console.error(`Download failed for ${trackId}:`, error.message);
      throw error;
    }
  }

  /**
   * Create output filename based on track info and quality
   */
  createOutputFilename(trackInfo, quality) {
    const artist = this.sanitizeFilename(trackInfo.artists.join(' - '));
    const title = this.sanitizeFilename(trackInfo.title);
    const album = this.sanitizeFilename(trackInfo.album?.name || '');
    const qualitySuffix = quality !== 'standard' ? ` [${quality.toUpperCase()}]` : '';
    
    return `${this.settings.downloadPath}/${album}/${artist} - ${title}${qualitySuffix}`;
  }

  /**
   * Sanitize filename for safe file system operations
   */
  sanitizeFilename(filename) {
    return filename
      .replace(/[<>:"/\\|?\*]/g, '_')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Download single track with specified quality and options
   */
  async downloadTrack(trackId, options = {}) {
    if (!this.isInitialized) throw new Error('Plugin not initialized');
    
    const quality = options.quality || this.settings.quality;
    const outputPath = options.outputPath;
    
    try {
      // Use lossless downloader if requested
      if (quality === QualityLevels.LOSSLESS) {
        return await this.losslessDownloader.downloadLossless(trackId, options);
      }
      
      // Use regular downloader
      const downloader = this.downloaders[quality] || this.downloaders.standard;
      
      // Get track info and create filename if not provided
      let finalOutputPath = outputPath;
      if (!finalOutputPath) {
        const trackInfo = await downloader.getTrackInfo(trackId);
        finalOutputPath = this.createOutputFilename(trackInfo, quality);
      }
      
      // Download the track
      const result = await downloader.downloadTrack(trackId, finalOutputPath, quality);
      
      if (result.success) {
        // Process metadata and conversion
        const trackInfo = await downloader.getTrackInfo(trackId);
        
        if (this.settings.autoEmbedMetadata && trackInfo) {
          await this.metadataHandler.embedFullMetadata(
            finalOutputPath,
            trackInfo,
            quality
          );
        }
        
        this.stats.successfulDownloads++;
        this.stats.totalBytesDownloaded += result.fileSize || 0;
        this.stats.downloadsByQuality[quality] = (this.stats.downloadsByQuality[quality] || 0) + 1;
      } else {
        this.stats.failedDownloads++;
      }
      
      return result;
    } catch (error) {
      console.error('Download failed:', error.message);
      this.stats.failedDownloads++;
      throw error;
    }
  }

  /**
   * Download multiple tracks in batch with queue management
   */
  async downloadBatch(trackIds, options = {}) {
    if (!this.isInitialized) throw new Error('Plugin not initialized');
    
    const quality = options.quality || this.settings.quality;
    
    try {
      // Add all tracks to queue
      for (const trackId of trackIds) {
        await this.queue.addTask(trackId, { quality, ...options });
      }
      
      // Wait for completion
      const results = await this.queue.processQueue();
      return results;
    } catch (error) {
      console.error('Batch download failed:', error.message);
      throw error;
    }
  }

  /**
   * Search for tracks on Spotify
   */
  async searchTracks(query, limit = 10) {
    if (!this.isInitialized) return [];
    
    try {
      const downloader = this.downloaders.standard;
      return await downloader.searchTrack(query, limit);
    } catch (error) {
      console.error('Search failed:', error.message);
      return [];
    }
  }

  /**
   * Download entire playlist
   */
  async downloadPlaylist(playlistId, options = {}) {
    if (!this.isInitialized) throw new Error('Plugin not initialized');
    
    try {
      const downloader = this.downloaders.standard;
      const tracks = await downloader.getPlaylistTracks(playlistId);
      
      const trackIds = tracks.map(track => track.id);
      return await this.downloadBatch(trackIds, options);
    } catch (error) {
      console.error('Playlist download failed:', error.message);
      throw error;
    }
  }

  /**
   * Get user's recently played tracks and optionally download them
   */
  async getRecentlyPlayed(limit = 50, autoDownload = false) {
    if (!this.isInitialized) return [];
    
    try {
      const downloader = this.downloaders.standard;
      const tracks = await downloader.getRecentlyPlayed(limit);
      
      if (autoDownload && tracks.length > 0) {
        const trackIds = tracks.map(track => track.id);
        return await this.downloadBatch(trackIds, { quality: 'high' });
      }
      
      return tracks;
    } catch (error) {
      console.error('Failed to get recently played:', error.message);
      return [];
    }
  }

  /**
   * Get user's top artists
   */
  async getTopArtists(limit = 20, timeRange = 'long_term') {
    if (!this.isInitialized) return [];
    
    try {
      const downloader = this.downloaders.standard;
      return await downloader.getTopArtists(limit, timeRange);
    } catch (error) {
      console.error('Failed to get top artists:', error.message);
      return [];
    }
  }

  /**
   * Get comprehensive plugin status and statistics
   */
  getStatus() {
    return {
      isInitialized: this.isInitialized,
      version: '2.0.0',
      settings: this.settings,
      stats: this.stats,
      queueStatus: this.queue ? this.queue.getQueueStats() : null,
      availableQualities: Object.keys(this.downloaders),
      supportedFormats: Object.values(OutputFormats)
    };
  }

  /**
   * Subscribe to plugin events
   */
  on(event, callback) {
    if (!this.listeners.includes(callback)) {
      this.listeners.push(callback);
    }
    return this;
  }

  /**
   * Notify all listeners of an event
   */
  notifyListeners(event, data = {}) {
    this.listeners.forEach(callback => {
      try {
        callback(event, data);
      } catch (error) {
        console.error('Error in listener for event', event, error.message);
      }
    });
  }

  /**
   * Clean up resources and stop all operations
   */
  async cleanup() {
    try {
      // Stop queue operations
      if (this.queue) {
        await this.queue.stopAll();
      }
      
      // Cleanup downloaders
      for (const downloader of Object.values(this.downloaders)) {
        await downloader.cleanup();
      }
      
      // Cleanup lossless downloader
      if (this.losslessDownloader) {
        await this.losslessDownloader.cleanup();
      }
      
      console.log('🧹 Advanced Spotify Direct Download Plugin cleaned up');
    } catch (error) {
      console.error('Cleanup failed:', error.message);
    }
  }
}

module.exports = SpotifyDirectDownloadPlugin;

