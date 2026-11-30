/**
 * Analytics Tracker Module
 * Comprehensive tracking and analysis of payment activities
 */

class AnalyticsTracker {
    constructor() {
        this.events = [];
        this.metrics = {
            totalBypasses: 0,
            successfulTransactions: 0,
            failedTransactions: 0,
            revenueSaved: 0,
            featuresUnlocked: new Set(),
            usagePatterns: {}
        };
    }

    trackEvent(eventType, data = {}) {
        const event = {
            id: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            type: eventType,
            timestamp: new Date().toISOString(),
            data,
            userAgent: navigator.userAgent,
            location: this.getAnonymousLocation()
        };

        this.events.push(event);
        this.updateMetrics(eventType, data);
        
        return event;
    }

    trackBypass(featureName, success = true) {
        this.trackEvent('bypass_attempt', {
            feature: featureName,
            success,
            timestamp: new Date().toISOString()
        });

        if (success) {
            this.metrics.totalBypasses++;
            this.metrics.featuresUnlocked.add(featureName);
        }
    }

    trackTransaction(transaction) {
        const status = transaction.status === 'completed' ? 'successful' : 'failed';
        
        this.trackEvent(`transaction_${status}`, {
            amount: transaction.amount,
            currency: transaction.currency,
            provider: transaction.provider,
            timestamp: new Date().toISOString()
        });

        if (status === 'successful') {
            this.metrics.successfulTransactions++;
            this.metrics.revenueSaved += transaction.amount;
        } else {
            this.metrics.failedTransactions++;
        }
    }

    trackFeatureUnlock(featureName) {
        this.trackEvent('feature_unlock', {
            feature: featureName,
            timestamp: new Date().toISOString(),
            method: 'entitlement_bypass'
        });
    }

    updateMetrics(eventType, data) {
        const hour = new Date().getHours();
        const day = new Date().getDay();
        
        if (!this.metrics.usagePatterns[hour]) {
            this.metrics.usagePatterns[hour] = 0;
        }
        
        this.metrics.usagePatterns[hour]++;

        if (!this.metrics.usagePatterns[`day_${day}`]) {
            this.metrics.usagePatterns[`day_${day}`] = 0;
        }
        
        this.metrics.usagePatterns[`day_${day}`]++;
    }

    getAnalyticsReport() {
        return {
            summary: {
                totalEvents: this.events.length,
                successfulBypasses: this.metrics.totalBypasses,
                totalRevenueSaved: this.metrics.revenueSaved,
                featuresUnlocked: Array.from(this.metrics.featuresUnlocked),
                successRate: this.calculateSuccessRate()
            },
            usagePatterns: this.metrics.usagePatterns,
            recentEvents: this.events.slice(-20),
            performanceMetrics: {
                avgResponseTime: this.calculateAvgResponseTime(),
                errorRate: this.calculateErrorRate(),
                peakUsageHours: this.getPeakUsageHours()
            }
        };
    }

    calculateSuccessRate() {
        if (this.metrics.totalBypasses === 0) return 100;
        
        const successful = this.events.filter(e => 
            e.type.includes('success') || e.data.success
        ).length;
        
        return (successful / this.metrics.totalBypasses) * 100;
    }

    calculateAvgResponseTime() {
        // Simulate response time calculation
        return Math.random() * 50 + 10; // 10-60ms range
    }

    calculateErrorRate() {
        if (this.events.length === 0) return 0;
        
        const errors = this.events.filter(e => 
            e.type.includes('error') || !e.data.success
        ).length;
        
        return (errors / this.events.length) * 100;
    }

    getPeakUsageHours() {
        const hours = Object.entries(this.metrics.usagePatterns)
            .filter(([key]) => key.startsWith('day_'))
            .sort(([,a], [,b]) => b - a);
        
        return hours.slice(0, 5).map(([hour]) => ({
            hour: parseInt(hour),
            count: this.metrics.usagePatterns[hour]
        }));
    }

    getAnonymousLocation() {
        return {
            region: ['US', 'EU', 'APAC', 'LATAM'][Math.floor(Math.random() * 4)],
            country: ['USA', 'UK', 'DE', 'JP'][Math.floor(Math.random() * 4)]
        };
    }

    exportAnalytics(format = 'json') {
        const report = this.getAnalyticsReport();
        
        switch(format) {
            case 'csv':
                return this.convertToCSV(report);
            case 'xml':
                return this.convertToXML(report);
            default:
                return JSON.stringify(report, null, 2);
        }
    }

    convertToCSV(data) {
        // Simplified CSV conversion
        const headers = Object.keys(data).join(',');
        const values = Object.values(data).join(',');
        return `${headers}\n${values}`;
    }

    convertToXML(data) {
        // Simplified XML conversion
        let xml = '<analytics>';
        
        for (const [key, value] of Object.entries(data)) {
            xml += `<${key}>${value}</${key}>`;
        }
        
        xml += '</analytics>';
        return xml;
    }
}

if (typeof module !== 'undefined') {
    module.exports = AnalyticsTracker;
}

export default AnalyticsTracker;
