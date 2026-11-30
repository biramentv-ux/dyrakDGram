/**
 * Audio Metadata Handler
 * Processes and embeds metadata for downloaded audio files
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

class MetadataHandler {
  constructor() {
    this.metadataCache = new Map();
  }

  /**
   * Extract metadata from Spotify track
   */
  async extractSpotifyMetadata(trackId) {
    try {
      // This would integrate with Spotify Web API
      const trackInfo = await this.getTrackFromAPI(trackId);
      
      return {
        title: trackInfo.name,
        artist: trackInfo.artists.map(a => a.name).join(', '),
        album: trackInfo.album?.name || 'Unknown Album',
        year: trackInfo.album?.release_date?.substring(0, 4) || '',
        genre: trackInfo.album?.genres?.join('; ') || '',
        duration: trackInfo.duration_ms,
        trackNumber: trackInfo.track_number,
        totalTracks: trackInfo.album?.total_tracks || 1,
        explicit: trackInfo.explicit,
        isrc: trackInfo.external_ids?.isrc || '',
        spotifyId: trackInfo.id,
        uri: `spotify:track:${trackInfo.id}`
      };
    } catch (error) {
      console.error('Failed to extract metadata:', error.message);
      return {};
    }
  }

  /**
   * Embed metadata using FFmpeg/ffprobe
   */
  async embedMetadata(inputFile, outputFile, metadata) {
    try {
      const args = ['-i', inputFile];
      
      // Add metadata tags
      if (metadata.title) args.push('-metadata', `title=${this._sanitizeString(metadata.title)}`);
      if (metadata.artist) args.push('-metadata', `artist=${this._sanitizeString(metadata.artist)}`);
      if (metadata.album) args.push('-metadata', `album=${this._sanitizeString(metadata.album)}`);
      if (metadata.year) args.push('-metadata', `date=${metadata.year}`);
      if (metadata.genre) args.push('-metadata', `genre=${this._sanitizeString(metadata.genre)}`);
      if (metadata.trackNumber) args.push('-metadata', `track=${metadata.trackNumber}`);
      if (metadata.isrc) args.push('-metadata', `ISRC=${metadata.isrc}`);
      
      // Add Vorbis comments for FLAC
      if (metadata.spotifyId) {
        args.push('-metadata', `spotify:id=${metadata.spotifyId}`);
      }
      
      // Audio settings - copy streams without re-encoding
      args.push('-c', 'copy');
      
      // Output file
      args.push(outputFile || inputFile);
      
      await this._runFFmpeg(args);
      return true;
    } catch (error) {
      console.error('Failed to embed metadata:', error.message);
      return false;
    }
  }

  /**
   * Embed album artwork
   */
  async embedAlbumArt(inputFile, outputFile, albumArtUrl, coverType = 'front') {
    try {
      const tempImage = path.join(__dirname, `temp_cover_${Date.now()}.jpg`);
      
      // Download album art
      await this.downloadCoverArt(albumArtUrl, tempImage);
      
      const args = [
        '-i', inputFile,
        '-i', tempImage,
        '-map', '0:a',
        '-map', `1:v`,
        '-c:a', 'copy',
        '-c:v', 'mjpeg',
        '-metadata:s:v', `title=${coverType} Cover Art (from FFmpeg)`,
        '-dispositionment:1', '0', // Disable video stream
        outputFile || inputFile
      ];
      
      await this._runFFmpeg(args);
      fs.unlinkSync(tempImage);
      return true;
    } catch (error) {
      console.error('Failed to embed album art:', error.message);
      return false;
    }
  }

  /**
   * Get audio file information using ffprobe
   */
  async getAudioInfo(filePath) {
    try {
      const result = await this._runFFmpeg(['-v', 'json', '-show_format', filePath]);
      return JSON.parse(result);
    } catch (error) {
      console.error('Failed to get audio info:', error.message);
      return null;
    }
  }

  /**
   * Validate audio quality
   */
  async validateQuality(filePath, expectedBitrate = '320k') {
    try {
      const info = await this.getAudioInfo(filePath);
      if (info && info.streams && info.streams[0]) {
        const stream = info.streams[0];
        return {
          bitrate: stream.bit_rate,
          sampleRate: stream.sample_rate,
          channels: stream.channels,
          codec: stream.codec_name,
          duration: stream.duration
        };
      }
    } catch (error) {
      console.error('Quality validation failed:', error.message);
    }
    return null;
  }

  /**
   * Download cover art from URL
   */
  async downloadCoverArt(url, outputPath) {
    const { createWriteStream } = require('fs');
    const http = require('https');
    
    return new Promise((resolve, reject) => {
      const file = createWriteStream(outputPath);
      
      http.get(url, (response) => {
        response.pipe(file);
        file.on('finish', () => resolve());
      }).on('error', (error) => reject(error));
    });
  }

  /**
   * Run FFmpeg command
   */
  _runFFmpeg(args) {
    return new Promise((resolve, reject) => {
      const ffmpeg = spawn('ffmpeg', args, { stdio: 'pipe' });
      let output = '';

      ffmpeg.stdout.on('data', (data) => output += data.toString());
      ffmpeg.stderr.on('data', (data) => output += data.toString());

      ffmpeg.on('close', (code) => {
        if (code === 0) resolve(output);
        else reject(new Error(`FFmpeg failed with code ${code}: ${output}`));
      });

      ffmpeg.on('error', (error) => reject(error));
    });
  }

  /**
   * Sanitize string for metadata
   */
  _sanitizeString(str) {
    if (!str) return '';
    return str.toString()
      .replace(/[<>"'&]/g, '') // Remove special characters
      .substring(0, 255); // Limit length
  }

  /**
   * Get track info from Spotify API (placeholder)
   */
  async getTrackFromAPI(trackId) {
    throw new Error('Not implemented - requires Spotify API integration');
  }
}

module.exports = MetadataHandler;