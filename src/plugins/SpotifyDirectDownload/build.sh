#!/bin/bash

# Spotify Direct Download Plugin - Build Script
# Usage: ./build.sh [clean|build|test|publish]

set -e

echo "🚀 Building Spotify Direct Download Plugin..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print status
echo_status() {
    local level=$1
    local message=$2
    
    case $level in
        "info")     echo -e "${BLUE}[INFO]${NC} ${message}" ;;
        "success")  echo -e "${GREEN}[SUCCESS]${NC} ${message}" ;;
        "warning")  echo -e "${YELLOW}[WARNING]${NC} ${message}" ;;
        "error")    echo -e "${RED}[ERROR]${NC} ${message}" ;;
    esac
}

# Clean build directory
clean() {
    echo_status "info" "Cleaning build directory..."
    rm -rf dist/ package-lock.json node_modules/
    mkdir -p dist/{core,utils,tests,examples}
    echo_status "success" "Build directory cleaned"
}

# Build the plugin
build() {
    echo_status "info" "Building plugin..."
    
    # Create distribution structure
    mkdir -p dist/{core,utils,tests,examples,docs}
    
    # Copy core files
    cp index.js dist/
    cp plugin.json dist/
    cp package.json dist/
    cp README.md dist/
    
    # Copy core components
    cp core/* dist/core/
    
    # Copy utilities
    cp utils/* dist/utils/ 2>/dev/null || echo "No utils to copy"
    
    # Copy examples
    if [ -d "examples" ]; then
        cp examples/* dist/examples/
    fi
    
    # Copy documentation
    cp *.md dist/docs/ 2>/dev/null || echo "No documentation files found"
    
    # Create package.json for distribution
    cat > dist/package.json << EOF
{
  "name": "spotify-direct-download",
  "version": "2.0.0",
  "description": "Advanced Spotify Direct Download Plugin for dyrakDGram",
  "main": "index.js",
  "keywords": ["spotify", "download", "music", "plugin", "lossless"],
  "author": "dyrakTeam",
  "license": "MIT"
}
EOF
    
    echo_status "success" "Build completed successfully"
}

# Run tests
run_tests() {
    echo_status "info" "Running integration tests..."
    
    # Basic functionality test
    if [ -f "tests/test-runner.js" ]; then
        node tests/test-runner.js || echo_status "warning" "Some tests failed"
    else
        echo_status "warning" "Test runner not found"
    fi
    
    echo_status "success" "Testing phase completed"
}

# Create distribution package
package() {
    echo_status "info" "Creating distribution package..."
    
    # Create tar.gz package
    tar -czf spotify-direct-download-v2.0.0.tar.gz dist/
    rm -rf dist/
    
    echo_status "success" "Package created: spotify-direct-download-v2.0.0.tar.gz"
}

# Main execution
case ${1:-build} in
    clean)
        clean
        ;;
    build)
        clean && build
        ;;
    test)
        run_tests
        ;;
    package)
        clean && build && package
        ;;
    publish)
        clean && build && run_tests && package
        echo_status "success" "Plugin ready for publication!"
        ;;
    *)
        echo "Usage: $0 {clean|build|test|package|publish}"
        exit 1
        ;;
esac