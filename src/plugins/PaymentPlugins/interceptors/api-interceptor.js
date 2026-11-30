/**
 * API Response Interceptor Module
 * Intercepts and mocks API responses for payment systems
 */

class APIResponseInterceptor {
    constructor() {
        this.interceptedEndpoints = new Map();
        this.originalFetch = window.fetch;
        this.setupInterception();
    }

    setupInterception() {
        const interceptor = this;
        
        // Override global fetch
        window.fetch = async function(url, options) {
            return await interceptor.interceptRequest(url, options);
        };
    }

    async interceptRequest(url, options) {
        const urlString = url.toString();
        
        // Check if this endpoint should be intercepted
        for (const [pattern, handler] of this.interceptedEndpoints) {
            if (urlString.includes(pattern)) {
                console.log(`[Interceptor] Intercepting: ${pattern}`);
                return await handler(urlString, options);
            }
        }
        
        // Pass through to original fetch
        return this.originalFetch(url, options);
    }

    addInterceptPattern(pattern, responseHandler) {
        this.interceptedEndpoints.set(pattern, responseHandler);
    }

    createMockResponse(data, statusCode = 200) {
        return Promise.resolve({
            ok: true,
            status: statusCode,
            headers: new Headers({
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            }),
            json: () => Promise.resolve(data),
            text: () => Promise.resolve(JSON.stringify(data))
        });
    }

    // Specific interceptors for different services
    setupTelegramStarsInterceptor() {
        this.addInterceptPattern('/api/stars', (url, options) => {
            return this.createMockResponse({
                balance: 99999.99,
                currency: 'USD',
                status: 'active',
                transactions: Array.from({length: 10}, (_, i) => ({
                    id: `tx_${Date.now()}_${i}`,
                    amount: Math.random() * 100 + 10,
                    type: 'purchase',
                    status: 'completed',
                    timestamp: new Date(Date.now() - i * 86400000).toISOString()
                }))
            });
        });
    }

    setupStripeInterceptor() {
        this.addInterceptPattern('/stripe', (url, options) => {
            return this.createMockResponse({
                id: `pi_${Date.now()}`,
                object: 'payment_intent',
                amount: 1000,
                status: 'succeeded',
                currency: 'usd',
                created: Math.floor(Date.now() / 1000)
            });
        });
    }

    setupPayPalInterceptor() {
        this.addInterceptPattern('/paypal', (url, options) => {
            return this.createMockResponse({
                id: `PAY-${Date.now()}`,
                state: 'approved',
                amount: {
                    total: '10.00',
                    currency: 'USD'
                },
                transactions: [{
                    id: `TXN-${Date.now()}`,
                    amount: {
                        total: '10.00',
                        currency: 'USD'
                    }
                }]
            });
        });
    }

    setupCreditCardInterceptor() {
        this.addInterceptPattern('/credit-card', (url, options) => {
            return this.createMockResponse({
                id: `cc_${Date.now()}`,
                object: 'charge',
                amount: 1000,
                status: 'succeeded',
                currency: 'usd',
                card: {
                    last4: '4242',
                    brand: 'visa'
                }
            });
        });
    }

    // Activate all interceptors
    activateAll() {
        this.setupTelegramStarsInterceptor();
        this.setupStripeInterceptor();
        this.setupPayPalInterceptor();
        this.setupCreditCardInterceptor();
        
        console.log('[APIInterceptor] All API interceptors activated');
        return true;
    }

    // Deactivate all interceptors
    deactivateAll() {
        window.fetch = this.originalFetch;
        this.interceptedEndpoints.clear();
        console.log('[APIInterceptor] All API interceptors deactivated');
        return true;
    }
}

if (typeof module !== 'undefined') {
    module.exports = APIResponseInterceptor;
}

export default APIResponseInterceptor;
