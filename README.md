# VaultChat

A full-stack encrypted chat and vault application. End-to-end encrypted messages, a built-in password/secrets manager, and TOTP two-factor authentication — all in a clean dark-theme UI.

## Features

- **End-to-end encrypted chat** — NaCl secretbox encryption; server stores only ciphertext
- **Encrypted vault** — passwords, API keys, secure notes, all encrypted before leaving your device
- **TOTP 2FA** — scan a QR code in any authenticator app
- **Decoy password** — a second password that shows a clean empty vault
- **Self-destructing messages** — set a timer per message (1 min / 1 hr / 24 hr / never)
- **One-time secret links** — share a secret that disappears after first view
- **Panic button** — wipes your entire account instantly
- **Room invite links** — encrypted, expire in 24 hours
- **Role system** — Owner, Admin, Member, View-only per room
- **Vault export/import** — encrypted JSON backup

## Tech Stack

| Layer | Tech |
|-------|------|
| Frontend | React + Vite + TailwindCSS |
| Backend | Node.js + Express |
| Real-time | Socket.io |
| Database | SQLite (better-sqlite3) |
| Encryption | tweetnacl + Web Crypto API (PBKDF2) |
| Auth | bcrypt + otplib (TOTP) |

## Prerequisites

- Node.js ≥ 18
- npm ≥ 9
- Python 3 + build tools (for native modules: `better-sqlite3`, `bcrypt`)

On macOS: `xcode-select --install`
On Ubuntu: `sudo apt install build-essential python3`

## Quick Start

```bash
# 1. Clone / download and enter the project
cd vaultchat

# 2. Copy and configure environment
cp .env.example server/.env
# Edit server/.env — change JWT_SECRET and SESSION_SECRET!

# 3. Install all dependencies (root + server + client)
npm run install:all

# 4. Start everything
npm run dev
```

The client runs on **http://localhost:5173** and the server on **http://localhost:3001**.

## Environment Variables

Copy `.env.example` to `server/.env` and set:

| Variable | Description |
|----------|-------------|
| `JWT_SECRET` | Long random string for signing session tokens |
| `SESSION_SECRET` | Long random string for session middleware |
| `PORT` | Server port (default `3001`) |
| `CLIENT_ORIGIN` | CORS origin for the frontend |

## Security Architecture

### Encryption Flow

```
Registration:
  password + username → PBKDF2(100k iterations) → derivedKey
  nacl.box.keyPair() → { publicKey, privateKey }
  nacl.secretbox(privateKey, derivedKey) → encryptedPrivateKey
  → server stores: publicKey + encryptedPrivateKey (never plaintext)

Login:
  password + kdfSalt → derivedKey (client-side)
  encryptedPrivateKey (fetched from server) → decrypt → privateKey (in memory)

Room messages:
  roomKey (32 random bytes, per room)
  nacl.secretbox(message, roomKey) → encryptedMessage
  → server stores only encryptedMessage + nonce

Vault items:
  vaultKey (32 random bytes per user, encrypted with derivedKey)
  nacl.secretbox(item, vaultKey) → encryptedItem
  → server stores only encryptedItem + nonce

One-time secrets:
  key (32 random bytes, embedded in URL fragment — never sent to server)
  nacl.secretbox(secret, key) → encryptedSecret stored server-side
  URL: /s/{token}#{base64Key}
```

### What the server never sees

- Plaintext messages
- Vault item contents
- User private keys
- Room encryption keys
- One-time secret decryption keys

## Project Structure

```
vaultchat/
├── package.json          # Root — npm run dev starts both
├── .env.example          # Copy to server/.env
├── README.md
├── client/               # React + Vite
│   ├── src/
│   │   ├── pages/        # Login, Register, Chat, Vault, Settings…
│   │   ├── components/   # Sidebar, MessageArea, MessageInput…
│   │   ├── contexts/     # AuthContext, SocketContext
│   │   └── utils/        # crypto.js, api.js
│   └── vite.config.js
└── server/               # Express + Socket.io
    ├── index.js          # Server entry point
    ├── db.js             # SQLite schema
    ├── routes/           # auth, rooms, vault, secrets
    ├── middleware/       # auth token verification
    └── socket/           # Socket.io event handlers
```

## Usage Guide

### First Run

1. Open http://localhost:5173
2. Click **Register** — create a username and password
3. Set up TOTP 2FA (optional but recommended)
4. Create your first room and start chatting

### Panic Button

Settings → Panic Button → type `DELETE` to confirm. This **immediately and permanently** wipes your account, all messages, all vault items, and all rooms you own.

### One-Time Secrets

Vault → One-Time Secrets tab → paste your secret → get a link. The link contains the decryption key in the URL fragment (after `#`) — the server never sees it. Share the link; it dies after the first view.

### Vault Export

Vault → Settings gear → Export Backup. Downloads an encrypted JSON file. The file is encrypted with your vault key — keep your password safe.
