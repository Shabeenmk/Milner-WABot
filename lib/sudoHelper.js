/**
 * @project Milner Bot
 * @author Shabeen (@Shabeenmk)
 * @description Sudo, Identity Resolution (@lid <-> Phone), & Atomic User Data Helper
 */

const fs = require('fs');
const path = require('path');
const settings = require('../settings');

const dataPath = path.join(process.cwd(), 'data', 'userGroupData.json');

// In-memory bidirectional identity cache: <lidNumeric -> phoneNumeric> and <phoneNumeric -> lidNumeric>
const lidToPhoneCache = new Map();
const phoneToLidCache = new Map();

function extractCleanId(id) {
    if (!id || typeof id !== 'string') return '';
    return id.split(':')[0].split('@')[0].replace(/[^0-9]/g, '');
}

function isLid(id) {
    return typeof id === 'string' && id.endsWith('@lid');
}

function isPnJid(id) {
    return typeof id === 'string' && id.endsWith('@s.whatsapp.net');
}

function writeJSONAtomic(filePath, data) {
    try {
        const dir = path.dirname(filePath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
        fs.renameSync(tempPath, filePath);
        return true;
    } catch (error) {
        console.error(`Error writing atomic JSON to ${filePath}:`, error);
        return false;
    }
}

function loadUserGroupData() {
    try {
        if (!fs.existsSync(dataPath)) {
            const defaultData = { sudo: [], lidMap: {} };
            writeJSONAtomic(dataPath, defaultData);
            return defaultData;
        }
        const parsed = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
        if (!Array.isArray(parsed.sudo)) parsed.sudo = [];
        if (!parsed.lidMap || typeof parsed.lidMap !== 'object' || Array.isArray(parsed.lidMap)) {
            parsed.lidMap = {};
        }

        // Hydrate in-memory cache from persisted lidMap
        for (const [lidNum, phoneNum] of Object.entries(parsed.lidMap)) {
            const cleanLid = extractCleanId(lidNum);
            const cleanPhone = extractCleanId(phoneNum);
            if (cleanLid && cleanPhone) {
                lidToPhoneCache.set(cleanLid, cleanPhone);
                phoneToLidCache.set(cleanPhone, cleanLid);
            }
        }
        return parsed;
    } catch (error) {
        console.error('Error loading userGroupData.json:', error);
        return { sudo: [], lidMap: {} };
    }
}

function saveUserGroupData(data) {
    if (!Array.isArray(data.sudo)) data.sudo = [];
    if (!data.lidMap || typeof data.lidMap !== 'object') data.lidMap = {};
    return writeJSONAtomic(dataPath, data);
}

/**
 * Link and persist a known @lid numeric ID with a clean phone number
 */
function linkLidToPhone(lidId, phoneId, persist = true) {
    const cleanLid = extractCleanId(lidId);
    const cleanPhone = extractCleanId(phoneId);
    if (!cleanLid || !cleanPhone || cleanLid === cleanPhone) return;

    const existingPhone = lidToPhoneCache.get(cleanLid);
    lidToPhoneCache.set(cleanLid, cleanPhone);
    phoneToLidCache.set(cleanPhone, cleanLid);

    if (persist && existingPhone !== cleanPhone) {
        const data = loadUserGroupData();
        if (data.lidMap[cleanLid] !== cleanPhone) {
            data.lidMap[cleanLid] = cleanPhone;
            saveUserGroupData(data);
        }
    }
}

/**
 * Populate identity cache & lidMap from a group's participant metadata
 */
async function syncGroupIdentities(sock, groupId) {
    if (!sock || !groupId || !groupId.endsWith('@g.us')) return;
    try {
        const metadata = await sock.groupMetadata(groupId);
        const participants = metadata?.participants || [];
        const data = loadUserGroupData();
        let updated = false;

        for (const p of participants) {
            const pId = p.id || '';
            const pLid = p.lid || (isLid(pId) ? pId : '');
            const pPhone = p.phoneNumber || (isPnJid(pId) ? pId : '');

            const cleanLid = extractCleanId(pLid);
            const cleanPhone = extractCleanId(pPhone);

            if (cleanLid && cleanPhone && cleanLid !== cleanPhone) {
                lidToPhoneCache.set(cleanLid, cleanPhone);
                phoneToLidCache.set(cleanPhone, cleanLid);
                if (data.lidMap[cleanLid] !== cleanPhone) {
                    data.lidMap[cleanLid] = cleanPhone;
                    updated = true;
                }
            }
        }

        if (updated) {
            saveUserGroupData(data);
        }
    } catch (error) {
        console.error(`Error syncing group identities for ${groupId}:`, error.message);
    }
}

/**
 * Single Source of Truth for resolving any JID or @lid into a clean numeric phone ID
 */
async function resolveIdentity(rawId, sock = null, chatId = null, altId = null) {
    if (!rawId) return '';

    const cleanRaw = extractCleanId(rawId);
    const cleanAlt = extractCleanId(altId);

    // 1. If altId provides the counterpart (e.g. rawId is @lid and altId is participantPn/remoteJidAlt)
    if (isLid(rawId) && cleanAlt && cleanAlt !== cleanRaw) {
        linkLidToPhone(cleanRaw, cleanAlt, true);
        return cleanAlt;
    }
    if (isPnJid(rawId) && isLid(altId) && cleanAlt && cleanAlt !== cleanRaw) {
        linkLidToPhone(cleanAlt, cleanRaw, true);
        return cleanRaw;
    }

    // 2. If rawId is already a standard phone JID
    if (isPnJid(rawId)) {
        return cleanRaw;
    }

    // 3. Check in-memory cache
    if (lidToPhoneCache.has(cleanRaw)) {
        return lidToPhoneCache.get(cleanRaw);
    }

    // 4. Check sock.user (bot's own ID and LID)
    if (sock?.user) {
        const botPhone = extractCleanId(sock.user.id);
        const botLid = extractCleanId(sock.user.lid);
        if (botPhone && botLid) {
            linkLidToPhone(botLid, botPhone, true);
            if (cleanRaw === botLid) return botPhone;
        }
    }

    // 5. Check persisted lidMap in userGroupData.json
    const data = loadUserGroupData();
    if (data.lidMap[cleanRaw]) {
        const mappedPhone = extractCleanId(data.lidMap[cleanRaw]);
        if (mappedPhone) {
            lidToPhoneCache.set(cleanRaw, mappedPhone);
            phoneToLidCache.set(mappedPhone, cleanRaw);
            return mappedPhone;
        }
    }

    // 6. Fallback: Query active group metadata (and configured allowedGroups if needed)
    if (sock && isLid(rawId)) {
        const groupsToCheck = [];
        if (chatId && chatId.endsWith('@g.us')) groupsToCheck.push(chatId);
        if (Array.isArray(settings.allowedGroups)) {
            for (const gId of settings.allowedGroups) {
                if (gId.endsWith('@g.us') && !groupsToCheck.includes(gId)) {
                    groupsToCheck.push(gId);
                }
            }
        }

        for (const gId of groupsToCheck) {
            await syncGroupIdentities(sock, gId);
            if (lidToPhoneCache.has(cleanRaw)) {
                return lidToPhoneCache.get(cleanRaw);
            }
        }
    }

    // Return cleanRaw if no phone mapping could be resolved yet
    return cleanRaw;
}

async function isSudo(userId, sock = null, chatId = null, altId = null) {
    try {
        if (!userId) return false;
        const resolvedId = await resolveIdentity(userId, sock, chatId, altId);
        const rawClean = extractCleanId(userId);

        // 1. Check static sudo numbers from .env
        if (Array.isArray(settings.sudoNumbers)) {
            if (
                settings.sudoNumbers.includes(resolvedId) ||
                settings.sudoNumbers.includes(rawClean)
            ) {
                return true;
            }
        }

        // 2. Check dynamic sudo list from userGroupData.json
        const data = loadUserGroupData();
        if (!Array.isArray(data.sudo)) return false;

        return data.sudo.some((entry) => {
            const entryClean = extractCleanId(entry);
            const entryMapped = lidToPhoneCache.get(entryClean) || entryClean;
            return (
                entry === userId ||
                entryClean === resolvedId ||
                entryClean === rawClean ||
                entryMapped === resolvedId
            );
        });
    } catch (error) {
        console.error('Error checking sudo status:', error);
        return false;
    }
}

async function addSudo(userJid, sock = null, chatId = null, altId = null) {
    try {
        const data = loadUserGroupData();
        if (!Array.isArray(data.sudo)) data.sudo = [];
        const resolvedId = await resolveIdentity(userJid, sock, chatId, altId);
        const rawClean = extractCleanId(userJid);

        const alreadyExists = data.sudo.some((entry) => {
            const entryClean = extractCleanId(entry);
            return entry === userJid || entryClean === resolvedId || entryClean === rawClean;
        });

        if (!alreadyExists) {
            const entryToSave = resolvedId && resolvedId !== rawClean
                ? `${resolvedId}@s.whatsapp.net`
                : userJid;
            data.sudo.push(entryToSave);
            saveUserGroupData(data);
        }
        return true;
    } catch (error) {
        console.error('Error adding sudo:', error);
        return false;
    }
}

async function removeSudo(userJid, sock = null, chatId = null, altId = null) {
    try {
        const data = loadUserGroupData();
        if (!Array.isArray(data.sudo)) data.sudo = [];
        const resolvedId = await resolveIdentity(userJid, sock, chatId, altId);
        const rawClean = extractCleanId(userJid);

        const initialLength = data.sudo.length;
        data.sudo = data.sudo.filter((entry) => {
            const entryClean = extractCleanId(entry);
            const entryMapped = lidToPhoneCache.get(entryClean) || entryClean;
            return (
                entry !== userJid &&
                entryClean !== resolvedId &&
                entryClean !== rawClean &&
                entryMapped !== resolvedId
            );
        });

        if (data.sudo.length !== initialLength) {
            saveUserGroupData(data);
        }
        return true;
    } catch (error) {
        console.error('Error removing sudo:', error);
        return false;
    }
}

async function getSudoList() {
    try {
        const data = loadUserGroupData();
        const jsonSudos = Array.isArray(data.sudo) ? data.sudo : [];
        const envSudos = Array.isArray(settings.sudoNumbers)
            ? settings.sudoNumbers.map((num) => `${extractCleanId(num)}@s.whatsapp.net`)
            : [];
        return [...new Set([...envSudos, ...jsonSudos])];
    } catch (error) {
        console.error('Error getting sudo list:', error);
        return [];
    }
}

// Pre-warm identity cache at module load
loadUserGroupData();

module.exports = {
    writeJSONAtomic,
    loadUserGroupData,
    saveUserGroupData,
    extractCleanId,
    linkLidToPhone,
    syncGroupIdentities,
    resolveIdentity,
    isSudo,
    addSudo,
    removeSudo,
    getSudoList
};
