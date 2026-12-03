/**
 * @project Milner Bot
 * @author Shabeen (@Shabeenmk)
 * @description Sudo User Management Commands (.addsudo, .delsudo, .sudolist)
 */

const isOwnerOrSudo = require('../lib/isOwner');
const { addSudo, removeSudo, getSudoList } = require('../lib/sudoHelper');

/**
 * Extracts target JID from quoted message, mentions, or raw phone number argument.
 * @param {object} message - Baileys message object
 * @param {string[]} args - Command arguments
 * @returns {string|null} Normalized JID or null if not found
 */
function resolveTargetJid(message, args) {
    const contextInfo = message.message?.extendedTextMessage?.contextInfo;

    // 1. Check if replying to a user's message
    if (contextInfo?.participant) {
        return contextInfo.participant;
    }

    // 2. Check if a user was @mentioned
    if (Array.isArray(contextInfo?.mentionedJid) && contextInfo.mentionedJid.length > 0) {
        return contextInfo.mentionedJid[0];
    }

    // 3. Check if a phone number was passed as an argument (e.g. .addsudo 919876543210)
    if (args && args.length > 0) {
        const cleanNumber = args[0].replace(/[^0-9]/g, '');
        if (cleanNumber.length >= 7) {
            return `${cleanNumber}@s.whatsapp.net`;
        }
    }

    return null;
}

/**
 * Handles .addsudo, .delsudo, and .sudolist commands
 * @param {object} sock - Baileys socket instance
 * @param {string} chatId - Current chat JID
 * @param {object} message - Incoming message object
 * @param {string[]} args - Command arguments
 * @param {string} command - Triggered command name ('addsudo' | 'delsudo' | 'sudolist')
 */
async function sudoCommand(sock, chatId, message, args, command) {
    try {
        const senderId = message.key.participant || message.key.remoteJid;

        // Only the bot owner (fromMe) or existing sudo/owner can manage sudo users
        const hasPermission = message.key.fromMe || (await isOwnerOrSudo(senderId, sock, chatId));
        if (!hasPermission) {
            return await sock.sendMessage(
                chatId,
                { text: '❌ *Access Denied:* Only the Bot Owner or Sudo users can manage sudo privileges.' },
                { quoted: message }
            );
        }

        // List all active sudo users
        if (command === 'sudolist') {
            const sudoList = await getSudoList();
            if (sudoList.length === 0) {
                return await sock.sendMessage(
                    chatId,
                    { text: '📋 *Sudo List:* Currently empty.' },
                    { quoted: message }
                );
            }

            const formattedList = sudoList
                .map((jid, index) => `${index + 1}. @${jid.split('@')[0]}`)
                .join('\n');

            return await sock.sendMessage(
                chatId,
                {
                    text: `👑 *Authorized Sudo Users (${sudoList.length}):*\n\n${formattedList}`,
                    mentions: sudoList
                },
                { quoted: message }
            );
        }

        // Resolve target user for addsudo / delsudo
        const targetJid = resolveTargetJid(message, args);
        if (!targetJid) {
            return await sock.sendMessage(
                chatId,
                {
                    text: `⚠️ *Usage:* Reply to a user, @mention them, or provide a number.\nExample: \`.${command} 919876543210\``
                },
                { quoted: message }
            );
        }

        const targetNumber = targetJid.split('@')[0];

        if (command === 'addsudo') {
            const success = await addSudo(targetJid);
            if (success) {
                return await sock.sendMessage(
                    chatId,
                    {
                        text: `✅ Successfully granted *Sudo* privileges to @${targetNumber}.`,
                        mentions: [targetJid]
                    },
                    { quoted: message }
                );
            }
            throw new Error('Failed to write sudo user to storage.');
        }

        if (command === 'delsudo') {
            const success = await removeSudo(targetJid);
            if (success) {
                return await sock.sendMessage(
                    chatId,
                    {
                        text: `🗑️ Successfully removed *Sudo* privileges from @${targetNumber}.`,
                        mentions: [targetJid]
                    },
                    { quoted: message }
                );
            }
            throw new Error('Failed to remove sudo user from storage.');
        }
    } catch (error) {
        console.error(`❌ Error in sudoCommand (${command}):`, error);
        await sock.sendMessage(
            chatId,
            { text: '❌ An error occurred while updating Sudo permissions.' },
            { quoted: message }
        );
    }
}

module.exports = sudoCommand;
