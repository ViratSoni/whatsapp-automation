import express from 'express';
import { config } from './config.js';
import { assertValidAccountKey, sessionManager } from './whatsappManager.js';

export const router = express.Router();

function requireInternalAuth(req, res, next) {
    const token = req.header('X-Internal-Token') || '';
    if (!config.internalApiToken || token !== config.internalApiToken) {
        return res.status(401).json({
            success: false,
            message: 'Unauthorized internal request.',
        });
    }
    return next();
}

router.get('/health', (_req, res) => {
    const sessions = sessionManager.listStatuses();
    res.json({
        success: true,
        service: 'whatsapp-service',
        active_sessions: sessions.length,
        status: sessionManager.getSession('default').getStatus().status,
    });
});

router.use('/api', requireInternalAuth);

router.get('/api/accounts', (_req, res) => {
    res.json({ success: true, data: sessionManager.listStatuses() });
});

async function handleConnect(accountKey, res) {
    try {
        const session = sessionManager.getSession(assertValidAccountKey(accountKey));
        const status = await session.connect();
        res.json({ success: true, data: status });
    } catch (error) {
        res.status(error?.statusCode || 500).json({
            success: false,
            message: error?.message || 'Failed to initiate WhatsApp connection.',
        });
    }
}

function handleStatus(accountKey, res) {
    try {
        const session = sessionManager.getSession(assertValidAccountKey(accountKey));
        res.json({ success: true, data: session.getStatus() });
    } catch (error) {
        res.status(error?.statusCode || 500).json({
            success: false,
            message: error?.message || 'Invalid account key.',
        });
    }
}

async function handleDisconnect(accountKey, req, res) {
    try {
        const session = sessionManager.getSession(assertValidAccountKey(accountKey));
        const logout = Boolean(req.body?.logout);
        const status = await session.disconnect({ logout });
        res.json({ success: true, data: status });
    } catch (error) {
        res.status(error?.statusCode || 500).json({
            success: false,
            message: error?.message || 'Failed to disconnect WhatsApp.',
        });
    }
}

async function handleSendText(accountKey, req, res) {
    try {
        const session = sessionManager.getSession(assertValidAccountKey(accountKey));
        const { to, text } = req.body || {};
        const result = await session.sendTextMessage(to, text);
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(error?.statusCode || 500).json({
            success: false,
            message: error?.message || 'Failed to send WhatsApp message.',
        });
    }
}

async function handleSendMedia(accountKey, req, res) {
    try {
        const session = sessionManager.getSession(assertValidAccountKey(accountKey));
        const { to, media_path, media_type, mimetype, file_name, caption } = req.body || {};
        const result = await session.sendMediaMessage({
            to,
            mediaPath: media_path,
            mediaType: media_type,
            mimetype,
            fileName: file_name,
            caption,
        });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(error?.statusCode || 500).json({
            success: false,
            message: error?.message || 'Failed to send WhatsApp media message.',
        });
    }
}

// Multi-tenant account-scoped endpoints
router.post('/api/accounts/:accountKey/connect', (req, res) => handleConnect(req.params.accountKey, res));
router.get('/api/accounts/:accountKey/status', (req, res) => handleStatus(req.params.accountKey, res));
router.post('/api/accounts/:accountKey/disconnect', (req, res) => handleDisconnect(req.params.accountKey, req, res));
router.post('/api/accounts/:accountKey/send-message', (req, res) => handleSendText(req.params.accountKey, req, res));
router.post('/api/accounts/:accountKey/send-media', (req, res) => handleSendMedia(req.params.accountKey, req, res));

// Legacy single-account endpoints (default workspace)
router.post('/api/whatsapp/connect', (_req, res) => handleConnect('default', res));
router.get('/api/whatsapp/status', (_req, res) => handleStatus('default', res));
router.post('/api/whatsapp/disconnect', (req, res) => handleDisconnect('default', req, res));
router.post('/api/whatsapp/send-message', (req, res) => handleSendText('default', req, res));
router.post('/api/whatsapp/send-media', (req, res) => handleSendMedia('default', req, res));
