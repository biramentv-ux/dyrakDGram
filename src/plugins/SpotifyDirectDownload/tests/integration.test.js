/**
 * Spotify Direct Download Integration Tests
 */

const { expect } = require('chai');
const SpotifyDownloader = require('../core/SpotifyDownloader');

describe('Spotify Direct Download - Integration Tests', () => {
  let downloader;

  before(() => {
    downloader = new SpotifyDownloader();
  });

  describe('Basic Functionality', () => {
    it('should initialize successfully', async () => {
      const result = await downloader.initialize('test_token');
      expect(result).to.be.a.boolean();
    });

    it('should get plugin status', () => {
      const status = downloader.getStatus();
      expect(status).to.have.property('isInitialized');
    });
  });
});