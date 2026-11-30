/**
 * Download Queue Management System
 * Handles concurrent downloads with priority and error handling
 */

class DownloadQueue {
  constructor(options = {}) {
    this.queue = [];
    this.activeDownloads = new Map();
    this.completedDownloads = [];
    this.failedDownloads = [];
    this.maxConcurrent = options.maxConcurrent || 3;
    this.retryAttempts = options.retryAttempts || 2;
    this.timeout = options.timeout || 300000; // 5 minutes
  }

  /**
   * Add a download to the queue
   */
  add(downloadItem, priority = 'normal') {
    const id = `${downloadItem.trackId}_${Date.now()}`;
    
    const queuedItem = {
      id,
      ...downloadItem,
      status: 'queued',
      priority: this._getPriorityValue(priority),
      attempts: 0,
      maxAttempts: this.retryAttempts + 1,
      createdAt: new Date().toISOString(),
      startTime: null,
      endTime: null
    };

    this.queue.push(queuedItem);
    this._sortQueue();
    
    // Try to start downloads if slots available
    this._processQueue();
    
    return id;
  }

  /**
   * Process the download queue
   */
  async _processQueue() {
    while (this.queue.length > 0 && this.activeDownloads.size < this.maxConcurrent) {
      const item = this.queue.shift();
      await this._startDownload(item);
    }
  }

  /**
   * Start a single download
   */
  async _startDownload(item) {
    item.status = 'downloading';
    item.startTime = new Date().toISOString();
    
    // Create promise for this download
    const downloadPromise = this._executeDownload(item);
    
    this.activeDownloads.set(item.id, {
      item,
      promise: downloadPromise,
      progress: 0
    });

    // Handle completion/failure
    downloadPromise
      .then((result) => this._handleSuccess(item, result))
      .catch((error) => this._handleError(item, error));

    // Schedule next queue processing
    setTimeout(() => this._processQueue(), 1000);
  }

  /**
   * Execute the actual download
   */
  async _executeDownload(item) {
    try {
      // This would call the main Spotify downloader
      const result = await this.downloadItem(item);
      return result;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Download item implementation (should be overridden)
   */
  async downloadItem(item) {
    // Override in subclass or provide callback
    throw new Error('downloadItem method not implemented');
  }

  /**
   * Handle successful download
   */
  _handleSuccess(item, result) {
    item.status = 'completed';
    item.endTime = new Date().toISOString();
    item.result = result;
    
    this.activeDownloads.delete(item.id);
    this.completedDownloads.push(item);
  }

  /**
   * Handle download failure
   */
  _handleError(item, error) {
    item.attempts++;
    item.lastError = { message: error.message, timestamp: new Date().toISOString() };
    
    if (item.attempts < item.maxAttempts) {
      // Retry with exponential backoff
      const delay = Math.pow(2, item.attempts - 1) * 1000;
      setTimeout(() => {
        this.queue.unshift(item);
        this._processQueue();
      }, delay);
    } else {
      item.status = 'failed';
      item.endTime = new Date().toISOString();
      this.activeDownloads.delete(item.id);
      this.failedDownloads.push(item);
    }
  }

  /**
   * Get queue status
   */
  getStatus() {
    return {
      queued: this.queue.length,
      active: this.activeDownloads.size,
      completed: this.completedDownloads.length,
      failed: this.failedDownloads.length,
      total: this.queue.length + this.activeDownloads.size + 
             this.completedDownloads.length + this.failedDownloads.length
    };
  }

  /**
   * Cancel a specific download
   */
  cancel(id) {
    const active = this.activeDownloads.get(id);
    if (active) {
      // Cancel implementation would go here
      this._handleError(active.item, new Error('Download cancelled'));
    }
  }

  /**
   * Clear completed downloads
   */
  clearCompleted() {
    this.completedDownloads = [];
  }

  /**
   * Get priority value for sorting
   */
  _getPriorityValue(priority) {
    const priorities = {
      'high': 1,
      'normal': 2,
      'low': 3,
      'bulk': 4
    };
    return priorities[priority] || 2;
  }

  /**
   * Sort queue by priority
   */
  _sortQueue() {
    this.queue.sort((a, b) => a.priority - b.priority);
  }
}

module.exports = DownloadQueue;