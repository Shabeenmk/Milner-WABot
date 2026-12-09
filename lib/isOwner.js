/**
 * @project Milner Bot
 * @author Shabeen (@Shabeenmk)
 * @description Owner & Sudo Verification Helper (Unified @lid & Phone Resolution)
 */

const settings = require('../settings');
const { resolveIdentity, extractCleanId, isSudo } = require('./sudoHelper');

/**
 * Checks strictly if the sender matches OWNER_NUMBER or the bot's own connected account
 */
async function isStrictOwner(senderId, sock = null, chatId = null, altId = null) {
    if (!senderId) return false;

    const ownerNumberClean = extractCleanId(settings.ownerNumber || '');
    const resolvedSender = await resolveIdentity(senderId, sock, chatId, altId);
    const rawSenderClean = extractCleanId(senderId);

    // 1. Match against configured OWNER_NUMBER in .env
    if (ownerNumberClean) {
        if (resolvedSender === ownerNumberClean || rawSenderClean === ownerNumberClean) {
            return true;
        }
    }

    // 2. Match against the bot's own connected WhatsApp account (ID or LID)
    if (sock?.user) {
        const botPhone = extractCleanId(sock.user.id || '');
        const botLid = extractCleanId(sock.user.lid || '');
        if (
            (botPhone && (resolvedSender === botPhone || rawSenderClean === botPhone)) ||
            (botLid && (resolvedSender === botLid || rawSenderClean === botLid))
        ) {
            return true;
        }
    }

    return false;
}

/**
 * Checks if the sender is either the Strict Owner or a configured/dynamic Sudo user
 */
async function isOwnerOrSudo(senderId, sock = null, chatId = null, altId = null) {
    if (!senderId) return false;

    try {
        if (await isStrictOwner(senderId, sock, chatId, altId)) {
            return true;
        }
        return await isSudo(senderId, sock, chatId, altId);
    } catch (error) {
        console.error('❌ [isOwner] Error verifying privileges:', error.message);
        return false;
    }
}

isOwnerOrSudo.isStrictOwner = isStrictOwner;

module.exports = isOwnerOrSudo;
