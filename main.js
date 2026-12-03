/**
 * @project Milner Bot
 * @author Shabeen (@Shabeenmk)
 * @description Message Router, Permission Guard & Command Dispatcher
 */

const fs = require('fs');
const path = require('path');
const settings = require('./settings');
const { isBanned } = require('./lib/isBanned');
const isOwnerOrSudo = require('./lib/isOwner');

// Base Commands
const pingCommand = require('./commands/ping');
const sudoCommand = require('./commands/sudo');

// Setup custom temp directory to prevent ENOSPC overflow on hosted panels
const customTemp = path.join(process.cwd(), 'temp');
if (!fs.existsSync(customTemp)) {
    fs.mkdirSync(customTemp, { recursive: true });
}
process.env.TMPDIR = customTemp;
process.env.TEMP = customTemp;
process.env.TMP = customTemp;

// Auto-clean temp directory every 3 hours
setInterval(() => {
    fs.readdir(customTemp, (err, files) => {
        if (err) return;
        for (const file of files) {
            const filePath = path.join(customTemp, file);
            fs.stat(filePath, (statErr, stats) => {
                if (!statErr && Date.now() - stats.mtimeMs > 3 * 60 * 60 * 1000) {
                    fs.unlink(filePath, () => {});
                }
            });
        }
    });
}, 3 * 60 * 60 * 1000);

// Helper to check if bot is in public mode
function getPublicMode() {
    try {
        const statePath = path.join(process.cwd(), 'data', 'botState.json');
        if (fs.existsSync(statePath)) {
            const data = JSON.parse(fs.readFileSync(statePath, 'utf-8'));
            if (typeof data.isPublic === 'boolean') return data.isPublic;
        }
    } catch (error) {
        console.error('Error reading botState.json:', error);
    }
    return settings.commandMode === 'public';
}

// Helper to check if a group is allowed (for group-specific features)
function isGroupAllowed(chatId) {
    if (!settings.allowedGroups || settings.allowedGroups.length === 0) return true;
    return settings.allowedGroups.includes(chatId);
}

async function handleMessages(sock, messageUpdate) {
    try {
        const { messages, type } = messageUpdate;
        if (type !== 'notify') return;

        const message = messages[0];
        if (!message?.message) return;

        const chatId = message.key.remoteJid;
        const senderId = message.key.participant || message.key.remoteJid;
        const isGroup = chatId.endsWith('@g.us');

        // Extract raw text from various message types
        const rawText = (
            message.message?.conversation ||
            message.message?.extendedTextMessage?.text ||
            message.message?.imageMessage?.caption ||
            message.message?.videoMessage?.caption ||
            message.message?.buttonsResponseMessage?.selectedButtonId ||
            ''
        ).trim();

        const prefix = settings.prefix;
        if (!rawText.startsWith(prefix)) return;

        // Check if sender is banned
        if (isBanned(senderId)) return;

        // Check Owner / Sudo privilege
        const isPrivileged = message.key.fromMe || (await isOwnerOrSudo(senderId, sock, chatId));

        // Check Public / Private mode
        const isPublic = getPublicMode();
        if (!isPublic && !isPrivileged) return;

        // Hybrid Group Filtering: If STRICT_GROUP_MODE is true, block non-allowed groups
        if (isGroup && settings.strictGroupMode && !isGroupAllowed(chatId) && !isPrivileged) {
            return;
        }

        // Parse command and arguments
        const args = rawText.slice(prefix.length).trim().split(/\s+/);
        const command = args.shift().toLowerCase();

        console.log(`📝 Command [${prefix}${command}] in ${isGroup ? 'Group' : 'Private'} by ${senderId}`);

        // ==========================================
        // COMMAND DISPATCHER
        // ==========================================
        switch (command) {
            case 'ping': {
                await pingCommand(sock, chatId, message);
                break;
            }

            case 'jid': {
                await sock.sendMessage(
                    chatId,
                    { text: `📍 *Chat JID:* \`${chatId}\`\n👤 *Your ID:* \`${senderId}\`` },
                    { quoted: message }
                );
                break;
            }

            case 'addsudo':
            case 'delsudo':
            case 'sudolist': {
                await sudoCommand(sock, chatId, message, args, command);
                break;
            }

            default:
                break;
        }
    } catch (error) {
        console.error('❌ Error in handleMessages:', error);
    }
}

async function handleGroupParticipantUpdate(sock, update) {
    try {
        const { id } = update;
        if (!id.endsWith('@g.us')) return;
        // Placeholder for future welcome/goodbye hooks
    } catch (error) {
        console.error('Error in handleGroupParticipantUpdate:', error);
    }
}

async function handleStatus(sock, status) {
    try {
        // Placeholder for future status view/handling hooks
    } catch (error) {
        console.error('Error in handleStatus:', error);
    }
}

module.exports = {
    handleMessages,
    handleGroupParticipantUpdate,
    handleStatus
};
