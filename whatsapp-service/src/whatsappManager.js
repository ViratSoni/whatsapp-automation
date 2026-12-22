import fs from 'node:fs/promises';
import path from 'node:path';
import makeWASocket, {
    Browsers,
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
    useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import QRCode from 'qrcode';
import pino from 'pino';
import { config } from './config.js';
import { sendEventToLaravel } from './laravelClient.js';

export const CONNECTION_STATES = {
    DISCONNECTED: 'disconnected',
    CONNECTING: 'connecting',
    WAITING_FOR_QR: 'waiting_for_qr',
    CONNECTED: 'connected',
    RECONNECTING: 'reconnecting',
    LOGGED_OUT: 'logged_out',
    CONNECTION_ERROR: 'connection_error',
};

const MAX_SEEN_MESSAGE_IDS = 2000;
const ACCOUNT_KEY_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

export function assertValidAccountKey(accountKey) {
    const key = String(accountKey || 'default').trim();
    if (!ACCOUNT_KEY_REGEX.test(key)) {
        const err = new Error('Invalid WhatsApp account key.');
        err.statusCode = 422;
        throw err;
    }
    return key;
}

function extractPhoneFromJid(jid) {
    if (!jid) return null;
    const localPart = jid.split('@')[0] || '';
    return localPart.split(':')[0] || null;
}

export function formatToJid(phoneOrJid) {
    const trimmed = String(phoneOrJid || '').trim();
    if (!trimmed) {
        throw new Error('Recipient phone number or JID is required.');
    }
    if (trimmed.includes('@')) {
        return trimmed;
    }
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length < 7) {
        throw new Error('Invalid WhatsApp phone number.');
    }
    return `${digits}@s.whatsapp.net`;
}

function mapAckStatus(statusCode) {
    switch (statusCode) {
        case 0:
            return 'failed';
        case 1:
            return 'pending';
        case 2:
            return 'sent';
        case 3:
            return 'delivered';
        case 4:
        case 5:
            return 'read';
        default:
            return null;
    }
}

function extractMessagePayload(messageObj) {
    if (!messageObj) {
        return { type: 'unknown', content: '', media: null };
    }

    const unwrapped =
        messageObj.deviceSentMessage?.message ||
        messageObj.ephemeralMessage?.message ||
        messageObj.viewOnceMessage?.message ||
        messageObj.viewOnceMessageV2?.message ||
        messageObj;

    if (typeof unwrapped.conversation === 'string') {
        return { type: 'text', content: unwrapped.conversation, media: null };
    }
    if (unwrapped.extendedTextMessage?.text) {
        return { type: 'text', content: unwrapped.extendedTextMessage.text, media: null };
    }
    if (unwrapped.imageMessage) {
        return {
            type: 'image',
            content: unwrapped.imageMessage.caption || '',
            media: {
                mimetype: unwrapped.imageMessage.mimetype || 'image/jpeg',
                fileLength: Number(unwrapped.imageMessage.fileLength || 0) || null,
            },
        };
    }
    if (unwrapped.videoMessage) {
        return {
            type: 'video',
            content: unwrapped.videoMessage.caption || '',
            media: {
                mimetype: unwrapped.videoMessage.mimetype || 'video/mp4',
                fileLength: Number(unwrapped.videoMessage.fileLength || 0) || null,
            },
        };
    }
    if (unwrapped.audioMessage) {
        return {
            type: 'audio',
            content: '',
            media: {
                mimetype: unwrapped.audioMessage.mimetype || 'audio/ogg',
                ptt: Boolean(unwrapped.audioMessage.ptt),
            },
        };
    }
    if (unwrapped.documentMessage) {
        return {
            type: 'document',
            content: unwrapped.documentMessage.caption || unwrapped.documentMessage.fileName || '',
            media: {
                mimetype: unwrapped.documentMessage.mimetype || 'application/octet-stream',
                fileName: unwrapped.documentMessage.fileName || null,
                fileLength: Number(unwrapped.documentMessage.fileLength || 0) || null,
            },
        };
    }

    return { type: 'unsupported', content: '', media: null };
}

class WhatsAppSession {
    constructor(accountKey, logger) {
        this.accountKey = assertValidAccountKey(accountKey);
        this.logger = logger.child({ accountKey: this.accountKey });
        this.baileysLogger = pino({ level: 'silent' });
        this.sock = null;
        this.socketGeneration = 0;
        this.state = CONNECTION_STATES.DISCONNECTED;
        this.phoneNumber = null;
        this.displayName = null;
        this.qrDataUrl = null;
        this.qrUpdatedAt = null;
        this.lastError = null;
        this.updatedAt = new Date().toISOString();
        this.isConnecting = false;
        this.manualDisconnect = false;
        this.reconnectAttempts = 0;
        this.reconnectTimer = null;
        this.seenMessageIds = new Set();
    }

    async resolveAuthDir() {
        const scopedDir = path.join(config.authStateDir, 'accounts', this.accountKey);
        if (this.accountKey === 'default') {
            try {
                await fs.access(path.join(scopedDir, 'creds.json'));
                return scopedDir;
            } catch {
                try {
                    await fs.access(path.join(config.authStateDir, 'creds.json'));
                    return config.authStateDir;
                } catch {
                    return scopedDir;
                }
            }
        }
        return scopedDir;
    }

    getStatus() {
        return {
            account_key: this.accountKey,
            status: this.state,
            phone_number: this.phoneNumber,
            display_name: this.displayName,
            qr_code: this.qrDataUrl,
            qr_updated_at: this.qrUpdatedAt,
            last_error: this.lastError,
            updated_at: this.updatedAt,
        };
    }

    async hasSavedSession() {
        try {
            const dir = await this.resolveAuthDir();
            await fs.access(path.join(dir, 'creds.json'));
            return true;
        } catch {
            return false;
        }
    }

    trackMessageId(id) {
        if (!id) return false;
        if (this.seenMessageIds.has(id)) {
            return false;
        }
        this.seenMessageIds.add(id);
        if (this.seenMessageIds.size > MAX_SEEN_MESSAGE_IDS) {
            const oldest = this.seenMessageIds.values().next().value;
            this.seenMessageIds.delete(oldest);
        }
        return true;
    }

    async setState(newState, extra = {}) {
        this.state = newState;
        this.updatedAt = new Date().toISOString();
        if ('lastError' in extra) {
            this.lastError = extra.lastError;
        }
        if ('qrDataUrl' in extra) {
            this.qrDataUrl = extra.qrDataUrl;
            this.qrUpdatedAt = extra.qrDataUrl ? this.updatedAt : null;
        }
        await sendEventToLaravel('connection.update', this.getStatus(), this.logger);
    }

    clearReconnectTimer() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }

    async clearAuthState() {
        try {
            const dir = await this.resolveAuthDir();
            if (dir === config.authStateDir) {
                // Only remove credential files from root directory for legacy 'default'
                const entries = await fs.readdir(dir, { withFileTypes: true });
                for (const entry of entries) {
                    if (entry.name === 'accounts') continue;
                    await fs.rm(path.join(dir, entry.name), { recursive: true, force: true });
                }
            } else {
                await fs.rm(dir, { recursive: true, force: true });
            }
        } catch (err) {
            this.logger.warn({ err: err?.message }, 'Failed to remove auth state directory');
        }
    }

    async connect() {
        if (this.isConnecting || this.state === CONNECTION_STATES.CONNECTED) {
            return this.getStatus();
        }

        this.clearReconnectTimer();
        this.manualDisconnect = false;
        this.isConnecting = true;

        try {
            const authDir = await this.resolveAuthDir();
            await fs.mkdir(authDir, { recursive: true });
            await this.setState(
                this.reconnectAttempts > 0 ? CONNECTION_STATES.RECONNECTING : CONNECTION_STATES.CONNECTING,
                { lastError: null }
            );

            if (this.sock) {
                try {
                    this.sock.ev.removeAllListeners();
                    this.sock.ws?.close();
                } catch {
                    // ignore cleanup errors
                }
                this.sock = null;
            }

            const generation = ++this.socketGeneration;
            const { state, saveCreds } = await useMultiFileAuthState(authDir);

            let version;
            try {
                const versionInfo = await fetchLatestBaileysVersion();
                version = versionInfo.version;
            } catch {
                version = undefined;
            }

            const sock = makeWASocket({
                ...(version ? { version } : {}),
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(state.keys, this.baileysLogger),
                },
                logger: this.baileysLogger,
                printQRInTerminal: false,
                browser: Browsers.ubuntu(`WA Automation (${this.accountKey})`),
                syncFullHistory: false,
                markOnlineOnConnect: false,
            });

            this.sock = sock;

            sock.ev.on('creds.update', async () => {
                if (generation !== this.socketGeneration) return;
                await saveCreds();
            });

            sock.ev.on('connection.update', async (update) => {
                if (generation !== this.socketGeneration) return;
                const { connection, lastDisconnect, qr } = update;

                if (qr) {
                    try {
                        const qrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
                        this.isConnecting = false;
                        await this.setState(CONNECTION_STATES.WAITING_FOR_QR, {
                            qrDataUrl,
                            lastError: null,
                        });
                    } catch (qrErr) {
                        this.logger.error({ err: qrErr?.message }, 'QR generation error');
                    }
                }

                if (connection === 'open') {
                    this.isConnecting = false;
                    this.reconnectAttempts = 0;
                    this.phoneNumber = extractPhoneFromJid(sock.user?.id);
                    this.displayName = sock.user?.name || null;
                    this.logger.info({ phone: this.phoneNumber }, 'WhatsApp connected');
                    await this.setState(CONNECTION_STATES.CONNECTED, {
                        qrDataUrl: null,
                        lastError: null,
                    });
                }

                if (connection === 'close') {
                    this.isConnecting = false;
                    const boomError =
                        lastDisconnect?.error instanceof Boom
                            ? lastDisconnect.error
                            : new Boom(lastDisconnect?.error || 'Connection closed');
                    const statusCode = boomError.output?.statusCode;
                    const isLoggedOut = statusCode === DisconnectReason.loggedOut;

                    this.logger.warn({ statusCode, manual: this.manualDisconnect }, 'WhatsApp connection closed');

                    if (this.manualDisconnect) {
                        await this.setState(CONNECTION_STATES.DISCONNECTED, {
                            qrDataUrl: null,
                            lastError: null,
                        });
                        return;
                    }

                    if (isLoggedOut) {
                        this.phoneNumber = null;
                        this.displayName = null;
                        this.reconnectAttempts = 0;
                        await this.clearAuthState();
                        await this.setState(CONNECTION_STATES.LOGGED_OUT, {
                            qrDataUrl: null,
                            lastError: 'WhatsApp session was logged out. Please scan a new QR code.',
                        });
                        return;
                    }

                    this.reconnectAttempts += 1;
                    const delayMs = Math.min(30000, 2000 * Math.pow(2, Math.min(this.reconnectAttempts - 1, 4)));
                    await this.setState(CONNECTION_STATES.RECONNECTING, {
                        qrDataUrl: null,
                        lastError: boomError.message || 'Connection interrupted. Reconnecting...',
                    });

                    this.clearReconnectTimer();
                    this.reconnectTimer = setTimeout(() => {
                        this.connect().catch((err) => {
                            this.logger.error({ err: err?.message }, 'Scheduled reconnect failed');
                        });
                    }, delayMs);
                }
            });

            sock.ev.on('messages.upsert', async (event) => {
                if (generation !== this.socketGeneration) return;
                if (event.type !== 'notify') return;

                for (const msg of event.messages || []) {
                    let remoteJid = msg.key?.remoteJid;
                    const messageId = msg.key?.id;

                    if (!remoteJid || remoteJid === 'status@broadcast') continue;
                    if (!msg.message) continue;

                    if (remoteJid.endsWith('@lid')) {
                        const altJid =
                            msg.key?.remoteJidAlt ||
                            (await this.sock?.signalRepository?.lidMapping?.getPNForLID?.(remoteJid).catch(() => null));
                        if (altJid && altJid.includes('@s.whatsapp.net')) {
                            remoteJid = altJid;
                        } else {
                            continue;
                        }
                    }

                    if (!this.trackMessageId(messageId)) continue;

                    const parsed = extractMessagePayload(msg.message);
                    if (parsed.type === 'unknown' || parsed.type === 'unsupported') continue;

                    const timestampSec = Number(msg.messageTimestamp || Math.floor(Date.now() / 1000));

                    await sendEventToLaravel(
                        'messages.upsert',
                        {
                            account_key: this.accountKey,
                            whatsapp_message_id: messageId,
                            remote_jid: remoteJid,
                            phone_number: extractPhoneFromJid(remoteJid),
                            from_me: Boolean(msg.key?.fromMe),
                            push_name: msg.pushName || null,
                            type: parsed.type,
                            content: parsed.content,
                            media: parsed.media,
                            timestamp: new Date(timestampSec * 1000).toISOString(),
                        },
                        this.logger
                    );
                }
            });

            sock.ev.on('messages.update', async (updates) => {
                if (generation !== this.socketGeneration) return;

                for (const item of updates || []) {
                    const messageId = item.key?.id;
                    const status = mapAckStatus(item.update?.status);
                    if (!messageId || !status) continue;

                    await sendEventToLaravel(
                        'messages.update',
                        {
                            account_key: this.accountKey,
                            whatsapp_message_id: messageId,
                            remote_jid: item.key?.remoteJid || null,
                            status,
                        },
                        this.logger
                    );
                }
            });

            return this.getStatus();
        } catch (err) {
            this.isConnecting = false;
            this.logger.error({ err: err?.message }, 'Failed to initialize WhatsApp socket');
            await this.setState(CONNECTION_STATES.CONNECTION_ERROR, {
                lastError: err?.message || 'Unable to connect to WhatsApp.',
                qrDataUrl: null,
            });
            throw err;
        }
    }

    async disconnect({ logout = false } = {}) {
        this.clearReconnectTimer();
        this.manualDisconnect = true;
        this.isConnecting = false;
        this.reconnectAttempts = 0;

        if (this.sock) {
            const activeSock = this.sock;
            this.socketGeneration += 1;
            this.sock = null;
            try {
                if (logout) {
                    await activeSock.logout();
                } else {
                    activeSock.ev.removeAllListeners();
                    activeSock.ws?.close();
                }
            } catch (err) {
                this.logger.warn({ err: err?.message }, 'Error during WhatsApp disconnect');
            }
        }

        if (logout) {
            this.phoneNumber = null;
            this.displayName = null;
            await this.clearAuthState();
            await this.setState(CONNECTION_STATES.LOGGED_OUT, {
                qrDataUrl: null,
                lastError: null,
            });
        } else {
            await this.setState(CONNECTION_STATES.DISCONNECTED, {
                qrDataUrl: null,
                lastError: null,
            });
        }

        return this.getStatus();
    }

    async resolveRecipientJid(to) {
        let jid = formatToJid(to);

        if (jid.endsWith('@s.whatsapp.net')) {
            const results = await this.sock.onWhatsApp(jid);
            const match = Array.isArray(results) ? results[0] : null;
            if (!match?.exists) {
                const digits = extractPhoneFromJid(jid) || to;
                const err = new Error(
                    `Number +${digits} is not registered on WhatsApp. Make sure to include the full country code without '+' (e.g. 919033802545).`
                );
                err.statusCode = 422;
                throw err;
            }
            jid = match.jid || jid;
        }

        return jid;
    }

    async sendTextMessage(to, text) {
        if (!this.sock || this.state !== CONNECTION_STATES.CONNECTED) {
            const err = new Error('WhatsApp is not connected.');
            err.statusCode = 409;
            throw err;
        }

        const body = String(text || '').trim();
        if (!body) {
            const err = new Error('Message text cannot be empty.');
            err.statusCode = 422;
            throw err;
        }

        const jid = await this.resolveRecipientJid(to);
        const result = await this.sock.sendMessage(jid, { text: body });
        const messageId = result?.key?.id || null;
        if (messageId) {
            this.trackMessageId(messageId);
        }

        return {
            account_key: this.accountKey,
            whatsapp_message_id: messageId,
            remote_jid: jid,
            status: 'sent',
        };
    }

    async sendMediaMessage({ to, mediaPath, mediaType, mimetype, fileName, caption }) {
        if (!this.sock || this.state !== CONNECTION_STATES.CONNECTED) {
            const err = new Error('WhatsApp is not connected.');
            err.statusCode = 409;
            throw err;
        }

        const jid = await this.resolveRecipientJid(to);
        const fileBuffer = await fs.readFile(mediaPath);

        let messagePayload;
        if (mediaType === 'image') {
            messagePayload = { image: fileBuffer, caption: caption || undefined, mimetype: mimetype || undefined };
        } else if (mediaType === 'video') {
            messagePayload = { video: fileBuffer, caption: caption || undefined, mimetype: mimetype || undefined };
        } else if (mediaType === 'audio') {
            messagePayload = { audio: fileBuffer, mimetype: mimetype || 'audio/mp4' };
        } else {
            messagePayload = {
                document: fileBuffer,
                mimetype: mimetype || 'application/octet-stream',
                fileName: fileName || path.basename(mediaPath),
                caption: caption || undefined,
            };
        }

        const result = await this.sock.sendMessage(jid, messagePayload);
        const messageId = result?.key?.id || null;
        if (messageId) {
            this.trackMessageId(messageId);
        }

        return {
            account_key: this.accountKey,
            whatsapp_message_id: messageId,
            remote_jid: jid,
            status: 'sent',
        };
    }

    async shutdown() {
        this.clearReconnectTimer();
        this.manualDisconnect = true;
        if (this.sock) {
            try {
                this.sock.ev.removeAllListeners();
                this.sock.ws?.close();
            } catch {
                // ignore shutdown error
            }
            this.sock = null;
        }
    }
}

class SessionManager {
    constructor() {
        this.logger = pino({ level: config.logLevel });
        this.sessions = new Map();
    }

    getSession(accountKey = 'default') {
        const key = assertValidAccountKey(accountKey);
        if (!this.sessions.has(key)) {
            this.sessions.set(key, new WhatsAppSession(key, this.logger));
        }
        return this.sessions.get(key);
    }

    listStatuses() {
        return Array.from(this.sessions.values()).map((s) => s.getStatus());
    }

    async restoreAllSessions() {
        const keysToRestore = new Set();

        // Legacy default root creds.json
        try {
            await fs.access(path.join(config.authStateDir, 'creds.json'));
            keysToRestore.add('default');
        } catch {
            // no legacy root creds
        }

        // Multi-tenant scoped accounts
        const accountsDir = path.join(config.authStateDir, 'accounts');
        try {
            const entries = await fs.readdir(accountsDir, { withFileTypes: true });
            for (const entry of entries) {
                if (entry.isDirectory() && ACCOUNT_KEY_REGEX.test(entry.name)) {
                    try {
                        await fs.access(path.join(accountsDir, entry.name, 'creds.json'));
                        keysToRestore.add(entry.name);
                    } catch {
                        // no creds.json yet
                    }
                }
            }
        } catch {
            // accounts dir doesn't exist yet
        }

        if (keysToRestore.size === 0) {
            this.logger.info('No saved WhatsApp sessions found; waiting for connect requests.');
            return;
        }

        this.logger.info({ accounts: Array.from(keysToRestore) }, 'Restoring saved WhatsApp sessions.');
        for (const key of keysToRestore) {
            const session = this.getSession(key);
            session.connect().catch((err) => {
                this.logger.warn({ accountKey: key, err: err?.message }, 'Failed to restore session');
            });
        }
    }

    async shutdownAll() {
        await Promise.all(Array.from(this.sessions.values()).map((s) => s.shutdown()));
    }
}

export const sessionManager = new SessionManager();
export const whatsappManager = sessionManager.getSession('default');
