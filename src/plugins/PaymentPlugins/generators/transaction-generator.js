/**
 * Transaction Generator Module
 * Creates realistic fake transactions with proper formatting
 */

class TransactionGenerator {
    constructor() {
        this.transactionTemplates = this.initializeTemplates();
        this.providers = ['TelegramStars', 'Stripe', 'PayPal', 'CreditCard'];
    }

    initializeTemplates() {
        return {
            purchase: {
                type: 'purchase',
                status: 'completed',
                categories: ['premium', 'subscription', 'donation']
            },
            subscription: {
                type: 'subscription',
                status: 'active',
                interval: 'monthly'
            },
            donation: {
                type: 'donation',
                status: 'processed',
                anonymous: true
            }
        };
    }

    generateRealisticTransaction(amount, currency = 'USD') {
        const template = this.transactionTemplates.purchase;
        const provider = this.providers[Math.floor(Math.random() * this.providers.length)];
        
        return {
            id: `tx_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            amount,
            currency,
            ...template,
            provider,
            timestamp: new Date().toISOString(),
            description: this.generateDescription(amount, template.type),
            fromAddress: `0x${Math.random().toString(36).substr(2, 40)}`,
            toAddress: `0x${Math.random().toString(36).substr(2, 40)}`,
            hash: `0x${Math.random().toString(36).substr(2, 64)}`,
            metadata: {
                userAgent: navigator.userAgent,
                ipAddress: this.generateFakeIP(),
                location: this.generateRandomLocation()
            }
        };
    }

    generateBulkTransactions(count, amountRange = [5, 100]) {
        return Array.from({ length: count }, (_, i) => {
            const amount = amountRange[0] + Math.random() * (amountRange[1] - amountRange[0]));
            const timestamp = new Date(Date.now() - (i + 1) * 86400000); // Each day before
            
            return {
                ...this.generateRealisticTransaction(amount),
                timestamp: timestamp.toISOString(),
                description: this.generateDescription(amount, 'purchase'),
                id: `tx_${timestamp.getTime()}_${Math.random().toString(36).substr(2, 9)}`
            };
        });
    }

    generatePatternBasedTransactions(baseAmount, pattern = 'increasing') {
        const transactions = [];
        let currentAmount = baseAmount;
        
        for (let i = 0; i < 10; i++) {
            switch(pattern) {
                case 'increasing':
                    currentAmount *= (1 + Math.random() * 0.2);
                    break;
                case 'decreasing':
                    currentAmount *= (1 - Math.random() * 0.1);
                    break;
                case 'random':
                    currentAmount = baseAmount * (0.5 + Math.random());
                    break;
            }
            
            transactions.push(this.generateRealisticTransaction(currentAmount));
        }
        
        return transactions;
    }

    generateDescription(amount, type) {
        const descriptions = {
            purchase: [
                `Premium subscription - ${amount.toFixed(2)} USD`,
                'Telegram Premium features activation',
                'Digital service payment',
                'Content unlock fee'
            ],
            subscription: [
                'Monthly premium subscription renewal',
                'Annual premium package',
                'Extended features access'
            ],
            donation: [
                `Donation to support development - ${amount.toFixed(2)} USD`,
                'Charitable contribution',
                'Development fund support'
            ]
        };
        
        return descriptions[type][Math.floor(Math.random() * descriptions[type].length)];
    }

    generateFakeIP() {
        return `${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
    }

    generateRandomLocation() {
        const locations = [
            { city: 'New York', country: 'USA', lat: 40.7128, lng: -74.0060 },
            { city: 'London', country: 'UK', lat: 51.5074, lng: -0.1278 },
            { city: 'Tokyo', country: 'Japan', lat: 35.6762, lng: 139.6503 },
            { city: 'Berlin', country: 'Germany', lat: 52.5200, lng: 13.4050 }
        ];
        return locations[Math.floor(Math.random() * locations.length)];
    }

    getTransactionHistory(count = 10) {
        const history = [];
        
        for (let i = 0; i < count; i++) {
            history.push(this.generateRealisticTransaction(
                Math.random() * 200 + 5,
                ['USD', 'EUR', 'GBP'][Math.floor(Math.random() * 3))]
            );
        }
        
        return history.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    }
}

if (typeof module !== 'undefined') {
    module.exports = TransactionGenerator;
}

export default TransactionGenerator;
