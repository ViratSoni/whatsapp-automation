import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serviceRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(serviceRoot, '.env') });

export const config = {
    port: Number.parseInt(process.env.PORT || '3001', 10),
    host: process.env.HOST || '127.0.0.1',
    laravelWebhookUrl: process.env.LARAVEL_API_URL || 'http://127.0.0.1:8000/api/internal/whatsapp/events',
    internalApiToken: process.env.INTERNAL_API_TOKEN || '',
    authStateDir: path.resolve(serviceRoot, process.env.AUTH_STATE_DIR || './auth_info_baileys'),
    logLevel: process.env.LOG_LEVEL || 'info',
};
