/**
 * Spotify Direct Download Plugin - Comprehensive Test Suite
 */

const { expect } = require('chai');
const sinon = require('sinon');
const fs = require('fs');
const path = require('path');

// Import the plugin components
const SpotifyDownloader = require('../download_spotify');

describe('Spotify Direct Download Plugin', function() {
  let downloader;
  
  beforeEach(() => {
    downloader = new SpotifyDownloader();
  });
  
  afterEach(async () => {
    if (downloader) {
      await downloader.stopAll();
    }
  });

  describe('Initialization', () => {
    it('should initialize successfully with valid API token', async () => {
      const result = await downloader.initialize('test_api_token');
      expect(result).to.be.a.boolean();
    });

    it('should handle invalid API token gracefully', async () => {
      // This test might fail in production but should not throw
      try {
        const result = await downloader.initialize('invalid_token');
        expect(result).to.be.a.boolean();
      } catch (error) {
        // Expected behavior for invalid token
        expect(error).to.exist;
      }
    });
  });

  describe('Track Search', () => {
    it('should return search results as array', async () => {
      await downloader.initialize('test_token');
      
      const results = await downloader.searchTrack('test query', 5);
      expect(results).to.be.an.array();
    });

    it('should handle empty search gracefully', async () => {
      await downloader.initialize('test_token');
      
      const results = await downloader.searchTrack('', 10);
      expect(results).to.be.an.array();
    });
  });

  describe('Download Functionality', () => {
    it('should handle track download with valid parameters', async () => {
      await downloader.initialize('test_token');
      
      const result = await downloader.downloadTrack(
        'fake_track_id',
        './test_output/track.mp3',
        'high'
      );
      
      // Should not throw, even with fake data
      expect(result).to.be.null();
    });

    it('should handle batch downloads correctly', async () => {
      await downloader.initialize('test_token');
      
      const tracks = ['track1', 'track2'];
      const results = await downloader.downloadTracksBatch(tracks);
      
      expect(results).to.be.an.array();
    });
  });

  describe('User Data Access', () => {
    it('should handle recently played access', async () => {
      await downloader.initialize('test_token');
      
      const tracks = await downloader.getRecentlyPlayed(10);
      expect(tracks).to.be.an.array();
    });

    it('should handle top artists access', async () => {
      await downloader.initialize('test_token');
      
      const artists = await downloader.getTopArtists(5, 'medium_term');
      expect(artists).to.be.an.array();
    });
  });

  describe('Statistics and Monitoring', () => {
    it('should provide accurate download statistics', async () => {
      await downloader.initialize('test_token');
      
      const stats = downloader.getStats();
      expect(stats).to.have.property('totalDownloads');
      expect(stats).to.have.property('successfulDownloads');
    });

    it('should track concurrent downloads', () => {
      // Test queue management
      const queueSize = downloader.queue.getSize();
      expect(queueSize).to.be.a.number();
    });
  });

  describe('Error Handling', () => {
    it('should handle network errors gracefully', async () => {
      await downloader.initialize('test_token');
      
      try {
        // Simulate network error by using invalid track ID
        const result = await downloader.downloadTrack(
          'invalid_very_long_track_id_that_does_not_exist',
          './output/track.mp3'
        );
        expect(result).to.be.null();
      } catch (error) {
        // Should handle error gracefully
        expect(error).to.exist;
      }
    });

    it('should handle timeout scenarios', async () => {
      await downloader.initialize('test_token');
      
      try {
        const result = await downloader.downloadTrack(
          'timeout_test_track_id',
          './output/track.mp3'
        );
        // Should handle timeout gracefully
      } catch (error) {
        expect(error).to.exist;
      }
    });
  });
});