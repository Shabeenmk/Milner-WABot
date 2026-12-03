/**
 * @project Milner Bot
 * @author Shabeen (@Shabeenmk)
 * @description Sudo & User Data Management Helper (LID & JID compatible)
 */

const fs = require('fs');
const path = require('path');
const settings = require('../settings');

const dataPath = path.join(process.cwd(), 'data', 'userGroupData.json');

function loadUserGroupData() {
    try {
        if (!fs.existsSync(dataPath)) {
            const defaultData = { sudo: [] };
            fs.mkdirSync(path.dirname(dataPath), { recursive: true });
            fs.writeFileSync(dataPath, JSON.stringify(defaultData, null, 2));
            return defaultData;
        }
        return JSON.parse(fs.readFileSync(dataPath, 'utf8'));
    } catch (error) {
        console.error('Error loading userGroupData.json:', error);
        return { sudo: [] };
    }
}

function saveUserGroupData(data) {
    try {
        const dir = path.dirname(dataPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(dataPath, JSON.stringify(data, null, 2));
        return true;
    } catch (error) {
        console.error('Error saving userGroupData.json:', error);
        return false;
    }
}

function extractCleanId(id) {
    if (!id) return '';
    return id.split(':')[0].split('@')[0];
}

async function isSudo(userId) {
    try {
        if (!userId) return false;
        const cleanNumber = extractCleanId(userId);

        // 1. Check static sudo numbers from .env
        if (Array.isArray(settings.sudoNumbers) && settings.sudoNumbers.includes(cleanNumber)) {
            return true;
        }

        // 2. Check dynamic sudo list from userGroupData.json
        const data = loadUserGroupData();
        if (!Array.isArray(data.sudo)) return false;

        return data.sudo.some((entry) => {
            return entry === userId || extractCleanId(entry) === cleanNumber;
        });
    } catch (error) {
        console.error('Error checking sudo status:', error);
        return false;
    }
}

async function addSudo(userJid) {
    try {
        const data = loadUserGroupData();
        if (!Array.isArray(data.sudo)) data.sudo = [];
        const cleanNumber = extractCleanId(userJid);

        const alreadyExists = data.sudo.some(
            (entry) => entry === userJid || extractCleanId(entry) === cleanNumber
        );

        if (!alreadyExists) {
            data.sudo.push(userJid);
            saveUserGroupData(data);
        }
        return true;
    } catch (error) {
        console.error('Error adding sudo:', error);
        return false;
    }
}

async function removeSudo(userJid) {
    try {
        const data = loadUserGroupData();
        if (!Array.isArray(data.sudo)) data.sudo = [];
        const cleanNumber = extractCleanId(userJid);

        const initialLength = data.sudo.length;
        data.sudo = data.sudo.filter(
            (entry) => entry !== userJid && extractCleanId(entry) !== cleanNumber
        );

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
            ? settings.sudoNumbers.map((num) => `${num}@s.whatsapp.net`)
            : [];
        return [...new Set([...envSudos, ...jsonSudos])];
    } catch (error) {
        console.error('Error getting sudo list:', error);
        return [];
    }
}

module.exports = {
    loadUserGroupData,
    saveUserGroupData,
    isSudo,
    addSudo,
    removeSudo,
    getSudoList
};
