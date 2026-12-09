# 🏗️ Milner Bot — System Architecture & AI Context Blueprint

> **Purpose:** This document serves as the single source of truth for both human developers and AI coding assistants. Upload this file at the start of any AI-assisted development session to give the AI complete architectural context without needing to scan the entire codebase.

---

## 1. Project Identity & Core Philosophy
* **Project Name:** `milner-wabot` (Milner Bot)
* **Author:** Shabeen (`@Shabeenmk`)
* **Stack:** Node.js (`>=20.0.0`), `@whiskeysockets/baileys` (v7), CommonJS (`require`/`module.exports`).
* **Architectural Goal:** A lightweight, modular, crash-resistant WhatsApp bot starter template. Connection lifecycle (`index.js`) is strictly decoupled from message routing and command execution (`main.js` & `commands/`).

---

## 2. Directory Structure

```text
Milner-WABot/
├── index.js                 # Entry point: Baileys socket setup, QR/Pairing auth, reconnects, RAM guard, startup LID sync
├── main.js                  # Message router: Permission checks, fromMe self-chat guard, group filtering, command dispatcher
├── settings.js              # Central config loader (reads from .env with safe fallbacks)
├── package.json             # Minimal dependency manifest
├── .env.example             # Environment variable template (Copy to .env before running)
├── .gitignore               # Ignores node_modules, .env, session/, temp/, store files
├── LICENSE                  # MIT License with base template attributions
├── ARCHITECTURE.md          # Master system blueprint (this file)
├── README.md                # Setup and usage documentation
├── commands/                # Modular command handlers (1 file per command/feature)
│   ├── ping.js              # Base latency & uptime command (.ping)
│   └── sudo.js              # Sudo user management commands (.addsudo, .delsudo, .sudolist)
├── lib/                     # Core reusable utilities & permission helpers
│   ├── lightweight_store.js # RAM-optimized JSON message/contact store (max 20 msgs/chat)
│   ├── myfunc.js            # Message serializer (smsg) & general utilities
│   ├── isOwner.js           # Owner & Sudo verification powered by resolveIdentity() + isStrictOwner()
│   ├── isAdmin.js           # Group admin & bot admin verification (supports @lid)
│   ├── isBanned.js          # Banned user lookup against data/banned.json
│   └── sudoHelper.js        # Central @lid <-> Phone resolution (resolveIdentity), atomic JSON writes, & sudo management
├── data/                    # Auto-initialized runtime JSON state (created automatically on startup)
│   ├── banned.json          # Array of banned JIDs/numbers: ["91xxxx@s.whatsapp.net"]
│   ├── botState.json        # Runtime access mode: { "isPublic": true }
│   └── userGroupData.json   # Dynamic sudo list & persistent @lid map: { "sudo": [], "lidMap": {} }
├── session/                 # Baileys multi-file auth credentials (git-ignored)
└── temp/                    # Custom temporary directory (auto-cleaned every 3 hours)
```

---

## 3. Configuration & Security Rules (12-Factor Pattern)
1. **No Hardcoded Secrets & Zero-Config Fallback:** Personal phone numbers, API keys, and group JIDs must NEVER be hardcoded in `.js` files. Always use `.env` and expose them via `settings.js`. If `.env` is omitted on first run, `settings.js` provides safe defaults (`BOT_PREFIX="."`, `COMMAND_MODE="public"`) so the bot still boots cleanly.
2. **Three-Tier Identity Model & `@lid` Resolution:**
   * `BOT_NUMBER`: The WhatsApp account running the bot (used only for Pairing Code login if `session/` is empty). Self-chat (`fromMe`) commands starting with `settings.prefix` automatically receive `isPrivileged = true` without triggering self-reply loops.
   * `OWNER_NUMBER`: Primary owner's personal number (verified via `isOwnerOrSudo.isStrictOwner()`).
   * `SUDO_NUMBERS`: Comma-separated list of secondary admins/testers (merged dynamically with `data/userGroupData.json` via `lib/sudoHelper.js`).
   * **Unified `@lid` Resolution (`resolveIdentity`):** Modern WhatsApp multi-device sends `@lid` privacy IDs instead of phone JIDs. `lib/sudoHelper.js` resolves any `@lid` or JID into a clean numeric phone number using Baileys v7 alternate keys (`participantPn`, `participantAlt`, `remoteJidAlt`), `sock.user`, group metadata sync (`syncGroupIdentities`), in-memory bidirectional caches, and persistent `lidMap` entries saved atomically (`writeJSONAtomic`) in `data/userGroupData.json`.
3. **Dual Authentication Mode (`index.js`):**
   * If `BOT_NUMBER` is empty (default) and `session/` is unregistered, `qrcode-terminal` renders a scannable QR code directly in the terminal.
   * If `BOT_NUMBER` is set in `.env` (or `--pairing-code` CLI flag is passed), the bot requests an 8-character WhatsApp Pairing Code instead.
   * Once `creds.registered` is `true`, subsequent restarts reconnect automatically without re-triggering QR or Pairing prompts.
4. **Hybrid Group Filtering (`ALLOWED_GROUPS` & `STRICT_GROUP_MODE`):**
   * `settings.allowedGroups` parses `ALLOWED_GROUPS` from `.env` into an array of Group JIDs (`120363xxxx@g.us`).
   * If `STRICT_GROUP_MODE=true`, `main.js` blocks all non-privileged commands outside `allowedGroups`.
   * If `STRICT_GROUP_MODE=false` (default), base commands work globally, and individual feature commands can manually check `settings.allowedGroups.includes(chatId)`.

---

## 4. Core Execution Pipeline
1. **Startup (`index.js`):**
   * Runs `initializeDataFiles()` to ensure `data/*.json` files exist (`userGroupData.json` initialized with `{ sudo: [], lidMap: {} }`).
   * Loads `lib/lightweight_store.js` and starts a 10-second write interval.
   * Starts RAM watchdog (restarts process if RSS > 400MB) and 60-second GC interval.
   * Connects to WhatsApp via `makeWASocket` using Dual Authentication (QR via `qrcode-terminal` or Pairing Code), then links `sock.user` LID/PN and pre-syncs `allowedGroups` identities on `connection === 'open'`.
2. **Message Routing (`main.js`):**
   * Filters `type === 'notify'` and checks `settings.prefix` (default `.`). Self-chat (`fromMe`) messages are allowed strictly when prefixed.
   * Extracts `senderAltId` (`participantPn` / `participantAlt` / `remoteJidAlt`) and resolves phone identity via `resolveIdentity()`.
   * Rejects banned users (`isBanned(senderId)` or `isBanned(resolvedPhone)`).
   * Resolves `isPrivileged` (`isFromMe` OR `isOwnerOrSudo(senderId, sock, chatId, senderAltId)`).
   * Enforces `botState.json` (`isPublic`) and `strictGroupMode`.
   * Dispatches command via `switch (command)` to modular handlers inside `commands/`.

---

## 5. Rules for Adding New Features (AI Coding Guidelines)
When extending this template for a specific bot project, follow these rules strictly:
* **Command Modularity:** Create new commands as standalone async functions inside `commands/<commandName>.js` with signature `async function commandName(sock, chatId, message, args)` and register them in `main.js`.
* **Helper Modularity:** Place complex business logic, API wrappers, or database logic inside `lib/<helperName>.js`. Use `writeJSONAtomic` from `lib/sudoHelper.js` when writing JSON state files.
* **No Global Pollution:** Do not attach variables to `global.*`. Import `./settings` wherever configuration is needed.
* **LID Compatibility:** Always use `resolveIdentity()`, `lib/isOwner.js` (including `isStrictOwner`), `lib/isAdmin.js`, and `lib/sudoHelper.js` for permission and identity checks, passing `altId` whenever available.

---

## 6. Feature Sync Log (Append Updates Here)
*(Whenever a new feature is built on top of this template, append a Technical Sync Block below)*

* **Base Template v1.0.0:** Initialized clean core architecture (`index.js` with Dual QR/Pairing Auth, `main.js`, `settings.js`, `lib/*`, `commands/ping.js`).
* **Sudo Management v1.0.1:** Added `commands/sudo.js` (`.addsudo`, `.delsudo`, `.sudolist`) and updated `lib/sudoHelper.js` for normalized `@lid` / JID matching.
* **Identity & Self-Chat v1.0.2:** Added centralized `@lid` <-> phone resolution (`resolveIdentity`, persistent `lidMap`), atomic JSON writes (`writeJSONAtomic`), `isStrictOwner`, and prefix-guarded `fromMe` self-chat support.
