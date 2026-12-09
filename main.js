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
const { resolveIdentity, syncGroupIdentities } = require('./lib/sudoHelper');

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
        const isGroup = chatId.endsWith('@g.us');
        const isFromMe = Boolean(message.key?.fromMe);

        // Extract primary sender ID and Baileys v7 alternate ID (PN / LID counterpart)
        const senderId = isFromMe
            ? (sock.user?.id || message.key.participant || chatId)
            : (message.key.participant || chatId);

        const senderAltId =
            message.key?.participantPn ||
            message.key?.participantAlt ||
            message.key?.remoteJidAlt ||
            null;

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

        // Allow fromMe messages ONLY when starting with prefix to prevent infinite self-reply loops
        if (!rawText.startsWith(prefix)) return;

        // Proactively resolve & cache @lid <-> phone mapping on incoming commands
        const resolvedPhone = await resolveIdentity(senderId, sock, chatId, senderAltId);

        // Check if sender is banned (skip ban check for self/fromMe)
        if (!isFromMe && (isBanned(senderId) || (resolvedPhone && isBanned(resolvedPhone)))) {
            return;
        }

        // Check Owner / Sudo privilege (fromMe automatically receives privileged access)
        const isPrivileged = isFromMe || (await isOwnerOrSudo(senderId, sock, chatId, senderAltId));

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

        console.log(
            `📝 Command [${prefix}${command}] in ${isGroup ? 'Group' : 'Private'} by ${senderId}${
                resolvedPhone ? ` (${resolvedPhone})` : ''
            }`
        );

        // ==========================================
        // COMMAND DISPATCHER
        // ==========================================
        switch (command) {
            case 'ping': {
                await pingCommand(sock, chatId, message);
                break;
            }

            case 'jid': {
                const resolvedLine = resolvedPhone ? `\n📱 *Resolved PN:* \`${resolvedPhone}\`` : '';
                await sock.sendMessage(
                    chatId,
                    { text: `📍 *Chat JID:* \`${chatId}\`\n👤 *Sender ID:* \`${senderId}\`${resolvedLine}` },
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
        if (!id || !id.endsWith('@g.us')) return;
        // Keep @lid <-> phone mappings fresh when participants join/update
        await syncGroupIdentities(sock, id);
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
