/**
 * @project Milner Bot
 * @author Shabeen (@Shabeenmk)
 * @description Owner & Sudo Verification Helper (Supports JID & LID)
 */

const settings = require('../settings');
const { isSudo } = require('./sudoHelper');

async function isOwnerOrSudo(senderId, sock = null, chatId = null) {
    if (!senderId) return false;

    const ownerNumberClean = (settings.ownerNumber || '').split(':')[0].split('@')[0].trim();
    const senderIdClean = senderId.split(':')[0].split('@')[0];
    const senderLidNumeric = senderId.includes('@lid') ? senderId.split('@')[0].split(':')[0] : '';

    // 1. Check Owner Number from .env (only if configured)
    if (ownerNumberClean) {
        const ownerJid = `${ownerNumberClean}@s.whatsapp.net`;
        if (senderId === ownerJid || senderIdClean === ownerNumberClean) {
            return true;
        }
    }

    // 2. Check Group LID matching against Bot's LID
    if (sock && chatId && chatId.endsWith('@g.us') && senderId.includes('@lid')) {
        try {
            const botLid = sock.user?.lid || '';
            const botLidNumeric = botLid.includes(':')
                ? botLid.split(':')[0]
                : botLid.includes('@')
                    ? botLid.split('@')[0]
                    : botLid;

            if (senderLidNumeric && botLidNumeric && senderLidNumeric === botLidNumeric) {
                return true;
            }

            if (ownerNumberClean) {
                const metadata = await sock.groupMetadata(chatId);
                const participants = metadata.participants || [];
                const participant = participants.find((p) => {
                    const pLidNumeric = (p.lid || '').split(':')[0].split('@')[0];
                    const pIdClean = (p.id || '').split(':')[0].split('@')[0];
                    return (
                        p.lid === senderId ||
                        p.id === senderId ||
                        (senderLidNumeric && pLidNumeric === senderLidNumeric) ||
                        pIdClean === ownerNumberClean
                    );
                });

                if (participant) {
                    const pIdClean = (participant.id || '').split(':')[0].split('@')[0];
                    const pLidNumeric = (participant.lid || '').split(':')[0].split('@')[0];
                    if (pIdClean === ownerNumberClean || (botLidNumeric && pLidNumeric === botLidNumeric)) {
                        return true;
                    }
                }
            }
        } catch (e) {
            console.error('❌ [isOwner] Error checking group LID:', e.message);
        }
    }

    // 3. Check Sudo status (.env + data/userGroupData.json)
    try {
        return await isSudo(senderId);
    } catch (e) {
        console.error('❌ [isOwner] Error checking sudo:', e.message);
        return false;
    }
}

module.exports = isOwnerOrSudo;
