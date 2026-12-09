/**
 * @project Milner Bot
 * @author Shabeen (@Shabeenmk)
 * @description Main Entry Point & Baileys Socket Connection Handler
 */

require('dotenv').config();
const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    jidDecode,
    jidNormalizedUser,
    makeCacheableSignalKeyStore,
    delay
} = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const fs = require('fs');
const path = require('path');
const chalk = require('chalk');
const pino = require('pino');
const NodeCache = require('node-cache');
const readline = require('readline');
const qrcode = require('qrcode-terminal');
const PhoneNumber = require('awesome-phonenumber');

const settings = require('./settings');
const store = require('./lib/lightweight_store');
const { smsg } = require('./lib/myfunc');
const { handleMessages, handleGroupParticipantUpdate, handleStatus } = require('./main');
const { linkLidToPhone, syncGroupIdentities } = require('./lib/sudoHelper');

// Auto-initialize required data directory and JSON files
function initializeDataFiles() {
    const dataDir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
    }

    const defaultFiles = {
        'banned.json': [],
        'botState.json': { isPublic: settings.commandMode === 'public' },
        'userGroupData.json': { sudo: [], lidMap: {} }
    };

    for (const [fileName, defaultContent] of Object.entries(defaultFiles)) {
        const filePath = path.join(dataDir, fileName);
        if (!fs.existsSync(filePath)) {
            fs.writeFileSync(filePath, JSON.stringify(defaultContent, null, 2));
        }
    }
}

initializeDataFiles();

// Initialize lightweight message store
store.readFromFile();
setInterval(() => store.writeToFile(), settings.storeWriteInterval || 10000);

// Memory optimization & monitoring
setInterval(() => {
    if (global.gc) {
        global.gc();
    }
}, 60_000);

setInterval(() => {
    const usedMB = process.memoryUsage().rss / 1024 / 1024;
    if (usedMB > 400) {
        console.log(chalk.yellow(`⚠️ RAM usage high (${Math.round(usedMB)}MB > 400MB), restarting...`));
        process.exit(1);
    }
}, 30_000);

const rl = process.stdin.isTTY ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
const question = (text) => {
    if (rl) {
        return new Promise((resolve) => rl.question(text, resolve));
    }
    return Promise.resolve(settings.botNumber || '');
};

async function startMilnerBot() {
    try {
        const { version } = await fetchLatestBaileysVersion();
        const { state, saveCreds } = await useMultiFileAuthState('./session');
        const msgRetryCounterCache = new NodeCache();

        const usePairingCode = Boolean(settings.botNumber) || process.argv.includes('--pairing-code');

        const sock = makeWASocket({
            version,
            logger: pino({ level: 'silent' }),
            browser: ['Ubuntu', 'Chrome', '20.0.04'],
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'fatal' }).child({ level: 'fatal' }))
            },
            markOnlineOnConnect: true,
            generateHighQualityLinkPreview: true,
            syncFullHistory: false,
            getMessage: async (key) => {
                const jid = jidNormalizedUser(key.remoteJid);
                const msg = await store.loadMessage(jid, key.id);
                return msg?.message || '';
            },
            msgRetryCounterCache,
            defaultQueryTimeoutMs: 60000,
            connectTimeoutMs: 60000,
            keepAliveIntervalMs: 10000
        });

        sock.ev.on('creds.update', saveCreds);
        store.bind(sock.ev);

        // Helper methods attached to socket
        sock.decodeJid = (jid) => {
            if (!jid) return jid;
            if (/:\d+@/gi.test(jid)) {
                const decode = jidDecode(jid) || {};
                return (decode.user && decode.server && `${decode.user}@${decode.server}`) || jid;
            }
            return jid;
        };

        sock.getName = async (jid, withoutContact = false) => {
            const id = sock.decodeJid(jid);
            let v;
            if (id.endsWith('@g.us')) {
                v = store.contacts[id] || {};
                if (!(v.name || v.subject)) {
                    v = await sock.groupMetadata(id).catch(() => ({}));
                }
                return v.name || v.subject || PhoneNumber('+' + id.replace('@s.whatsapp.net', '')).getNumber('international');
            }
            v = id === '0@s.whatsapp.net'
                ? { id, name: 'WhatsApp' }
                : id === sock.decodeJid(sock.user?.id)
                    ? sock.user
                    : (store.contacts[id] || {});
            return (withoutContact ? '' : v.name) || v.subject || v.verifiedName || PhoneNumber('+' + jid.replace('@s.whatsapp.net', '')).getNumber('international');
        };

        sock.public = settings.commandMode === 'public';
        sock.serializeM = (m) => smsg(sock, m, store);

        // Handle Pairing Code authentication (if BOT_NUMBER is provided or --pairing-code flag is used)
        if (usePairingCode && !sock.authState.creds.registered) {
            let loginNumber = settings.botNumber;
            if (!loginNumber) {
                loginNumber = await question(chalk.bgBlack(chalk.greenBright('\nEnter Bot WhatsApp Number (Format: 91xxxxxxxxxx): ')));
            }
            loginNumber = loginNumber.replace(/[^0-9]/g, '');

            if (!PhoneNumber('+' + loginNumber).isValid()) {
                console.log(chalk.red('❌ Invalid phone number format. Check BOT_NUMBER in .env'));
                process.exit(1);
            }

            setTimeout(async () => {
                try {
                    let code = await sock.requestPairingCode(loginNumber);
                    code = code?.match(/.{1,4}/g)?.join('-') || code;
                    console.log(chalk.black(chalk.bgGreen(' Your Pairing Code : ')), chalk.white.bold(` ${code} `));
                    console.log(chalk.yellow('\nOpen WhatsApp > Settings > Linked Devices > Link a Device > Link with phone number\n'));
                } catch (error) {
                    console.error(chalk.red('Error requesting pairing code:'), error);
                }
            }, 3000);
        }

        // Incoming Messages & Status Updates
        sock.ev.on('messages.upsert', async (chatUpdate) => {
            try {
                const mek = chatUpdate.messages[0];
                if (!mek?.message) return;

                mek.message = Object.keys(mek.message)[0] === 'ephemeralMessage'
                    ? mek.message.ephemeralMessage.message
                    : mek.message;

                if (mek.key && mek.key.remoteJid === 'status@broadcast') {
                    await handleStatus(sock, chatUpdate);
                    return;
                }

                if (mek.key.id?.startsWith('BAE5') && mek.key.id.length === 16) return;

                if (sock?.msgRetryCounterCache) {
                    sock.msgRetryCounterCache.clear();
                }

                await handleMessages(sock, chatUpdate);
            } catch (err) {
                console.error(chalk.red('Error in messages.upsert:'), err);
            }
        });

        // Contacts Sync
        sock.ev.on('contacts.update', (update) => {
            for (const contact of update) {
                const id = sock.decodeJid(contact.id);
                if (store?.contacts) {
                    store.contacts[id] = { id, name: contact.notify };
                }
            }
        });

        // Group Participants Update
        sock.ev.on('group-participants.update', async (update) => {
            await handleGroupParticipantUpdate(sock, update);
        });

        // Connection Lifecycle
        sock.ev.on('connection.update', async (update) => {
            const { connection, lastDisconnect, qr } = update;

            if (qr && !usePairingCode) {
                console.log(chalk.yellow('\n📱 QR Code generated. Scan with WhatsApp to link:\n'));
                qrcode.generate(qr, { small: true });
            }
            if (connection === 'connecting') {
                console.log(chalk.yellow('🔄 Connecting to WhatsApp...'));
            }
            if (connection === 'open') {
                console.log(chalk.green('\n✅ Connected Successfully!'));
                console.log(chalk.cyan(`🤖 Bot Name  : ${settings.botName}`));
                console.log(chalk.blue(`👨‍💻 Developer : ${settings.developer} (@${settings.github})`));
                console.log(chalk.magenta(`📌 Version   : v${settings.version}\n`));

                // Cache bot's own LID <-> Phone mapping and pre-sync allowed groups
                if (sock.user?.lid && sock.user?.id) {
                    linkLidToPhone(sock.user.lid, sock.user.id, true);
                }
                if (Array.isArray(settings.allowedGroups)) {
                    for (const groupId of settings.allowedGroups) {
                        await syncGroupIdentities(sock, groupId);
                    }
                }
            }
            if (connection === 'close') {
                const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
                const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

                console.log(chalk.red(`⚠️ Connection closed (Code: ${statusCode}). Reconnecting: ${shouldReconnect}`));

                if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
                    try {
                        fs.rmSync('./session', { recursive: true, force: true });
                        console.log(chalk.yellow('🗑️ Session cleared. Please re-authenticate.'));
                    } catch (error) {
                        console.error('Error deleting session:', error);
                    }
                }

                if (shouldReconnect) {
                    await delay(5000);
                    startMilnerBot();
                }
            }
        });

        return sock;
    } catch (error) {
        console.error(chalk.red('Fatal error in startMilnerBot:'), error);
        await delay(5000);
        startMilnerBot();
    }
}

startMilnerBot().catch((error) => {
    console.error('Startup error:', error);
    process.exit(1);
});

process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (err) => {
    console.error('Unhandled Rejection:', err);
});
