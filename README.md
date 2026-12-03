# 🤖 Milner Bot

A clean, lightweight, and modular WhatsApp Bot starter template built on **[@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys)** (v7). Designed for high stability, low RAM usage, and effortless scaling into purpose-specific bots.

**Developed by:** [Shabeen (@Shabeenmk)](https://github.com/Shabeenmk)

---

## ✨ Features
* **Clean Modular Architecture:** Strictly separates socket connection (`index.js`) from message routing (`main.js`) and commands (`commands/`).
* **Environment-First Security:** Zero hardcoded phone numbers or secrets—everything is managed via `.env` and `settings.js`.
* **3-Tier Role System:** Supports Bot (`fromMe`), Owner (`OWNER_NUMBER`), and Dynamic Sudo Admins (`SUDO_NUMBERS` + `data/userGroupData.json`) with full WhatsApp `@lid` support.
* **Hybrid Group Filtering:** Run globally or lock commands to specific Group JIDs via `ALLOWED_GROUPS` and `STRICT_GROUP_MODE`.
* **Low Memory Footprint:** Built-in lightweight message store, auto-temp cleanup, and RAM watchdog (`< 400MB`).

---

## 🚀 Quick Setup

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/Shabeenmk/Milner-WABot.git
cd Milner-WABot
npm install
```
*(Requires **Node.js v20.0.0** or higher)*

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your details:
```bash
cp .env.example .env
```
Edit `.env`:
```env
BOT_NAME=Milner Bot
BOT_PREFIX=.
BOT_NUMBER=91xxxxxxxxxx
OWNER_NUMBER=91xxxxxxxxxx
SUDO_NUMBERS=
COMMAND_MODE=public
ALLOWED_GROUPS=
STRICT_GROUP_MODE=false
```
* **Pairing Code Login:** Set `BOT_NUMBER` in `.env` (without `+` or spaces).
* **QR Code Login:** Leave `BOT_NUMBER=` empty to scan a QR code in the terminal.

### 3. Start the Bot
```bash
# Standard start
npm start

# Optimized start (Recommended for VPS / Hosting Panels)
npm run start:optimized
```

---

## 📌 Base Commands
| Command | Description |
| :--- | :--- |
| `.ping` | Check bot response latency, uptime, and version |
| `.jid` | Display the current Chat JID and Sender ID |

---

## 🧠 AI-Assisted Development
This repository includes an **`ARCHITECTURE.md`** blueprint. If you are extending this template using an AI assistant (Gemini, Claude, ChatGPT), upload `ARCHITECTURE.md` first so the AI immediately understands the project structure and coding rules.

---

## 🙏 Credits & Disclaimer
* **Core Engine:** Powered by [@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys).
* **Base Structure:** Refactored and modernized from open-source Baileys starter templates (Knightbot-MD by Professor).
* **Disclaimer:** This project is an independent, unofficial WhatsApp Web client template created for educational and automation purposes. Use it responsibly and at your own risk.

## 📄 License
MIT License — Copyright (c) 2026 **Shabeen (@Shabeenmk)**
