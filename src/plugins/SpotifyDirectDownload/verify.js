/**
 * Spotify Direct Download Plugin - Verification Script
 */

const fs = require('fs');
const path = require('path');

class PluginVerifier {
  constructor() {
    this.basePath = path.join(__dirname);
    this.results = {
      filesFound: [],
      missingFiles: [],
      errors: []
    };
  }

  verifyFile(filePath) {
    try {
      if (fs.existsSync(filePath)) {
        this.results.filesFound.push(filePath);
        return true;
      } else {
        this.results.missingFiles.push(filePath);
        return false;
      }
    } catch (error) {
      this.results.errors.push({ file: filePath, error: error.message });
      return false;
    }
  }

  runVerification() {
    console.log('🔍 Verifying Spotify Direct Download Plugin...\n');
    
    // Check core files
    const requiredFiles = [
      'index.js',
      'plugin.json',
      'core/SpotifyDownloader.js',
      'core/LosslessDownloader.js',
      'utils/QueueManager.js',
      'tests/download.test.js'
    ];

    requiredFiles.forEach(file => {
      this.verifyFile(path.join(this.basePath, file));
    });

    // Print results
    console.log(`✅ Files verified: ${this.results.filesFound.length}`);
    console.log(`❌ Missing files: ${this.results.missingFiles.length}`);
    console.log(`⚠️  Errors: ${this.results.errors.length}\n`);

    return this.results;
  }
}

// Run verification if called directly
if (require.main === module) {
  const verifier = new PluginVerifier();
  const results = verifier.runVerification();
  console.log('Verification completed!');
}

module.exports = PluginVerifier;