/**
 * @project Milner Bot
 * @author Shabeen (@Shabeenmk)
 * @description Banned User Check Helper
 */

const fs = require('fs');
const path = require('path');

const bannedFilePath = path.join(process.cwd(), 'data', 'banned.json');

function isBanned(userId) {
    try {
        if (!userId) return false;
        if (!fs.existsSync(bannedFilePath)) {
            fs.mkdirSync(path.dirname(bannedFilePath), { recursive: true });
            fs.writeFileSync(bannedFilePath, JSON.stringify([], null, 2));
            return false;
        }

        const bannedUsers = JSON.parse(fs.readFileSync(bannedFilePath, 'utf8'));
        if (!Array.isArray(bannedUsers)) return false;

        const cleanId = userId.split(':')[0].split('@')[0];
        return bannedUsers.some((entry) => {
            const entryClean = entry.split(':')[0].split('@')[0];
            return entry === userId || entryClean === cleanId;
        });
    } catch (error) {
        console.error('Error checking banned status:', error);
        return false;
    }
}

module.exports = { isBanned };
