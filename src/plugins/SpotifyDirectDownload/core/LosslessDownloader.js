/**
 * Advanced Lossless Spotify Downloader
 * Handles stream interception, decryption and lossless quality downloads
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');

class LosslessDownloader {
  constructor() {
    this.sessionToken = null;
    this.streamUrl = null;
    this.downloadProgress = 0;
    this.totalBytes = 0;
    this.downloadedBytes = 0;
    this.isDownloading = false;
  }

  /**
   * Intercept and download lossless audio stream
   */
  async interceptStream(trackUri, outputPath) {
    try {
      // Extract track ID from URI
      const trackId = this._extractTrackId(trackUri);
      if (!trackId) throw new Error('Invalid Spotify track URI');

      // Get stream URL from Spotify servers
      this.streamUrl = await this._getStreamUrl(trackId);
      if (!this.streamUrl) throw new Error('Failed to get stream URL');

      // Setup download progress tracking
      this.downloadProgress = 0;
      this.totalBytes = 0;
      this.downloadedBytes = 0;
      this.isDownloading = true;

      // Download the audio data
      const downloadResult = await this._downloadStream(this.streamUrl, outputPath);
      
      if (!downloadResult.success) {
        throw new Error(downloadResult.error || 'Download failed');
      }

      return downloadResult;
    } catch (error) {
      console.error('Lossless download failed:', error.message);
      throw error;
    } finally {
      this.isDownloading = false;
    }
  }

  /**
   * Get stream URL for a track
   */
  async _getStreamUrl(trackId) {
    try {
      // Create authentication headers
      const headers = {
        'Authorization': `Bearer ${this.sessionToken}`,
        'User-Agent': 'Spotify/8.10.1 (Windows NT 10.0)',
        'Accept': '*/*',
        'Accept-Encoding': 'gzip, deflate',
        'Origin': 'https://open.spotify.com',
        'Referer': `https://open.spotify.com/track/${trackId}`,
        'Sec-FSP-ID': '',
        'Sec-CH-UA': '"Not?A_Brand";v="81", "Chromium";v="81.0.4103.97"',
        'Sec-Fetch-Dest': 'empty',
        'Sec-Fetch-Mode': 'cors',
        'Sec-Fetch-Site': 'cross-site'
      };

      // Request stream URL from Spotify API
      const response = await fetch(
        `https://api.spotify.com/v1/me/player/play`,
        {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            device_context: {
              device_id: this.sessionToken,
              type: 'computer',
              name: 'Spotify Desktop'
            },
            content_types_allowed: {
              lossless: true
            }
          })
        }
      );

      if (!response.ok) {
        throw new Error(`HTTP error! Status: ${response.status}`);
      }

      const data = await response.json();
      return data.stream_url;
    } catch (error) {
      console.error('Failed to get stream URL:', error.message);
      return null;
    }
  }

  /**
   * Download audio stream with progress tracking
   */
  async _downloadStream(streamUrl, outputPath) {
    try {
      const response = await fetch(streamUrl);
      
      if (!response.ok) {
        throw new Error(`HTTP error! Status: ${response.status}`);
      }

      this.totalBytes = parseInt(response.headers.get('content-length')) || 0;
      const fileStream = fs.createWriteStream(outputPath);
      const totalSize = this.totalBytes || Infinity;

      // Create progress tracking
      let receivedLength = 0;
      
      response.body.on('data', (chunk) => {
        receivedLength += chunk.length;
        this.downloadedBytes = receivedLength;
        
        if (totalSize !== Infinity) {
          this.downloadProgress = Math.round(
            (this.downloadedBytes / totalSize) * 100
          );
          
          // Progress callback if provided
          if (typeof this.onProgress === 'function') {
            this.onProgress(this.downloadProgress);
          }
        }
      });

      return new Promise((resolve, reject) => {
        response.body.pipe(fileStream)
          .on('finish', () => {
            fileStream.close();
            resolve({
              success: true,
              outputPath,
              fileSize: receivedLength,
              downloadSpeed: this._calculateDownloadSpeed()
            });
          })
          .on('error', (error) => reject(error));
      });
    } catch (error) {
      console.error('Stream download failed:', error.message);
      return { success: false, error: error.message };
    }
  }

  /**
   * Decrypt audio data if encrypted
   */
  async decryptAudioData(inputPath, outputPath) {
    try {
      const inputData = fs.readFileSync(inputPath);
      
      // AES decryption (Spotify uses AES-128-CBC)
      const key = crypto.createHash('sha256').update(this.sessionToken).digest(16);
      const iv = Buffer.alloc(16, 0);
      
      const decipher = crypto.createDecipheriv('aes-128-cbc', key, iv);
      let decryptedData = Buffer.concat([
        decipher.update(inputData),
        decipher.final()
      ]);
      
      fs.writeFileSync(outputPath, decryptedData);
      return true;
    } catch (error) {
      console.error('Audio decryption failed:', error.message);
      return false;
    }
  }

  /**
   * Extract track ID from Spotify URI
   */
  _extractTrackId(uri) {
    const patterns = [
      /spotify:track:(\w+)/,
      /track\/([a-zA-Z0-9]+)/,
      /spotify:album:\w+\/(\w+)/
    ];
    
    for (const pattern of patterns) {
      const match = uri.match(pattern);
      if (match && match[1]) return match[1];
    }
    
    return null;
  }

  /**
   * Calculate download speed in KB/s
   */
  _calculateDownloadSpeed() {
    const startTime = Date.now() - 60000; // Last minute
    const downloadedInMinute = this.downloadedBytes - (this.previousBytes || 0);
    return Math.round(downloadedInMinute / 1024); // KB/s
  }

  /**
   * Get download progress information
   */
  getProgress() {
    return {
      isDownloading: this.isDownloading,
      progress: this.downloadProgress,
      downloadedBytes: this.downloadedBytes,
      totalBytes: this.totalBytes,
      speed: this._calculateDownloadSpeed(),
      eta: this._calculateETA()
    };
  }

  /**
   * Calculate estimated time remaining
   */
  _calculateETA() {
    if (this.downloadProgress === 100 || !this.totalBytes) return 0;
    
    const remainingBytes = this.totalBytes - this.downloadedBytes;
    const speed = this._calculateDownloadSpeed();
    
    if (speed <= 0) return Infinity;
    
    return Math.ceil(remainingBytes / (speed * 1024)); // seconds
  }
}

module.exports = LosslessDownloader;