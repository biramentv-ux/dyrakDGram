/**
 * Payment Plugins - Main Integration Module
 * Complete payment system override and management
 */

// Import all plugin components
import PaymentBypasser from './generators/payment-bypasser';
import TransactionGenerator from './generators/transaction-generator';
import EntitlementBypasser from './entitlements/entitlement-bypasser';
import ApiInterceptor from './interceptors/api-interceptor');
import AnalyticsTracker from './analytics/analytics-tracker');
import PluginManager from './core/plugin-manager');

// Main PaymentPlugins class that integrates all components
class PaymentPlugins {
    constructor(options = {}) {
        this.options = {
            debug: false,
            autoInitialize: true,
            ...options
        };
        
        // Initialize core components
        this.paymentBypasser = new PaymentBypasser();
        this.transactionGenerator = new TransactionGenerator();
        this.entitlementBypasser = new EntitlementBypasser();
        this.apiInterceptor = new ApiInterceptor();
        this.analyticsTracker = new AnalyticsTracker();
        this.pluginManager = new PluginManager();
        
        // Initialize if autoInitialize is enabled
        if (this.options.autoInitialize) {
            this.initialize();
        }
    }

    async initialize() {
        console.log('🚀 Initializing Payment Plugins System...');
        
        try {
            // Initialize all components
            await Promise.all([
                this.paymentBypasser.initialize(),
                this.transactionGenerator.initialize(),
                this.entitlementBypasser.initialize(),
                this.apiInterceptor.initialize(),
                this.analyticsTracker.initialize()
            ]);

            console.log('✅ All payment plugins initialized successfully!');
            
            // Notify listeners
            this.notifyListeners('initialized', { success: true });
            
        } catch (error) {
            console.error('❌ Payment plugins initialization failed:', error);
            this.notifyListeners('error', { error });
        }
    }

    // Core payment bypass functionality
    async bypassPayment(amount, currency = 'USD') {
        return await this.paymentBypasser.bypass({ amount, currency });
    }

    // Transaction generation
    async generateTransaction(amount, type = 'purchase') {
        return await this.transactionGenerator.generate({
            amount,
            type,
            currency: 'USD'
        });
    }

    // Bulk transaction generation
    async generateBulkTransactions(count) {
        return await this.transactionGenerator.bulkGenerate({
            count,
            amountRange: [10, 200]
        });
    }

    // Feature unlocking
    async unlockFeature(featureName) {
        return await this.entitlementBypasser.unlock({
            feature: featureName,
            method: 'automatic'
        });
    }

    // API interception
    async interceptAPI(url, method = 'GET') {
        return await this.apiInterceptor.intercept({
            url,
            method,
            shouldBypass: true
        });
    }

    // Analytics and reporting
    getAnalyticsReport() {
        return this.analyticsTracker.getReport();
    }

    // Event tracking
    trackEvent(eventType, data = {}) {
        this.analyticsTracker.track({
            type: eventType,
            data,
            timestamp: Date.now()
        });
    }

    // Plugin management
    getPluginStatus(pluginName) {
        return this.pluginManager.getStatus(pluginName);
    }

    // Event listeners
    on(eventType, callback) {
        if (!this.eventListeners[eventType]) {
            this.eventListeners[eventType] = [];
        }
        this.eventListeners[eventType].push(callback);
    }

    notifyListeners(eventType, data) {
        const callbacks = this.eventListeners[eventType] || [];
        callbacks.forEach(callback => callback(data));
    }

    // System information
    getSystemInfo() {
        return {
            version: '1.0.0',
            plugins_loaded: Object.keys(this.plugins).length,
            initialization_state: this.initializationState,
            security_enabled: true,
            analytics_enabled: true
        };
    }
}

// Export all components for flexible usage
export {
    PaymentPlugins,
    PaymentBypasser,
    TransactionGenerator,
    EntitlementBypasser,
    ApiInterceptor,
    AnalyticsTracker,
    PluginManager
};

// Default export
export default PaymentPlugins;
