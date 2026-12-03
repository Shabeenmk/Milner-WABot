/**
 * @project Milner Bot
 * @author Shabeen (@Shabeenmk)
 * @description Central Configuration Module
 */

require('dotenv').config();

const parseCommaSeparatedList = (envValue) => {
  if (!envValue || !envValue.trim()) return [];
  return envValue
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
};

const settings = {
  // Bot Identity
  botName: process.env.BOT_NAME || 'Milner Bot',
  prefix: process.env.BOT_PREFIX || '.',
  version: process.env.BOT_VERSION || '1.0.0',
  description: 'A clean, modular WhatsApp bot starter template built on Baileys.',

  // Developer Credits
  developer: 'Shabeen',
  github: 'Shabeenmk',

  // Bot & Permission Numbers
  botNumber: process.env.BOT_NUMBER || '',
  ownerNumber: process.env.OWNER_NUMBER || '',
  sudoNumbers: parseCommaSeparatedList(process.env.SUDO_NUMBERS),

  // Sticker Metadata
  packname: process.env.PACKNAME || "Milner's Stickers",
  author: process.env.AUTHOR || 'Milner Bot',

  // Access & Group Filtering
  commandMode: process.env.COMMAND_MODE || 'public', // 'public' or 'private'
  allowedGroups: parseCommaSeparatedList(process.env.ALLOWED_GROUPS),
  strictGroupMode: process.env.STRICT_GROUP_MODE === 'true',

  // Message Store & Performance
  maxStoreMessages: Number(process.env.MAX_STORE_MESSAGES) || 20,
  storeWriteInterval: Number(process.env.STORE_WRITE_INTERVAL) || 10000,
};

module.exports = settings;
