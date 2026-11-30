/**
 * Spotify Direct Download Plugin - Core Downloader Engine
 * Comprehensive download engine supporting multiple methods and quality profiles
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

/**
 * Main Spotify downloader class
 * Supports multiple download methods with automatic fallback
 */
class SpotifyDownloader {
  constructor(config = {}) {
    this.config = config;
    this.downloads = new Map();
    this.queue = [];
    this.activeDownloads = 0;
    this.maxConcurrent = config.maxConcurrent || 3;
    this.downloadDir = config.downloadDir || './downloads';
    this.qualityProfile = config.qualityProfile || 'high_quality';
    
    // Initialize directories
    if (!fs.existsSync(this.downloadDir)) {
      fs.mkdirSync(this.downloadDir, { recursive: true });
    }
  }

  /**
   * Download a single track using multiple methods
   */
  async downloadTrack(trackId, options = {}) {
    const downloadId = `${trackId}_${Date.now()}`;
    
    // Create initial download record
    this.downloads.set(downloadId, {
      id: downloadId,
      trackId,
      status: 'pending',
      progress: 0,
      quality: options.quality || this.qualityProfile,
      timestamp: new Date().toISOString(),
      errors: []
    });

    // Try different methods in order of preference
    const methods = [
      { name: 'spotDL', method: () => this.spotDLMethode(downloadId, trackId, options) },
      { name: 'superSPOTDL', method: () => this.superSPOTDLMethod(downloadId, trackId, options) },
      { name: 'yt-dlp-direct', method: () => this.ytDlpDirectMethod(downloadId, trackId, options) }
    ];

    for (const downloadMethod of methods) {
      try {
        const result = await downloadMethod.method();
        if (result.success) return result;
      } catch (error) {
        this._addError(downloadId, `Method ${downloadMethod.name} failed: ${error.message}`);
      }
    }

    throw new Error('All download methods failed');
  }

  /**
   * Download using spotDL method
   */
  async spotDLMethode(downloadId, trackId, options) {
    const outputDir = path.join(this.downloadDir, 'spotdl', `${trackId}`);
    fs.mkdirSync(outputDir, { recursive: true });

    try {
      this._updateStatus(downloadId, 'downloading');
      
      const spotdlProcess = spawn('spotdl', [
        `spotify:track:${trackId}`,
        '-o', outputDir,
        '--quality', options.quality || 'high',
        '--embed-artwork',
        '--embed-metadata'
      ], { timeout: 300000 }); // 5 minute timeout

      await this._waitForProcess(spotdlProcess, downloadId);
      
      const files = fs.readdirSync(outputDir).filter(f => f.match(/\.(mp3|flac|m4a)$/i));
      if (files.length > 0) {
        return { success: true, file: path.join(outputDir, files[0]) };
      }
    } catch (error) {
      throw new Error(`spotDL download failed: ${error.message}`);
    }
  }

  /**
   * Download using SuperSPOTDL method
   */
  async superSPOTDLMethod(downloadId, trackId, options) {
    const outputDir = path.join(this.downloadDir, 'super', `${trackId}`);
    fs.mkdirSync(outputDir, { recursive: true });

    try {
      this._updateStatus(downloadId, 'downloading');
      
      const superProcess = spawn('python', [
        '-m', 'spotipy_dl',
        `spotify:track:${trackId}`,
        `-d`, outputDir,
        '--quality', options.quality || 'high'
      ], { timeout: 300000 });

      await this._waitForProcess(superProcess, downloadId);
      
      const files = fs.readdirSync(outputDir).filter(f => f.match(/\.(mp3|flac|m4a)$/i));
      if (files.length > 0) {
        return { success: true, file: path.join(outputDir, files[0]) };
      }
    } catch (error) {
      throw new Error(`SuperSPOTDL download failed: ${error.message}`);
    }
  }

  /**
   * Download using direct yt-dlp method
   */
  async ytDlpDirectMethod(downloadId, trackId, options) {
    const outputDir = path.join(this.downloadDir, 'ytdlp', `${trackId}`);
    fs.mkdirSync(outputDir, { recursive: true });

    try {
      this._updateStatus(downloadId, 'downloading');
      
      // First get track info from Spotify API (would need authentication)
      const trackInfo = await this.getTrackInfo(trackId);
      
      // Search on YouTube Music and download
      const ytDlpProcess = spawn('yt-dlp', [
        '--search', `"${trackInfo.title} ${trackInfo.artist}" music video`,
        '-o', path.join(outputDir, '%(title)s.%(ext)s'),
        '--extractor', 'youtube:music',
        '--format', options.quality === 'lossless' ? 'bestaudio/best' : 'bestaudio/mp3'
      ], { timeout: 300000 });

      await this._waitForProcess(ytDlpProcess, downloadId);
      
      const files = fs.readdirSync(outputDir).filter(f => f.match(/\.(mp3|flac|m4a)$/i));
      if (files.length > 0) {
        return { success: true, file: path.join(outputDir, files[0]) };
      }
    } catch (error) {
      throw new Error(`yt-dlp direct download failed: ${error.message}`);
    }
  }

  /**
   * Get track information from Spotify API
   */
  async getTrackInfo(trackId) {
    // This would integrate with Spotify Web API using Spotipy
    // Requires authentication tokens
    throw new Error('Not implemented - requires Spotify API integration');
  }

  /**
   * Wait for process to complete with timeout
   */
  _waitForProcess(process, downloadId) {
    return new Promise((resolve, reject) => {
      let output = '';
      
      process.stdout.on('data', (data) => {
        output += data.toString();
        this._updateProgress(downloadId, output);
      });

      process.stderr.on('data', (data) => {
        output += data.toString();
      });

      process.on('close', (code) => {
        if (code === 0) {
          resolve(output);
        } else {
          reject(new Error(`Process failed with code ${code}: ${output}`));
        }
      });

      process.on('error', (error) => {
        reject(error);
      });
    });
  }

  /**
   * Update download status
   */
  _updateStatus(downloadId, status) {
    const download = this.downloads.get(downloadId);
    if (download) {
      download.status = status;
      download.updatedAt = new Date().toISOString();
    }
  }

  /**
   * Update download progress
   */
  _updateProgress(downloadId, progressInfo) {
    const download = this.downloads.get(downloadId);
    if (download) {
      // Parse progress from output string
      const match = progressInfo.match(/(\d+)\s*%/);
      if (match) {
        download.progress = parseInt(match[1]);
      }
      download.updatedAt = new Date().toISOString();
    }
  }

  /**
   * Add error to download record
   */
  _addError(downloadId, error) {
    const download = this.downloads.get(downloadId);
    if (download) {
      download.errors.push({ message: error, timestamp: new Date().toISOString() });
    }
  }

  /**
   * Get download status
   */
  getDownloadStatus(downloadId) {
    return this.downloads.get(downloadId);
  }

  /**
   * Cancel a download
   */
  cancelDownload(downloadId) {
    const download = this.downloads.get(downloadId);
    if (download) {
      download.status = 'cancelled';
      // Implement actual process cancellation here
    }
  }
}

module.exports = SpotifyDownloader;