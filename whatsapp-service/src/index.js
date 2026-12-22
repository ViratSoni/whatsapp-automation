import express from 'express';
import { config } from './config.js';
import { router } from './routes.js';
import { sessionManager } from './whatsappManager.js';

if (!config.internalApiToken) {
    console.error('FATAL: INTERNAL_API_TOKEN is not configured in whatsapp-service/.env');
    process.exit(1);
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '5mb' }));
app.use('/', router);

const server = app.listen(config.port, config.host, async () => {
    console.log(`WhatsApp Baileys service listening on http://${config.host}:${config.port}`);
    await sessionManager.restoreAllSessions();
});

async function handleShutdown(signal) {
    console.log(`Received ${signal}. Shutting down WhatsApp service gracefully...`);
    await sessionManager.shutdownAll();
    server.close(() => {
        process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => handleShutdown('SIGINT'));
process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
    console.error('Unhandled rejection in WhatsApp service:', reason);
});
process.on('uncaughtException', (err) => {
    console.error('Uncaught exception in WhatsApp service:', err);
});
