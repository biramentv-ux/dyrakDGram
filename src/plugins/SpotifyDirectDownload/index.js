/**
 * Spotify Direct Download Plugin - Web UI Integration
 */

const SpotifyDirectDownload = require('./download_spotify');

class SpotifyDirectDownloadPlugin {
  constructor() {
    this.spotifyDownloader = null;
    this.isInitialized = false;
    this.listeners = [];
  }

  /**
   * Initialize the plugin
   */
  async initialize(apiToken) {
    try {
      console.log('🚀 Initializing Spotify Direct Download Plugin...');
      
      this.spotifyDownloader = new SpotifyDirectDownload();
      const success = await this.spotifyDownloader.initialize(apiToken);
      
      if (success) {
        this.isInitialized = true;
        console.log('✅ Spotify Direct Download Plugin initialized successfully');
        
        // Notify all listeners
        this.notifyListeners('initialized', { status: 'ready' });
      } else {
        console.log('⚠️  Spotify Direct Download Plugin initialization failed');
      }
      
      return success;
    } catch (error) {
      console.error('✗ Failed to initialize plugin:', error.message);
      return false;
    }
  }

  /**
   * Search for tracks on Spotify
   */
  async searchTracks(query, limit = 10) {
    if (!this.isInitialized) {
      console.log('⚠️  Plugin not initialized');
      return [];
    }
    
    try {
      const results = await this.spotifyDownloader.searchTrack(query, limit);
      console.log(`🔍 Found ${results.length} tracks for: "${query}"`);
      return results;
    } catch (error) {
      console.error('✗ Search failed:', error.message);
      return [];
    }
  }

  /**
   * Download a single track
   */
  async downloadTrack(trackId, outputPath, quality = 'high') {
    if (!this.isInitialized) {
      console.log('⚠️  Plugin not initialized');
      return null;
    }
    
    try {
      const result = await this.spotifyDownloader.downloadTrack(
        trackId,
        outputPath,
        quality
      );
      
      if (result) {
        console.log(`✅ Track downloaded: ${trackId}`);
        this.notifyListeners('downloadComplete', {
          ...result,
          trackId,
          outputPath
        });
      } else {
        console.log(`⚠️  Download failed for: ${trackId}`);
      }
      
      return result;
    } catch (error) {
      console.error('✗ Download failed:', error.message);
      return null;
    }
  }

  /**
   * Download multiple tracks in batch
   */
  async downloadTracksBatch(tracks, options = {}) {
    if (!this.isInitialized) {
      console.log('⚠️  Plugin not initialized');
      return [];
    }
    
    try {
      const results = await this.spotifyDownloader.downloadTracksBatch(
        tracks,
        options
      );
      
      console.log(`✅ Batch download complete: ${results.length} successful`);
      this.notifyListeners('batchDownloadComplete', { results });
      return results;
    } catch (error) {
      console.error('✗ Batch download failed:', error.message);
      return [];
    }
  }

  /**
   * Get user's recently played tracks
   */
  async getRecentlyPlayed(limit = 50) {
    if (!this.isInitialized) {
      console.log('⚠️  Plugin not initialized');
      return [];
    }
    
    try {
      const tracks = await this.spotifyDownloader.getRecentlyPlayed(limit);
      console.log(`🎵 Retrieved ${tracks.length} recently played tracks`);
      return tracks;
    } catch (error) {
      console.error('✗ Failed to get recently played:', error.message);
      return [];
    }
  }

  /**
   * Get user's top artists
   */
  async getTopArtists(limit = 20, timeRange = 'long_term') {
    if (!this.isInitialized) {
      console.log('⚠️  Plugin not initialized');
      return [];
    }
    
    try {
      const artists = await this.spotifyDownloader.getTopArtists(limit, timeRange);
      console.log(`🎨 Retrieved ${artists.length} top artists`);
      return artists;
    } catch (error) {
      console.error('✗ Failed to get top artists:', error.message);
      return [];
    }
  }

  /**
   * Get plugin status
   */
  getStatus() {
    return {
      isInitialized: this.isInitialized,
      isReady: this.spotifyDownloader?.isReady(),
      totalDownloads: this.spotifyDownloader?.getStats()?.totalDownloads || 0,
      activeDownloads: this.spotifyDownloader?.getStats()?.activeDownloads || 0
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
   * Clean up resources
   */
  async cleanup() {
    if (this.spotifyDownloader) {
      await this.spotifyDownloader.stopAll();
      console.log('🧹 Spotify Direct Download Plugin cleaned up');
    }
    return true;
  }
}

module.exports = SpotifyDirectDownloadPlugin;
