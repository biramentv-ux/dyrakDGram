/**
 * Spotify Direct Download Plugin - Usage Examples
 */

const { SpotifyDownloader, LosslessDownloader, QualityLevels } = require('../core');

// Example 1: Basic Track Search and Download
async function basicUsage() {
  try {
    // Initialize the downloader
    const downloader = new SpotifyDownloader();
    await downloader.initialize('your_spotify_api_token_here');
    
    // Search for a track
    console.log('🔍 Searching for tracks...');
    const searchResults = await downloader.searchTrack('John Lennon Imagine');
    
    if (searchResults.length > 0) {
      const track = searchResults[0];
      console.log(`Found: ${track.name} by ${track.artists.join(', ')}`);
    }
    
    // Download a single track
    const downloadResult = await downloader.downloadTrack(
      'track_id_here',
      './downloads/',
      QualityLevels.HIGH_QUALITY
    );
    
    if (downloadResult) {
      console.log(`✅ Downloaded: ${downloadResult.filename}`);
    }
  } catch (error) {
    console.error('Error in basic usage:', error.message);
  }
}

// Example 2: Batch Download Multiple Tracks
async function batchDownload() {
  try {
    const downloader = new SpotifyDownloader();
    await downloader.initialize('your_spotify_api_token_here');
    
    // List of track IDs to download
    const trackIds = [
      'track_id_1',
      'track_id_2',
      'track_id_3',
      'track_id_4'
    ];
    
    console.log(`📥 Starting batch download of ${trackIds.length} tracks...`);
    const results = await downloader.downloadTracksBatch(trackIds, {
      concurrent: 2,
      outputPath: './batch_downloads/'
    });
    
    console.log(`✅ Batch download completed. ${results.length} tracks downloaded.`);
  } catch (error) {
    console.error('Error in batch download:', error.message);
  }
}

// Example 3: Lossless Audio Download
async function losslessDownload() {
  try {
    const losslessDownloader = new LosslessDownloader();
    await losslessDownloader.initialize('your_spotify_api_token_here');
    
    console.log('🎵 Starting lossless download...');
    const result = await losslessDownloader.downloadLossless(
      'track_id_here',
      './lossless_downloads/',
      {
        bitRate: 320,
        sampleRate: 48000,
        channels: 2,
        quality: 'flac'
      }
    );
    
    if (result) {
      console.log(`✅ Lossless download completed: ${result.filename}`);
    }
  } catch (error) {
    console.error('Error in lossless download:', error.message);
  }
}

// Example 4: User Profile Integration
async function userProfileIntegration() {
  try {
    const downloader = new SpotifyDownloader();
    await downloader.initialize('your_spotify_api_token_here');
    
    // Get recently played tracks
    console.log('🎵 Getting recently played tracks...');
    const recentTracks = await downloader.getRecentlyPlayed(20);
    console.log(`Found ${recentTracks.length} recently played tracks`);
    
    // Get top artists
    console.log('🎨 Getting top artists...');
    const topArtists = await downloader.getTopArtists(10, 'medium_term');
    console.log(`Found ${topArtists.length} top artists`);
  } catch (error) {
    console.error('Error in user profile integration:', error.message);
  }
}

// Example 5: Advanced Download with Custom Options
async function advancedDownload() {
  try {
    const downloader = new SpotifyDownloader();
    await downloader.initialize('your_spotify_api_token_here');
    
    // Custom download options
    const options = {
      quality: QualityLevels.LOSSLESS,
      format: 'flac',
      outputDirectory: './advanced_downloads/',
      metadata: true,
      coverArt: true,
      maxBitRate: 1411, // kbps for lossless
      sampleRate: 48000,
      channels: 2,
      timeout: 60000, // 60 seconds
      retryAttempts: 3
    };
    
    const result = await downloader.downloadTrack(
      'track_id_here',
      './advanced_downloads/',
      options
    );
    
    if (result) {
      console.log('✅ Advanced download completed successfully');
    }
  } catch (error) {
    console.error('Error in advanced download:', error.message);
  }
}

// Example 6: Error Handling and Retry Logic
async function errorHandlingExample() {
  try {
    const downloader = new SpotifyDownloader();
    await downloader.initialize('your_spotify_api_token_here');
    
    // Add event listeners for monitoring
    downloader.on('downloadStart', (track) => {
      console.log(`📥 Starting download: ${track.name}`);
    });
    
    downloader.on('progress', ({ track, progress }) => {
      console.log(`Progress: ${Math.round(progress * 100)}%`);
    });
    
    downloader.on('complete', (result) => {
      console.log(`✅ Download completed: ${result.filename}`);
    });
    
    downloader.on('error', (error) => {
      console.error('❌ Download error:', error.message);
    });
  } catch (error) {
    console.error('Error in error handling example:', error.message);
  }
}

// Example 7: Search and Auto-Download
async function searchAndAutoDownload() {
  try {
    const downloader = new SpotifyDownloader();
    await downloader.initialize('your_spotify_api_token_here');
    
    // Search for tracks
    console.log('🔍 Searching for "Bohemian Rhapsody"...');
    const results = await downloader.searchTrack('Bohemian Rhapsody Queen');
    
    if (results.length > 0) {
      const track = results[0]; // Get first result
      console.log(`Found: ${track.name} by ${track.artists.join(', ')}`);
      
      // Auto-download the found track
      await downloader.downloadTrack(
        track.id,
        './auto_downloads/',
        QualityLevels.HIGH_QUALITY
      );
    }
  } catch (error) {
    console.error('Error in search and auto download:', error.message);
  }
}

// Example 8: Download Statistics Monitoring
async function monitorStatistics() {
  try {
    const downloader = new SpotifyDownloader();
    await downloader.initialize('your_spotify_api_token_here');
    
    // Monitor download statistics
    setInterval(() => {
      const stats = downloader.getStats();
      console.log(`📊 Downloads: ${stats.totalDownloads} | Queue: ${downloader.queue.getSize()}`);
    }, 5000); // Update every 5 seconds
  } catch (error) {
    console.error('Error monitoring statistics:', error.message);
  }
}

// Export all examples for testing
module.exports = {
  basicUsage,
  batchDownload,
  losslessDownload,
  userProfileIntegration,
  advancedDownload,
  errorHandlingExample,
  searchAndAutoDownload,
  monitorStatistics
};

// Run example if this file is executed directly
if (require.main === module) {
  // Uncomment the example you want to run:
  // basicUsage();
  // batchDownload();
  // losslessDownload();
  console.log('Available examples:');
  console.log('- basicUsage()');
  console.log('- batchDownload()');
  console.log('- losslessDownload()');
  console.log('- userProfileIntegration()');
  console.log('- advancedDownload()');
  console.log('- errorHandlingExample()');
  console.log('- searchAndAutoDownload()');
  console.log('- monitorStatistics()');
}