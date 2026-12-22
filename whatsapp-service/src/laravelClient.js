import { config } from './config.js';

/**
 * Sends internal WhatsApp events to the Laravel backend over authenticated HTTP.
 * Never throws unhandled rejections so transient Laravel downtime does not crash Baileys.
 */
export async function sendEventToLaravel(eventType, payload, logger) {
    if (!config.laravelWebhookUrl) {
        return false;
    }

    const body = JSON.stringify({
        event: eventType,
        payload,
        timestamp: new Date().toISOString(),
    });

    try {
        const response = await fetch(config.laravelWebhookUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'X-Internal-Token': config.internalApiToken,
            },
            body,
            signal: AbortSignal.timeout(8000),
        });

        if (!response.ok) {
            const text = await response.text().catch(() => '');
            logger?.warn({ status: response.status, eventType, body: text.slice(0, 300) }, 'Laravel webhook rejected event');
            return false;
        }

        return true;
    } catch (error) {
        logger?.warn({ err: error?.message, eventType }, 'Failed to deliver event to Laravel webhook');
        return false;
    }
}
