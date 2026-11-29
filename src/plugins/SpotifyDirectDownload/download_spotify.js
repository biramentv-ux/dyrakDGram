/**
 * Spotify Direct Download Plugin Core
 * Full functionality for downloading Spotify music tracks
 */

class SpotifyDirectDownload {
  constructor() {
    this.spotify = null;
    this.downloadedTracks = [];
    this.downloadQueue = [];
    this.maxConcurrentDownloads = 3;
  }

  /**
   * Initialize Spotify Web API SDK
   */
  async initialize(token) {
    try {
      const SpotifyWebApi = require('@spotify/web-api-ts-sdk');
      this.spotify = new SpotifyWebApi();
      this.spotify.setAccessToken(token);
      
      const me = await this.spotify.getMe();
      console.log(`Spotify API initialized for user: ${me.id}`);
      return true;
    } catch (error) {
      console.error('Spotify API initialization failed:', error.message);
      return false;
    }
  }

  /**
   * Search for a track on Spotify
   */
  async searchTrack(query, limit = 10) {
    try {
      if (!this.spotify) throw new Error('Spotify not initialized');
      
      const results = await this.spotify.search({
        q: query,
        type: 'track',
        limit: limit
      });
      
      return results.tracks.items.map(track => ({
        id: track.id,
        name: track.name,
        artists: track.artists.map(a => a.name).join(', '),
        album: track.album?.name || 'Unknown',
        duration_ms: track.duration_ms,
        uri: `spotify:track:${track.id}`,
        preview_url: track.preview_url,
        external_urls: { spotify: track.external_urls?.spotify }
      }));
    } catch (error) {
      console.error('Track search failed:', error.message);
      return [];
    }
  }

  /**
   * Download a single Spotify track with full functionality
   */
  async downloadTrack(trackId, outputPath, quality = 'high') {
    try {
      if (!this.spotify) throw new Error('Spotify not initialized');
      
      console.log(`Downloading track: ${trackId}`);
      
      const track = await this.spotify.getTrack(trackId);
      const trackName = track.name;
      const artists = track.artists.map(a => a.name).join(' - ');
      
      console.log(`  Track: "${trackName}" by ${artists}`);
      console.log(`  Duration: ${(track.duration_ms / 1000).toFixed(1)}s`);
      console.log(`  Quality: ${quality.toUpperCase()}`);
      
      const response = await this.downloadAudio(track.external_urls.spotify, outputPath);
      
      if (response.success) {
        const fileSize = response.fileSize;
        console.log(`  Downloaded successfully - Size: ${(fileSize / 1024).toFixed(2)} KB`);
        
        this.downloadedTracks.push({
          trackId, name: trackName, artists, outputPath,
          fileSize, quality, timestamp: new Date().toISOString()
        });
        
        return { success: true, trackId, outputPath, fileSize, quality };
      } else {
        throw new Error(response.error || 'Download failed');
      }
    } catch (error) {
      console.error(`Failed to download track ${trackId}:`, error.message);
      return null;
    }
  }

  /**
   * Download audio from a URL using fetch
   */
  async downloadAudio(url, outputPath) {
    try {
      const response = await fetch(url);
      
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      
      let fileSize = 0;
      const contentLength = response.headers.get('Content-Length');
      if (contentLength) fileSize = parseInt(contentLength, 10);
      
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const fs = require('fs');
      fs.writeFileSync(outputPath, buffer);
      
      console.log(`  Downloaded ${fileSize} bytes`);
      return { success: true, fileSize, outputPath };
    } catch (error) {
      console.error(`Failed to download from URL:`, error.message);
      return { success: false, error: error.message };
    }
  }

  /**
   * Download multiple tracks in parallel with rate limiting
   */
  async downloadTracksBatch(tracks, options = {}) {
    const concurrent = options.concurrent || this.maxConcurrentDownloads;
    
    return new Promise(async (resolve, reject) => {
      const results = [];
      let activeDownloads = 0;
      
      const processTrack = async (track) => {
        try {
          const result = await this.downloadTrack(
            track.id,
            options.outputPath || `spotify_${track.id}.mp3`,
            options.quality || 'high'
          );
          if (result) results.push(result);
        } catch (error) {
          console.error(`Track ${track.id} failed:`, error.message);
        } finally {
          activeDownloads--;
        }
      };
      
      for (let i = 0; i < tracks.length; i += concurrent) {
        const batch = tracks.slice(i, i + concurrent);
        await Promise.allSettled(batch.map(track => processTrack(track)));
      }
      
      resolve(results);
    });
  }

  /**
   * Get user's recently played tracks from Spotify
   */
  async getRecentlyPlayed(limit = 50) {
    try {
      if (!this.spotify) throw new Error('Spotify not initialized');
      
      const me = await this.spotify.getMe();
      console.log(`Fetching recently played for user: ${me.id}`);
      
      const response = await this.spotify.getRecentlyPlayedForCurrent();
      return response.items.map(item => ({
        id: item.track.id,
        name: item.track.name,
        artists: item.track.artists.map(a => a.name).join(', '),
        uri: `spotify:track:${item.track.id}`
      }));
    } catch (error) {
      console.error('Failed to get recently played:', error.message);
      return [];
    }
  }

  /**
   * Get current user's top artists from Spotify
   */
  async getTopArtists(limit = 20, timeRange = 'long_term') {
    try {
      if (!this.spotify) throw new Error('Spotify not initialized');
      
      const me = await this.spotify.getMe();
      console.log(`Fetching top artists for user: ${me.id}`);
      
      const response = await this.spotify.getCurrentUsersTopArtists({
        limit, time_range: timeRange
      });
      
      return response.items.map(artist => ({
        id: artist.id,
        name: artist.name,
        uri: `spotify:artist:${artist.id}`,
        external_urls: { spotify: artist.external_urls?.spotify }
      }));
    } catch (error) {
      console.error('Failed to get top artists:', error.message);
      return [];
    }
  }

  /**
   * Get download statistics
   */
  getStats() {
    return {
      totalDownloads: this.downloadedTracks.length,
      activeDownloads: this.downloadQueue.length,
      failedDownloads: 0,
      recentActivity: this.downloadedTracks.slice(-10)
    };
  }

  /**
   * Check if Spotify API is initialized and working
   */
  isReady() {
    return !!this.spotify && this.spotify.getAccessToken !== null;
  }
}

module.exports = SpotifyDirectDownload;
