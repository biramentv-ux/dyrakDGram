/**
 * Audio Format Conversion Engine
 * Handles format conversion and quality optimization
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

class ConversionEngine {
  constructor() {
    this.conversionProfiles = {
      'lossless': {
        format: 'flac',
        bitrate: null,
        sampleRate: '44100',
        channels: 2
      },
      'high_quality': {
        format: 'mp3',
        bitrate: '320k',
        sampleRate: '48000',
        channels: 2,
        vbr: true
      },
      'standard': {
        format: 'mp3',
        bitrate: '192k',
        sampleRate: '44100',
        channels: 2,
        vbr: true
      },
      'mobile': {
        format: 'mp3',
        bitrate: '128k',
        sampleRate: '44100',
        channels: 2,
        vbr: false
      }
    };
  }

  /**
   * Convert audio to specified format and quality
   */
  async convert(inputFile, outputFile, profile = 'high_quality') {
    try {
      const conversionProfile = this.conversionProfiles[profile];
      if (!conversionProfile) throw new Error(`Unknown profile: ${profile}`);

      // Create output directory if needed
      const outputDir = path.dirname(outputFile);
      if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      const args = ['-i', inputFile];

      // Add conversion parameters based on profile
      this._addConversionArgs(args, conversionProfile);

      // Output file
      args.push('-y'); // Overwrite if exists
      args.push(outputFile);

      await this._runFFmpeg(args);
      return true;
    } catch (error) {
      console.error('Conversion failed:', error.message);
      return false;
    }
  }

  /**
   * Convert multiple files in batch
   */
  async convertBatch(inputFiles, outputDir, profile = 'high_quality') {
    const results = [];
    
    for (const inputFile of inputFiles) {
      try {
        const outputPath = path.join(outputDir, `
          ${path.basenameWithoutExt(path.basename(inputFile))}_converted.${this.conversionProfiles[profile].format}`
        );
        
        const success = await this.convert(inputFile, outputPath, profile);
        results.push({ input: inputFile, output: outputPath, success });
      } catch (error) {
        results.push({ input: inputFile, output: null, error: error.message });
      }
    }
    
    return results;
  }

  /**
   * Get audio file format information
   */
  async getFormatInfo(filePath) {
    try {
      const args = [
        '-v', 'json',
        '-show_format',
        '-show_streams',
        filePath
      ];
      
      const output = await this._runFFmpeg(args);
      return JSON.parse(output);
    } catch (error) {
      console.error('Failed to get format info:', error.message);
      return null;
    }
  }

  /**
   * Analyze audio quality metrics
   */
  async analyzeQuality(filePath) {
    try {
      const formatInfo = await this.getFormatInfo(filePath);
      if (!formatInfo || !formatInfo.streams[0]) return null;

      const stream = formatInfo.streams[0];
      
      return {
        bitrate: parseInt(stream.bit_rate) || 0,
        sampleRate: parseInt(stream.sample_rate) || 0,
        channels: parseInt(stream.channels) || 1,
        codec: stream.codec_name,
        duration: parseFloat(formatInfo.format.duration) || 0,
        fileSize: parseInt(formatInfo.format.file_size) || 0
      };
    } catch (error) {
      console.error('Quality analysis failed:', error.message);
      return null;
    }
  }

  /**
   * Add conversion arguments based on profile
   */
  _addConversionArgs(args, profile) {
    // Audio codec
    if (profile.format === 'flac') {
      args.push('-c:a', 'flac');
    } else if (profile.format === 'mp3') {
      args.push('-c:a', 'libmp3lame');
      args.push('-b:a', profile.bitrate);
      
      if (profile.vbr) {
        args.push('-vbr', '0'); // CBR for high quality
      }
    } else if (profile.format === 'aac') {
      args.push('-c:a', 'aac');
      args.push('-b:a', profile.bitrate);
    }

    // Sample rate
    if (profile.sampleRate) {
      args.push('-ar', profile.sampleRate);
    }

    // Channels
    if (profile.channels) {
      args.push('-ac', profile.channels.toString());
    }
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
}

module.exports = ConversionEngine;